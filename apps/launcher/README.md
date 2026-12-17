# ALAS · Launcher logístico

Portal circular para entrar a los módulos de gestión logística, con login por
`username`, roles, permisos por módulo, panel admin y registro de accesos.

Stack: React + Vite · Tailwind CSS · Framer Motion · GSAP.
Backend: **[alas-api](../../services/alas-api)** (Cloudflare Workers + D1).
La seguridad real vive en el Worker, no en el frontend.

## Desarrollo

```bash
# 1) API local (otra terminal) — ver services/alas-api/README.md
cd ../../services/alas-api && npm install && npm run db:migrate:local
npm run create-admin -- --username admin --local
npm run dev                                   # http://127.0.0.1:8787

# 2) Launcher
cd ../../apps/launcher && npm install
VITE_ALAS_API_URL=http://127.0.0.1:8787 npm run dev   # http://localhost:5173
```

## Configuración (Vercel)

| Ajuste | Valor |
|---|---|
| Root Directory | `apps/launcher` |
| Framework | Vite |
| Variable `VITE_ALAS_API_URL` | `https://alas-api.alas-api.workers.dev` |

Es la única variable. No pongas secretos en variables `VITE_*`: terminan en el
JavaScript que descarga el navegador.

## Cómo funciona

- **Login** (`src/lib/AuthContext.jsx`): `POST /auth/login` devuelve un token de
  sesión de 12 h que se guarda en `localStorage` (`alas.api.session`). Al
  arrancar se valida con `GET /auth/me`; si el admin bloquea la cuenta o se
  cierra la sesión, la API responde 401 y la app vuelve al login.
- **Módulos** (`src/hooks/useModules.js`): `GET /modules` trae el catálogo sin
  URLs; al abrir, `POST /modules/open` reverifica el permiso y devuelve la URL y
  un token SSO de 1 h que el módulo confirma con `POST /sso/verify`.
- **Panel admin** (`src/lib/adminApi.js`): usuarios, permisos, módulos, registro
  de actividad y cambio de contraseña. Solo rol `admin`.
- **Proyectos de la barra lateral**: se refrescan cada 60 s y al volver a la pestaña.

Cada módulo debe permitir que el launcher lo muestre en un iframe: no usar
`X-Frame-Options: DENY` ni un `frame-ancestors` que excluya al launcher.
