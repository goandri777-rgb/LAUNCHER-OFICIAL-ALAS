# Módulo Personal — ALAS

Módulo del launcher con cuatro apartados: **Vacaciones**, **Control de
Estibadores FOX**, **Control de Estibadores BG** y **Horarios Fábrica** (solo
admin). Ocupa el lugar (repo y Vercel) que antes tenía la app de Acuses e
Incidencias. Esa app ahora vive en el repo de Inventario; su versión anterior
quedó en el tag `archive/acuses-incidencias`.

## Cómo funciona

- `index.html`: página contenedora. Valida el ingreso desde el launcher, baja
  los datos de Supabase, abre cada app en un iframe y sube cada cambio. Avisa
  si otra persona guardó antes (no pisa sus cambios). Muestra solo los
  apartados que el servidor habilitó para ese usuario.
- `fox/`, `vacaciones/`, `horarios/` y `bg/`: copias de las apps **sin datos
  personales**. Se generan con `tools/publicar.mjs`; no editarlas a mano.
- Datos: Supabase `fdcumrdbnrjpbfbrxqiw`. La clave pública **no** tiene acceso:
  solo entra la Edge Function `modulos-datos`.
  - Vacaciones, FOX y Horarios: tabla `modulo_estado` (un JSON por app), con
    historial de las últimas 200 versiones.
  - Estibadores BG: tablas `bg_*` (una fila por persona, turno y día) y toda la
    lógica en la función `bg_api()`.

## Estibadores BG

Control compartido entre ALAS y la empresa BG:

1. **BG envía**: carga a quién manda a cada turno del día.
2. **ALAS controla**: por persona marca si completó el turno, se retiró antes
   (con hora de salida) o no vino.
3. **BG da conformidad**: la marca como conforme o la observa con un motivo.
   ALAS responde o corrige el control (y BG vuelve a confirmar).
4. **Liquidación** por período libre (desde / hasta): lo que BG envió (lo que
   factura por dotación completa) contra lo que corresponde pagar: completas a
   la tarifa del turno y parciales al 50 %. El desglose por área sigue el
   formato del reclamo de Nov–Dic 2026. Se imprime en A4 con espacio para las
   firmas.
5. **Cierre**: ALAS cierra el período y queda congelado, con las tarifas de ese
   día. BG lo acepta. Se puede reabrir dejando el motivo.

Todo queda en la auditoría (`bg_evento`), con nombre, parte y hora.

Quién ve qué:
- Rol `proveedor-bg` (gente de BG): entra solo a Estibadores BG, como
  "parte BG".
- Usuarios de ALAS con el módulo `estibadores-bg` habilitado, y el rol admin:
  entran como "parte ALAS".

## Instalación en Supabase

1. **SQL Editor** (proyecto `fdcumrdbnrjpbfbrxqiw`):
   - correr `supabase/01_modulos_estado.sql`, `02_horarios.sql` y
     `03_estibadores_bg.sql`;
   - la consulta final de cada uno tiene que devolver 0 filas.
2. **Edge Function `modulos-datos`**:
   - desplegar `supabase/functions/modulos-datos/index.ts` con **Verify JWT**
     desactivado. Por CLI:
     `npx supabase@latest functions deploy modulos-datos --project-ref fdcumrdbnrjpbfbrxqiw --no-verify-jwt --use-api --yes`
3. **Secret** `MODULOS_SESSION_SECRET`: una cadena al azar de al menos 32
   caracteres.

Del lado del launcher (repo `logistic-launcher`):
- correr las migraciones `20261212_add_proveedor_bg_role.sql` y
  `20261212_estibadores_bg_module.sql`, en ese orden;
- redesplegar `verify-sso-token` y `admin-create-user`;
- revisar la URL del módulo `estibadores-bg` y activarlo (el comando está al
  final de la migración).

## Actualizar las apps

```
node tools/publicar.mjs "<carpeta Horas FOX>" "<calendario-vacaciones.html>" "<carpeta Horarios>"
node tools/publicar.mjs bg      # solo Estibadores BG (fuente: fuentes/estibadores-bg/index.html)
```

Después hacer commit y push; Vercel publica solo.

## Permisos

Cada apartado se autoriza por separado en el servidor:
- Vacaciones y FOX: permiso `calendario`, `horas-fox` o `vacaciones`.
  Vacaciones tiene datos de RRHH: revisar quién tiene ese botón habilitado.
- Estibadores BG: permiso `estibadores-bg`, o el rol `proveedor-bg`.
- Horarios: solo el rol admin.
