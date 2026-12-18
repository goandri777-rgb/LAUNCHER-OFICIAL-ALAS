// Contrato común de SQL. DESTINO: Postgres (Supabase), un schema por módulo
// (core, flete, mp, otif, borrados, caja, facturas, calendario, personal).
// D1/SQLite sigue en producción hasta el corte; después se retira.
//
// Cada binding (env.DB, env.DB_CAJA, …) es un objeto con la API de D1:
//   db.prepare(sql).bind(...args).first(col?) | .all() | .run() | .raw()
//   db.batch([stmts])  → una transacción
//   resultado: { results, meta: { changes, last_row_id } }
// El adaptador Postgres (./postgres.js) además:
//   · convierte ? y ?NNN en $1…$n (fuera de literales)
//   · convierte `backticks` en "comillas dobles" (fuera de literales)
//   · fija el search_path al schema del módulo
//   · booleanos JS → 1/0; int8/numeric vuelven como number
//
// Reglas para escribir SQL (válido en Postgres; casi todo también en SQLite):
//   · Identificadores: "comillas dobles" si hace falta (backticks se toleran).
//   · RETURNING se puede usar. meta.last_row_id en Postgres SOLO existe si la
//     sentencia tiene RETURNING id: usá RETURNING en lugar de last_row_id.
//   · Upsert: INSERT … ON CONFLICT (cols) DO UPDATE SET c = excluded.c
//     Ignorar duplicados: INSERT … ON CONFLICT DO NOTHING (no INSERT OR IGNORE/REPLACE).
//   · Fechas-hora: generarlas en JS (nowIso()) y bindearlas; nada de strftime/datetime/date('now').
//   · IDs de texto: newId() en JS (no randomblob).
//   · `||` concatena en ambos. IFNULL → COALESCE. MAX(a,b)/MIN(a,b) escalares → GREATEST/LEAST.
//     group_concat → string_agg(x, ','). instr → strpos. printf('%04d') → lpad(x::text, 4, '0').
//     total() → COALESCE(SUM(x), 0). CAST(x AS REAL) → x::double precision (REAL es float4 en Postgres).
//     round(x, n) → round((x)::numeric, n). `a IS b` → a IS NOT DISTINCT FROM b.
//   · LIKE en Postgres distingue mayúsculas: búsquedas con ILIKE (likeCi()).
//   · JSON guardado como TEXT: jsonText(), jsonEachSql(); json_object → json_build_object.
//   · GROUP BY estricto: toda columna no agregada va en el GROUP BY.
//   · Tipos estrictos: no bindear '' a columnas numéricas (usar null); no comparar enteros con texto.

export const isPostgres = db => db?.dialect === 'postgres'

export const nowIso = () => new Date().toISOString()

export function newId() {
  const b = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
}

export const q = ident => '"' + String(ident).replace(/"/g, '""') + '"'

// Texto de un campo JSON guardado como TEXT. path: 'a' o 'a.b'
export const jsonText = (db, col, path) => isPostgres(db)
  ? `((${col})::jsonb #>> '{${path.split('.').join(',')}}')`
  : `json_extract(${col}, '$.${path}')`

// Filas de un array JSON bindeado (?) → columna "value" (texto).
// Uso: SELECT … FROM ${jsonEachSql(db)} AS j WHERE … j.value
export const jsonEachSql = db => isPostgres(db)
  ? `jsonb_array_elements_text((?)::jsonb) AS j(value)`
  : `json_each(?) AS j`

// "col contiene/parece ?" sin distinguir mayúsculas.
export const likeCi = (db, col) => isPostgres(db) ? `${col} ILIKE ?` : `${col} LIKE ?`

// INSERT … ON CONFLICT (target) DO UPDATE SET … (igual en SQLite y Postgres).
export function upsertSql(db, table, cols, target, update = cols.filter(c => !target.includes(c))) {
  const head = `INSERT INTO ${q(table)} (${cols.map(q).join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON CONFLICT (${target.map(q).join(', ')})`
  if (!update.length) return `${head} DO NOTHING`
  return `${head} DO UPDATE SET ${update.map(c => `${q(c)} = excluded.${q(c)}`).join(', ')}`
}

export const insertIgnoreSql = (db, table, cols) =>
  `INSERT INTO ${q(table)} (${cols.map(q).join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON CONFLICT DO NOTHING`

// Compatibilidad con código ya convertido para MySQL (motor descartado): siempre false.
export const isMysql = () => false
export const concatSql = (db, parts) => `(${parts.join(' || ')})`
