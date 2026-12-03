# Vacaciones · Control de Estibadores FOX — ALAS

Módulo del launcher con dos apartados: **Vacaciones** y **Control de Estibadores FOX** (antes "Horas FOX"). Ocupa el
lugar (repo y Vercel) que antes tenía la app de Acuses e Incidencias. Esa app
ahora vive en el repo de Inventario; su versión anterior quedó en el tag
`archive/acuses-incidencias`.

## Cómo funciona

- `index.html`: página contenedora. Valida el ingreso desde el launcher, baja
  los datos de Supabase, abre cada app en un iframe y sube cada cambio. Avisa
  si otra persona guardó antes (no pisa sus cambios).
- `fox/` y `vacaciones/`: copias de las apps **sin datos personales**. Se
  generan con `tools/publicar.mjs` a partir de los originales; no editarlas a
  mano.
- Datos: Supabase `fdcumrdbnrjpbfbrxqiw`, tabla `modulo_estado`, con historial
  de las últimas 200 versiones por app. La clave pública **no** tiene acceso:
  solo entra la Edge Function `modulos-datos`.

## Instalación en Supabase (una sola vez)

1. **SQL Editor** → correr `supabase/01_modulos_estado.sql`. La consulta final
   tiene que devolver 0 filas.
2. **Edge Functions → Deploy a new function → Via Editor**:
   - nombre: `modulos-datos`
   - código: pegar `supabase/functions/modulos-datos/index.ts` → **Deploy**
   - en los detalles de la función, desactivar **Verify JWT** (la función
     valida sola el token del launcher).
3. **Edge Functions → Secrets → Add new secret**:
   - nombre: `MODULOS_SESSION_SECRET`
   - valor: una cadena larga al azar (mínimo 32 caracteres).

## Actualizar las apps

Después de cambiar `Horas FOX/index.html` o el calendario de vacaciones:

```
node tools/publicar.mjs "<carpeta Horas FOX>" "<calendario-vacaciones.html>"
```

Después hacer commit y push; Vercel publica solo.

## Permisos

Entran los usuarios con rol admin o con permiso `calendario`, `horas-fox` o
`vacaciones` en el launcher. Vacaciones tiene datos de RRHH: revisar quién
tiene ese botón habilitado.
