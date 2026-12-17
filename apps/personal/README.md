# Módulo Personal — ALAS

Módulo del launcher con cuatro apartados: **Vacaciones**, **Control de
Estibadores FOX**, **Control de Estibadores BG** y **Horarios Fábrica** (solo
admin). Lo abren dos botones del launcher que apuntan a este mismo despliegue:
`personal` (gente de ALAS) y `estibadores-bg` (rol `proveedor-bg`, gente de BG).

## Cómo funciona

- `index.html`: página contenedora. Carga `alas-client.js` de alas-api
  (`data-module="personal,estibadores-bg"`), que toma el token del launcher, lo
  renueva y reintenta ante un 401. Pide a `/m/personal/me` qué apartados ve el
  usuario, baja los datos, abre cada app en un iframe y sube cada cambio. Avisa
  si otra persona guardó antes (no pisa sus cambios).
- `fox/`, `vacaciones/`, `horarios/` y `bg/`: copias de las apps **sin datos
  personales**. Se generan con `tools/publicar.mjs`; no editarlas a mano.
- Datos: alas-api (`services/alas-api`), base D1 `alas-personal`
  (`migrations-personal/`), lógica en `src/modules/personal.js` y
  `src/modules/personal/bg.js`.
  - Vacaciones, FOX y Horarios: tabla `modulo_estado` (un JSON por app, hasta
    1,9 MB), con control de versión e historial de las últimas 200 versiones.
  - Estibadores BG: tablas `bg_*` (una fila por persona, turno y día).

## API (`https://alas-api.alas-api.workers.dev/m/personal/...`, Bearer del módulo)

| Ruta | Pedido | Respuesta |
|---|---|---|
| `GET/POST /me` | — | `{ ok, user:{name, role}, apps[], parte }` |
| `POST /load` | `{ app }` | `{ ok, data, version, updated_by, updated_at }` |
| `POST /save` | `{ app, data, version }` | `{ ok, version, updated_by, updated_at }` · 409 `{ conflict, version, data, updated_by, updated_at }` |
| `POST /bg` | `{ op, args }` | `{ ok, data }` · 400 `{ error }` |

## Estibadores BG

Control compartido entre ALAS y la empresa BG:

1. **BG envía**: carga a quién manda a cada turno del día (hasta 14 días adelante).
2. **ALAS controla**: por persona marca si completó el turno, se retiró antes
   (con hora de salida) o no vino.
3. **BG da conformidad**: la marca como conforme o la observa con un motivo.
   ALAS responde o corrige el control (y BG vuelve a confirmar).
4. **Liquidación** por período libre (desde / hasta): lo que BG envió contra lo
   que corresponde pagar: completas a la tarifa del turno y parciales al % de
   Configuración (50 % de inicio). Se imprime en A4 con espacio para las firmas.
5. **Cierre**: ALAS cierra el período y queda congelado. BG lo acepta. Se puede
   reabrir dejando el motivo.

Todo queda en la auditoría (`bg_evento`), con nombre, parte y hora.

## Permisos (los aplica el servidor en cada pedido)

- Rol `proveedor-bg` con el módulo `estibadores-bg`: solo Estibadores BG, como
  "parte BG".
- Rol admin: los cuatro apartados, como "parte ALAS".
- Resto de usuarios con el módulo `personal`: Vacaciones, FOX y Estibadores BG
  (parte ALAS). Vacaciones tiene datos de RRHH: revisar quién tiene ese botón.

## Actualizar las apps

```
node tools/publicar.mjs "<carpeta Horas FOX>" "<calendario-vacaciones.html>" "<carpeta Horarios>"
node tools/publicar.mjs bg           # solo Estibadores BG (fuente: fuentes/estibadores-bg/index.html)
node tools/publicar.mjs reinyectar   # BG + vuelve a aplicar los bloques ALAS a las copias publicadas
```

En el monorepo, Horas FOX = `apps/horas-fox` y Horarios = `apps/horarios`.
