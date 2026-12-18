// Listas y filas JSON como tabla, en los dos motores:
//   D1/SQLite: json_each(?) + json_extract(value, '$[i]')
//   Postgres:  jsonb_array_elements_text / jsonb_populate_recordset
// Se usan para pasar muchos valores en un solo parámetro (D1 admite pocas
// variables por consulta) sin concatenar nada en el SQL.
import { isPostgres, q } from '../lib/db/dialect.js'

// Tipo de Postgres al que hay que convertir el texto de la lista para comparar
// con una columna de tipo `type` (format_type / data_type de Postgres). null = texto.
const PG_CASTS = new Set([
  'smallint', 'integer', 'bigint', 'numeric', 'real', 'double precision', 'boolean', 'date', 'uuid',
  'timestamp with time zone', 'timestamp without time zone', 'time without time zone', 'time with time zone',
])
export function pgCastType(type) {
  const t = String(type || '').toLowerCase().replace(/\(.*\)$/, '').trim()
  return PG_CASTS.has(t) ? t : null
}

// "(SELECT value FROM …)": lista JSON de escalares (un ?) para `col IN …`.
// type: tipo de la columna con la que se compara (solo importa en Postgres,
// donde los elementos salen como texto y no se comparan solos con números).
export function jsonListSql(db, type) {
  if (!isPostgres(db)) return '(SELECT value FROM json_each(?))'
  const cast = pgCastType(type)
  return `(SELECT ${cast ? `CAST(j.value AS ${cast})` : 'j.value'} FROM jsonb_array_elements_text((?)::jsonb) AS j(value))`
}

// Filas posicionales ([[a, b, …], …]) de la tabla `table` para INSERT … SELECT.
// cols: nombres de columna en el orden del array de cada fila.
// → { exprs: ['expr de la col 0', …], from, shape }
//   from:  'json_each(?)' | 'jsonb_populate_recordset(NULL::"tabla", (?)::jsonb) AS r'
//   shape: fila posicional → lo que va en el JSON del parámetro (en Postgres, un
//          objeto por columna: jsonb_populate_recordset tipa cada campo con el tipo
//          real de la columna, sea text, numeric o timestamptz).
export function jsonRowsSql(db, table, cols) {
  if (!isPostgres(db)) {
    return { exprs: cols.map((_, i) => `json_extract(value, '$[${i}]')`), from: 'json_each(?)', shape: r => r }
  }
  return {
    exprs: cols.map(c => `r.${q(c)}`),
    from: `jsonb_populate_recordset(NULL::${q(table)}, (?)::jsonb) AS r`,
    shape: r => Object.fromEntries(cols.map((c, i) => [c, r[i] === undefined ? null : r[i]])),
  }
}
