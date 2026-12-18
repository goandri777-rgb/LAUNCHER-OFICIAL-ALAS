// Qué expone cada módulo por /data/:module/:table, /rpc/:module/:fn y
// /files/:module/:bucket/*, y en qué base. Reemplaza las políticas RLS:
// una tabla o función que no está acá no se puede tocar.
// El SQL de /data y de las rpc vale en D1 (SQLite) y en Postgres (src/lib/db/dialect.js).
// Los "actualizado en" y números automáticos (p. ej. nro_acuse) los ponen los
// triggers del schema en los dos motores, no este registro.
//
// Por módulo (src/data/modules/<módulo>.js):
//   binding   binding de base (D1 en wrangler.jsonc; en Postgres, el schema del módulo)
//   tables    nombre → opciones:
//     json        columnas guardadas como texto JSON (se serializan/parsean solas)
//     bool        columnas 0/1 que se devuelven como true/false
//     ts          fechas-hora: se guardan como ISO UTC para comparar bien
//     readOnly    la app solo lee · view: es una vista (solo lectura)
//     writeRoles  roles del launcher que pueden escribir (default: todos)
//     pk          clave para upsert sin onConflict (default: id)
//     live        cada escritura avisa a los clientes suscritos (channel)
//     relations   embebidos tipo PostgREST: nombre → { table, local, foreign, many }
//     defaults    (access) => valores por defecto al insertar (el cliente puede pisarlos)
//     force       (access) => valores que fija el servidor al insertar (p. ej. quién
//                 registró); el cliente no los puede pisar ni cambiar con update
//     order       ORDER BY (SQL literal, columnas sin comillas) al embeber la tabla
//   rpc       nombre → async ({ db, env, access, user, args, bump }) => resultado
//   buckets   nombre → { maxBytes, types: RegExp } (archivos en KV)
import flete from './modules/flete.js'
import otif from './modules/otif.js'
import borrados from './modules/borrados.js'
import caja from './modules/caja.js'
import facturas from './modules/facturas.js'
import calendario from './modules/calendario.js'

// Clave del módulo en el launcher → definición. calendario e inventario son la
// misma app (Incidencias · Acuses · Calendario de tareas · Inventario).
export const DATA_MODULES = {
  flete,
  'productividad-picking': otif,
  borrados,
  pedidos: caja,
  'control-facturas': facturas,
  calendario,
  inventario: calendario,
}
