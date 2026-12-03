# App unificada — puesta en marcha

La app del botón **Inventario** del launcher pasa a tener cuatro apartados:
Acuses, Incidencias de recepción, Inventario y Calendario de tareas.

## Bases de datos: cada una queda donde estaba

| Apartados | Supabase | Configuración |
|---|---|---|
| Acuses, Incidencias, Calendario | `fdcumrdbnrjpbfbrxqiw` | `.env.production` |
| Inventario | `ztzmhkjvfoutoprtttha` | `public/inventario-app/supabase-config.js` |

No hace falta migrar ni correr SQL. Si se rotan las claves del proyecto
`fdcumrdbnrjpbfbrxqiw`, hay que poner la nueva anon key en `.env.production`
y volver a publicar.

## Publicar

Merge de la rama `unificado` a `main`. Vercel compila solo (`vercel.json`).

## Launcher (AdminPanel)

- El botón `inventario` sigue apuntando a la misma URL de Vercel.
- El botón viejo que abre Acuses/Incidencias (`calendario`) puede apuntar a la
  misma URL de Inventario o desactivarse. Los datos son los mismos en los dos
  casos.
- Entrar por la raíz acepta cualquiera de los permisos `inventario`,
  `calendario` o `acuses`.

## Volver atrás

El Inventario anterior quedó en el tag `archive/inventario-html`.
