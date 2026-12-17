# ALAS · Plataforma logística (monorepo)

Versión nueva e independiente del launcher ALAS y sus módulos. **No comparte
infraestructura con la versión en producción** (`launcher-tawny.vercel.app`):
tiene su propio repositorio, sus propios proyectos de Vercel y su propio
backend en Cloudflare (Workers + D1 + R2).

## Estructura

| Carpeta | Qué es |
|---|---|
| `apps/launcher` | Launcher (React + Vite): login, roles, permisos, panel admin |
| `apps/acuse` | Acuses de entrega (Node/Express) |
| `apps/caja-venta` | Pedidos Caja Venta |
| `apps/calculadora-flete` | Calculadora de flete |
| `apps/calendario` | Calendario · Incidencias · Acuses (React + TS) |
| `apps/control-facturas` | Control de facturas |
| `apps/inventario` | Inventario (React + TS) |
| `apps/items-borrados` | Items borrados |
| `apps/personal` | Módulo Personal (BG, FOX, horarios, vacaciones) |
| `apps/productividad-picking` | Productividad picking / OTIF |
| `apps/recepcion-mercaderias` | Recepción de mercaderías |
| `apps/waretrack` | Waretrack 3D |
| `apps/horarios`, `apps/horas-fox` | Páginas sueltas |
| `apps/monitoreo-pedidos` | Monitoreo de pedidos (front + Worker D1) |
| `shared/` | Recursos comunes (ALAS Motion, modelo visual) |
| `services/` | Backend en Cloudflare (API, auth, D1) — en construcción |

Cada `apps/<modulo>` conserva su historial de commits original, filtrado:
sin planillas, bases de datos, logs ni claves.

## Reglas

- Ningún dato de negocio (Excel, CSV, .db) entra al repo.
- Ningún secreto en el código: van en *Secrets* de Cloudflare / *Environment
  Variables* de Vercel.
- Nada de este repo apunta a la infraestructura de producción actual.
