// Importa datos de los Supabase viejos a las D1 nuevas. Solo LEE Supabase.
//
//   node scripts/importar-supabase.mjs <módulo> --local|--remote [--claves archivo.json]
//   módulos: caja | facturas | inventario
//
// Claves: un JSON { "<ref del proyecto>": "<anon key>" } (las mismas claves
// públicas que usaban las páginas). Por defecto ./supabase-anon.json (no se sube a git).
//
// Qué hace:
//  1. Baja todas las filas de cada tabla (páginas de 1000) y las adapta:
//     fechas-hora → ISO UTC, true/false → 1/0, objetos → texto JSON.
//     Las columnas que no existen en la D1 se descartan (se informa cuáles).
//  2. Arma un .sql que VACÍA las tablas del módulo y carga todo (re-ejecutable).
//  3. Lo aplica con wrangler y compara la cantidad de filas origen vs destino.
// No muestra datos por pantalla: solo nombres de tablas y totales.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const PLAN = {
  caja: {
    d1: 'alas-caja',
    sources: [{ ref: 'bihtbhulcqvlwadatxbk', tables: ['pedidos', 'pedido_items', 'pedidos_historial', 'repartidores', 'clientes', 'articulos', 'auditoria'] }],
  },
  facturas: {
    d1: 'alas-facturas',
    sources: [{ ref: 'peusrhpqatobkjwwgmub', tables: ['tablero_snapshot', 'feriados', 'registro_entregas'] }],
  },
  inventario: {
    d1: 'alas-calendario',
    sources: [
      {
        ref: 'fdcumrdbnrjpbfbrxqiw',
        tables: ['incident_reasons', 'incident_statuses', 'roles', 'permissions', 'role_permissions', 'users', 'suppliers',
          'products', 'warehouses', 'incidents', 'incident_items', 'incident_status_history', 'incident_comments',
          'incident_evidences', 'incident_assignments', 'incident_resolutions', 'audit_logs', 'incident_counters',
          'clientes', 'articulos', 'repartidores', 'acuses', 'acuse_detalle', 'acuse_historial', 'acuse_log', 'tareas'],
      },
      {
        ref: 'ztzmhkjvfoutoprtttha',
        tables: ['mercaderias', 'casos_ceco', 'usos_internos', 'uso_items', 'uso_auditoria', 'inventarios', 'inventario_items'],
      },
    ],
    // El correlativo INC-AAAA-NNNNNN sigue desde el último número importado.
    calculadas: ['incident_counters'],
    after: `INSERT OR REPLACE INTO incident_counters (year, last_number)
      SELECT CAST(substr(incident_number, 5, 4) AS INTEGER), MAX(CAST(substr(incident_number, 10) AS INTEGER))
        FROM incidents WHERE incident_number LIKE 'INC-____-%' GROUP BY 1;`,
  },
}

const args = process.argv.slice(2)
const mod = PLAN[args[0]]
const target = args.includes('--remote') ? '--remote' : args.includes('--local') ? '--local' : null
if (!mod || !target) {
  console.error('Uso: node scripts/importar-supabase.mjs <caja|facturas|inventario> --local|--remote [--claves archivo.json]')
  process.exit(1)
}
const keysFile = args.includes('--claves') ? args[args.indexOf('--claves') + 1] : 'supabase-anon.json'
const KEYS = JSON.parse(readFileSync(keysFile, 'utf8'))

// wrangler se llama con node directo (sin shell) para que el SQL no se rompa con las comillas.
const WRANGLER = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url))
function d1(argsList, json = true) {
  const out = execFileSync(process.execPath, [WRANGLER, 'd1', 'execute', mod.d1, target, ...(json ? ['--json'] : []), ...argsList], {
    encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, CI: '1' },
  })
  return json ? JSON.parse(out.slice(out.indexOf('['))) : out
}
const q = (sql) => d1(['--command', sql])[0].results

// Columnas y clave primaria de cada tabla destino.
const colsRows = q(`SELECT m.name AS t, p.name AS c, p.pk AS pk FROM sqlite_master m
  JOIN pragma_table_info(m.name) p WHERE m.type = 'table' AND m.name NOT LIKE 'sqlite_%' AND m.name NOT LIKE 'd1_%' AND m.name NOT LIKE '\\_%' ESCAPE '\\'`)
const DEST = {}
for (const r of colsRows) {
  DEST[r.t] ??= { cols: [], pk: [] }
  DEST[r.t].cols.push(r.c)
  if (r.pk) DEST[r.t].pk[r.pk - 1] = r.c
}

async function fetchAll(ref, table, orderCols) {
  const key = KEYS[ref]
  if (!key) throw new Error(`Falta la clave de ${ref} en ${keysFile}`)
  const rows = []
  const order = orderCols.length ? `&order=${orderCols.join(',')}` : ''
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`https://${ref}.supabase.co/rest/v1/${table}?select=*${order}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Range: `${from}-${from + 999}`, Prefer: 'count=exact' },
    })
    if (!r.ok) throw new Error(`${table}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`)
    const page = await r.json()
    rows.push(...page)
    const total = Number((r.headers.get('content-range') || '').split('/')[1])
    if (page.length < 1000 || rows.length >= total) return { rows, total }
  }
}

const TS_TZ = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?([+-]\d{2}(:?\d{2})?|Z)$/
const TS_NOTZ = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?$/
const sqlStr = (s) => `'${s.replace(/'/g, "''")}'`
const noTz = new Set()

function lit(table, col, v) {
  if (v === null || v === undefined) return 'NULL'
  if (typeof v === 'boolean') return v ? '1' : '0'
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL'
  if (typeof v === 'object') return sqlStr(JSON.stringify(v))
  let s = String(v)
  if (TS_TZ.test(s)) s = new Date(s.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00')).toISOString()
  else if (TS_NOTZ.test(s)) { noTz.add(`${table}.${col}`); s = new Date(s.replace(' ', 'T') + 'Z').toISOString() }
  else if (col === 'hora' && /^\d{2}:\d{2}:\d{2}/.test(s)) s = s.slice(0, 5)
  return sqlStr(s)
}

const MAX_STMT = 80_000 // D1: 100 KB por sentencia
const CHUNK = 30_000
const sql = ['PRAGMA defer_foreign_keys = true;', 'CREATE TABLE IF NOT EXISTS _imp (k INTEGER, part INTEGER, txt TEXT);', 'DELETE FROM _imp;']
const allTables = mod.sources.flatMap(s => s.tables)
for (const t of [...allTables].reverse()) {
  if (!DEST[t]) throw new Error(`La tabla ${t} no existe en ${mod.d1}`)
  sql.push(`DELETE FROM "${t}";`)
}
const expected = {}
const dropped = {}
let bigKey = 0

for (const src of mod.sources) {
  for (const t of src.tables) {
    const dest = DEST[t]
    const { rows, total } = await fetchAll(src.ref, t, dest.pk.filter(Boolean))
    if (rows.length !== total) throw new Error(`${t}: bajé ${rows.length} de ${total}`)
    expected[t] = rows.length
    if (!rows.length) continue
    const srcCols = Object.keys(rows[0])
    const cols = srcCols.filter(c => dest.cols.includes(c))
    const miss = srcCols.filter(c => !dest.cols.includes(c))
    if (miss.length) dropped[t] = miss
    const head = `INSERT INTO "${t}" (${cols.map(c => `"${c}"`).join(', ')}) VALUES `
    let batch = []
    let size = head.length
    const flush = () => { if (batch.length) sql.push(head + batch.join(',\n') + ';'); batch = []; size = head.length }
    for (const row of rows) {
      const vals = cols.map(c => lit(t, c, row[c]))
      const tuple = `(${vals.join(', ')})`
      if (tuple.length + head.length > MAX_STMT) {
        // Fila enorme (p. ej. snapshot JSON de ~400 KB): por partes en _imp y después se arma.
        flush()
        const parts = vals.map((v) => {
          if (v.length <= CHUNK) return v
          const k = ++bigKey
          const raw = v.slice(1, -1).replace(/''/g, "'") // texto original, sin escapar
          for (let part = 0, start = 0; start < raw.length; part++, start += CHUNK) {
            sql.push(`INSERT INTO _imp (k, part, txt) VALUES (${k}, ${part}, ${sqlStr(raw.slice(start, start + CHUNK))});`)
          }
          return `(SELECT group_concat(txt, '') FROM (SELECT txt FROM _imp WHERE k = ${k} ORDER BY part))`
        })
        sql.push(`INSERT INTO "${t}" (${cols.map(c => `"${c}"`).join(', ')}) SELECT ${parts.join(', ')};`)
        continue
      }
      if (size + tuple.length + 2 > MAX_STMT) flush()
      batch.push(tuple)
      size += tuple.length + 2
    }
    flush()
    console.log(`  ${t.padEnd(26)} ${String(rows.length).padStart(6)} filas`)
  }
}
if (mod.after) sql.push(mod.after)
sql.push('DROP TABLE IF EXISTS _imp;')

if (Object.keys(dropped).length) console.log('Columnas de Supabase que no existen en D1 (se descartan):', JSON.stringify(dropped))
if (noTz.size) console.log('Fechas sin zona horaria (tomadas como UTC):', [...noTz].join(', '))

const dir = mkdtempSync(join(tmpdir(), 'alas-import-'))
const file = join(dir, `${args[0]}.sql`)
writeFileSync(file, sql.join('\n'))
console.log(`Aplicando en ${mod.d1} (${target.slice(2)})…`)
try {
  d1(['--file', file, '--yes'], false)
} finally {
  rmSync(dir, { recursive: true, force: true }) // el .sql tiene datos personales: no se deja en disco
}

const row = q(`SELECT ${allTables.map(t => `(SELECT COUNT(*) FROM "${t}") AS "${t}"`).join(', ')}`)[0]
const counts = allTables.map(t => ({ t, n: row[t] }))
let ok = true
for (const { t, n } of counts) {
  if (mod.calculadas?.includes(t)) { console.log(`  ${'calculada'.padEnd(10)} ${t.padEnd(26)} destino ${n}`); continue }
  const flag = n === expected[t] ? 'ok' : 'DIFERENCIA'
  if (n !== expected[t]) ok = false
  console.log(`  ${flag.padEnd(10)} ${t.padEnd(26)} origen ${expected[t]} · destino ${n}`)
}
console.log(ok ? 'Importación completa: los totales coinciden.' : 'Revisar: hay tablas con totales distintos.')
process.exit(ok ? 0 : 2)
