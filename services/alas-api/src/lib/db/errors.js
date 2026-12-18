// Detección de errores de base, igual para D1 (SQLite) y Postgres (Supabase / PGlite).
//   SQLite/D1: "UNIQUE constraint failed: tabla.col" (a veces con SQLITE_CONSTRAINT_UNIQUE)
//   Postgres:  SQLSTATE 23505, constraint "tabla_col_key", detail "Key (col)=(valor)".
//              El adaptador (./postgres.js) ya deja el mensaje como
//              "UNIQUE constraint failed: tabla.col · 23505: …" (sin el valor).

function* chain(err) {
  for (let e = err, i = 0; e && i < 5; e = e.cause, i++) yield e
}

const PG_UNIQUE = '23505'

export function isUniqueViolation(err) {
  for (const e of chain(err)) {
    if (e?.code === PG_UNIQUE || e?.sqlState === PG_UNIQUE) return true
    const msg = String(e?.message ?? e)
    if (/UNIQUE constraint failed|PRIMARY KEY constraint failed|SQLITE_CONSTRAINT_(?:UNIQUE|PRIMARYKEY)|duplicate key value violates unique constraint/i.test(msg)) return true
  }
  return false
}

// Columnas de "Key (a, b)=(…)" de Postgres, nunca el valor.
function pgKeyColumns(e) {
  if (Array.isArray(e?.keyColumns) && e.keyColumns.length) return e.keyColumns
  const m = /^Key \((.*?)\)=\(/s.exec(String(e?.detail || ''))
  return m ? m[1].split(/,\s*/).map(s => s.trim()).filter(Boolean) : []
}

// Qué clave chocó: 'tabla.col' (o 'tabla.a, tabla.b'). En Postgres, si no se conocen
// las columnas, el nombre del constraint (conviene nombrarlos como la columna).
export function uniqueViolationTarget(err) {
  if (!isUniqueViolation(err)) return null
  for (const e of chain(err)) {
    const msg = String(e?.message ?? e)
    const m = /UNIQUE constraint failed: ([\w.$]+(?:, [\w.$]+)*)/.exec(msg)
    if (m && m[1]) return m[1]
  }
  for (const e of chain(err)) {
    if (e?.code !== PG_UNIQUE && e?.sqlState !== PG_UNIQUE) continue
    const cols = pgKeyColumns(e)
    if (e.table && cols.length) return cols.map(c => `${e.table}.${c}`).join(', ')
    if (e.constraint) return e.constraint
    const m = /unique constraint "([^"]+)"/.exec(String(e.message || ''))
    if (m) return m[1]
  }
  return null
}
