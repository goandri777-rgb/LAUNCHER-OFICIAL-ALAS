// Copia los datos de las bases D1 (Cloudflare) a Postgres (Supabase): un schema por módulo.
//
//   node scripts/copiar-d1-a-supabase.mjs <módulo|todos> --local|--remote [--solo-sql <dir>] [--verificar] [--pglite]
//
//   módulos: core flete mp otif borrados caja facturas calendario personal (salen de wrangler.jsonc)
//   destino: schema <módulo> (alas-flete → flete). El esquema tiene que existir antes:
//            supabase/schema/NN_<módulo>.sql (ver supabase/README.md).
//
// Cómo lee D1 (una sola lectura por base):
//   `wrangler d1 export <base> --local|--remote` baja un dump SQL (esquema + datos) a un directorio
//   temporal FUERA del repo; se carga en una SQLite EN MEMORIA (node:sqlite) y de ahí se lee todo lo
//   necesario (chequeos, INSERTs, verificación) sin volver a consultar D1. El temporal se borra siempre.
//   En --remote el export lee cada fila una vez (cuenta contra el límite diario de filas leídas) y
//   BLOQUEA la base mientras corre: hacerlo fuera de horario.
//
// Destino (uno de):
//   (directo)        Postgres con `pg`. La URL sale de la variable de entorno DATABASE_URL o de
//                    services/alas-api/.env (DATABASE_URL=postgresql://…). NUNCA por argumento ni se
//                    imprime. SSL igual que src/lib/db/postgres.js: sslmode=disable en la URL → sin SSL;
//                    DATABASE_CA_CERT (PEM) → verifica el certificado; si no, cifrado sin verificar.
//                    Usar la conexión directa o el pooler en modo sesión (puerto 5432).
//   --pglite         PGlite en memoria con supabase/schema aplicado (prueba sin Supabase).
//   --solo-sql <dir> escribe <dir>/<módulo>.sql para psql / SQL Editor (no se conecta). Tiene DATOS
//                    REALES: usar un directorio fuera del repo y borrarlo después.
//
// Carga, por módulo:
//   1. Una transacción: DELETE de todas las tablas del módulo en orden inverso de FKs.
//   2. Una transacción por tabla, en orden de FKs (padres primero): INSERT multi-fila parametrizado
//      en lotes (≤ 65535 parámetros y ≤ 4 MB por sentencia). Los triggers propios de la tabla se
//      apagan dentro de esa transacción (ALTER TABLE … DISABLE TRIGGER USER) para no pisar
//      updated_at/nro_acuse con valores nuevos; las FKs siguen activas (por eso el orden).
//      No se usa session_replication_role (necesita privilegios que en Supabase pueden no estar).
//   3. Secuencias IDENTITY: setval al máximo entre max(id) y la secuencia de D1 (sqlite_sequence),
//      así no se reusan ids borrados (como AUTOINCREMENT).
//   --verificar: COUNT(*) y checksum de TODAS las columnas por tabla (suma de sha1 por fila, sin
//      orden) entre lo que salió de D1 y lo que quedó en Postgres. Solo imprime tablas y conteos.
//
// Conversiones (se cuentan y se informan por tabla.columna, nunca con valores):
//   '' en columna numérica → NULL · texto no numérico en numérica (falla) · decimal en entera (falla) ·
//   carácter NUL en texto → se quita (Postgres no lo admite) · JSON inválido donde hay CHECK ·
//   NULL en NOT NULL · fecha con nombre de fecha que no es ISO (informativo) · FK huérfana en D1 ·
//   usuario con mayúsculas en core.users (el login busca en minúsculas).
//
// Seguridad: nunca imprime filas, valores, claves ni la URL; solo nombres de tabla/columna y cantidades.

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const WRANGLER = path.join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js')
const TABLAS_IGNORADAS = /^(sqlite_|d1_|_cf_)/i
const MAX_PARAMS = 65535
const LOTE_MAX_BYTES = 4 * 1024 * 1024
const LOTE_MAX_FILAS = 2000

// ───────────────────────────── argumentos ─────────────────────────────
const args = process.argv.slice(2)
const flag = (f) => args.includes(f)
const valor = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined }

const config = readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8')
const D1_NAMES = [...config.matchAll(/"database_name":\s*"([^"]+)"/g)].map(m => m[1])
const MODULOS = Object.fromEntries(D1_NAMES.map(n => [n.replace(/^alas-/, ''), n]))

const modArg = args[0]
const target = flag('--remote') ? '--remote' : flag('--local') ? '--local' : null
const soloSqlDir = valor('--solo-sql')
const verificar = flag('--verificar')
const usarPglite = flag('--pglite')

if (!modArg || modArg.startsWith('--') || !(modArg === 'todos' || MODULOS[modArg]) || !target ||
    (flag('--solo-sql') && !soloSqlDir) || (soloSqlDir && usarPglite)) {
  console.error('Uso: node scripts/copiar-d1-a-supabase.mjs <módulo|todos> --local|--remote [--solo-sql <dir>] [--verificar] [--pglite]')
  console.error(`Módulos: ${Object.keys(MODULOS).join(', ')}`)
  process.exit(1)
}
const modulos = modArg === 'todos' ? Object.keys(MODULOS) : [modArg]

let DatabaseSync
try { ({ DatabaseSync } = await import('node:sqlite')) } catch {
  console.error(`Hace falta Node 22.5+ (node:sqlite). Versión actual: ${process.version}`)
  process.exit(1)
}

// ───────────────────────────── utilidades ─────────────────────────────
const qi = (id) => '"' + String(id).replace(/"/g, '""') + '"'      // identificador (Postgres y SQLite)
const strLit = (s) => "'" + s.replace(/'/g, "''") + "'"             // con standard_conforming_strings = on

/** true si p queda dentro del repositorio git que contiene este servicio. */
function dentroDelRepo(p) {
  let repo = ROOT
  while (!existsSync(path.join(repo, '.git'))) { const up = path.dirname(repo); if (up === repo) return false; repo = up }
  const rel = path.relative(repo, path.resolve(p))
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

/** Mensaje de error de Postgres sin valores de datos (solo código, tabla, columna, constraint). */
function limpiarError(e) {
  let msg = String(e?.message ?? e)
    .replace(/((?:invalid input syntax|invalid input value|out of range|value too long|invalid byte sequence)[^:"]*)(:?\s*)".*$/i, '$1: <oculto>')
    .replace(/(Key \().*$/i, '$1…)')
  const extra = [e?.table && `tabla ${e.table}`, e?.column && `columna ${e.column}`, e?.constraint && `constraint ${e.constraint}`].filter(Boolean).join(', ')
  return `${e?.code ?? ''} ${msg}${extra ? ` (${extra})` : ''}`.trim()
}

class Problemas {
  constructor() { this.m = new Map() }
  add(tabla, col, tipo, n = 1) {
    const k = `${tabla}.${col}`
    const e = this.m.get(k) ?? {}
    e[tipo] = (e[tipo] ?? 0) + n
    this.m.set(k, e)
  }
  get vacio() { return this.m.size === 0 }
  imprimir(indent = '  ') {
    for (const [k, e] of [...this.m].sort()) console.log(`${indent}${k}: ${Object.entries(e).map(([t, n]) => `${t}=${n}`).join(', ')}`)
  }
}
const DESCRIPCION = {
  vacio_a_null: "'' en columna numérica → NULL",
  no_numerico: 'texto no numérico en columna numérica (Postgres lo rechaza: la tabla falla)',
  decimal_en_entero: 'número con decimales en columna entera (Postgres lo rechaza: la tabla falla)',
  nul_quitado: 'carácter NUL (\\0) en texto → se quitó (Postgres no admite NUL en text)',
  blob_en_texto: 'BLOB en columna de texto → se pasó como texto UTF-8',
  json_invalido: 'JSON inválido en columna con CHECK json_valid (la tabla falla)',
  null_en_not_null: 'NULL en columna NOT NULL (la tabla falla)',
  fecha_no_iso: 'columna de fecha con valor no ISO 8601 (informativo: la columna es text)',
  fk_huerfana: 'fila de D1 cuya FK apunta a una fila inexistente (la tabla falla)',
  usuario_mayusculas: 'username con mayúsculas: el login busca en minúsculas (informativo)',
  columna_solo_d1: 'columna de D1 que no existe en el schema Postgres (se omite)',
}
const RE_ISO = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/
const RE_FECHA_NOMBRE = /(^|_)(fecha|fec|date|at|ts|vencimiento)(_|$)|^semana_(desde|hasta)$/i
const RE_INT = /^\s*[-+]?\d+\s*$/
const RE_NUM = /^\s*[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?\s*$|^\s*[-+]?(?:Infinity|NaN)\s*$/i

const ENTEROS = new Set(['bigint', 'integer', 'smallint'])
const FLOTANTES = new Set(['double precision', 'real'])

/** Valor canónico para el checksum (igual para lo que sale de D1 y lo que se lee de Postgres). */
function canon(tipo, v) {
  if (v === null || v === undefined) return '\u0001N'
  if (ENTEROS.has(tipo)) return BigInt(typeof v === 'string' ? v.trim() : v).toString()
  if (FLOTANTES.has(tipo)) return String(Number(v))
  if (tipo === 'numeric') return String(v)
  if (tipo === 'bytea') return v instanceof Uint8Array ? Buffer.from(v).toString('hex') : String(v).replace(/^\\x/, '')
  return String(v)
}
const hashFila = (s) => createHash('sha1').update(s).digest().readBigUInt64BE(0)
const MOD64 = (1n << 64n) - 1n

// ───────────────────────────── D1 → SQLite en memoria ─────────────────────────────
function exportarD1(d1Name, tmp) {
  const out = path.join(tmp, `${d1Name}.sql`)
  const r = spawnSync(process.execPath, [WRANGLER, 'd1', 'export', d1Name, target, '--output', out, '-y'], {
    cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8, env: { ...process.env, CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  if (r.status !== 0 || !existsSync(out)) {
    throw new Error(`wrangler d1 export ${d1Name} ${target} falló (código ${r.status}).\n${(r.stderr || r.stdout || '').split('\n').filter(l => !/^\s*$/.test(l)).slice(-8).join('\n')}`)
  }
  return out
}

function cargarEnMemoria(dumpFile) {
  const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false })
  db.exec(readFileSync(dumpFile, 'utf8'))
  return db
}

/** Esquema de la copia en memoria: tablas, columnas, PKs, FKs, secuencias, filas huérfanas. */
function leerEsquemaSqlite(db) {
  const tablas = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`).all()
    .filter(t => !TABLAS_IGNORADAS.test(t.name))
  let seqs = new Map()
  try { seqs = new Map(db.prepare('SELECT name, seq FROM sqlite_sequence').all().map(r => [r.name, BigInt(r.seq)])) } catch { /* sin AUTOINCREMENT */ }
  const huerfanas = new Map()
  for (const r of db.prepare('PRAGMA foreign_key_check').all()) huerfanas.set(r.table, (huerfanas.get(r.table) ?? 0) + 1)
  return tablas.map(t => {
    const cols = db.prepare(`SELECT name, pk FROM pragma_table_info(?) ORDER BY cid`).all(t.name)
    const fks = db.prepare('SELECT DISTINCT "table" AS ref FROM pragma_foreign_key_list(?)').all(t.name).map(r => r.ref)
    const pk = cols.filter(c => c.pk > 0).sort((a, b) => a.pk - b.pk).map(c => c.name)
    return { name: t.name, cols: cols.map(c => c.name), pk, fks, seq: seqs.get(t.name) ?? null, huerfanas: huerfanas.get(t.name) ?? 0 }
  })
}

/** Orden topológico por FKs (padres primero). */
function ordenarPorFK(tablas) {
  const names = new Set(tablas.map(t => t.name))
  const deps = new Map(tablas.map(t => [t.name, new Set(t.fks.filter(r => r !== t.name && names.has(r)))]))
  const orden = []; const hechos = new Set()
  let avance = true
  while (avance) {
    avance = false
    for (const t of [...tablas].sort((a, b) => a.name.localeCompare(b.name))) {
      if (hechos.has(t.name)) continue
      if ([...deps.get(t.name)].every(d => hechos.has(d))) { orden.push(t); hechos.add(t.name); avance = true }
    }
  }
  const ciclo = tablas.filter(t => !hechos.has(t.name))
  return { orden: [...orden, ...ciclo], ciclo: ciclo.map(t => t.name) }
}

// ───────────────────────────── destino: Postgres / PGlite ─────────────────────────────
async function importarPaquete(nombre) {
  const bases = [process.env.ALAS_NODE_MODULES, ROOT].filter(Boolean)
  for (const base of bases) {
    const dir = path.join(base, 'node_modules', ...nombre.split('/'))
    const pj = path.join(dir, 'package.json')
    if (!existsSync(pj)) continue
    const pkg = JSON.parse(readFileSync(pj, 'utf8'))
    const e = pkg.exports?.['.'] ?? pkg.exports
    const pick = (x) => typeof x === 'string' ? x : x && (pick(x.import) ?? pick(x.default) ?? pick(x.node))
    return import(pathToFileURL(path.join(dir, pick(e) ?? pkg.module ?? pkg.main ?? 'index.js')).href)
  }
  return null
}

/** Conexión con interfaz mínima: query(sql, params) → rows · close(). */
async function conectarDestino() {
  if (usarPglite) {
    const { nuevaPGlite } = await import(pathToFileURL(path.join(ROOT, 'supabase', 'pglite.mjs')).href)
    const db = await nuevaPGlite({ esquema: true })
    return {
      nombre: `PGlite ${(await db.query('SHOW server_version')).rows[0].server_version} (memoria)`,
      query: async (sql, params) => (await db.query(sql, params)).rows,
      close: () => db.close(),
    }
  }
  const pgMod = await importarPaquete('pg')
  const pg = pgMod?.default ?? pgMod
  if (!pg?.Client) { console.error('Falta el paquete pg. Instalarlo en services/alas-api: npm install pg'); process.exit(1) }
  const url = urlDestino()
  let u
  try { u = new URL(url) } catch { console.error('DATABASE_URL inválida (se espera postgresql://usuario:clave@host:puerto/base).'); process.exit(1) }
  const sslmode = (u.searchParams.get('sslmode') || '').toLowerCase()
  for (const k of ['sslmode', 'ssl', 'sslcert', 'sslkey', 'sslrootcert', 'sslpassword', 'uselibpqcompat', 'pgbouncer']) u.searchParams.delete(k)
  const ca = process.env.DATABASE_CA_CERT
  const ssl = sslmode === 'disable' ? false : ca ? { ca: ca.replace(/\\n/g, '\n'), rejectUnauthorized: true } : { rejectUnauthorized: false }
  if (ssl && !ca) console.warn('AVISO: sin DATABASE_CA_CERT la conexión va cifrada pero sin verificar el certificado del servidor.')
  // Todos los tipos vuelven como texto: el script los canoniza él mismo.
  const client = new pg.Client({ connectionString: u.toString(), ssl, types: { getTypeParser: () => (v) => v }, connectionTimeoutMillis: 15000 })
  try { await client.connect() } catch (e) { console.error(`No se pudo conectar a Postgres: ${limpiarError(e)}`); process.exit(1) }
  await client.query(`SET statement_timeout = '15min'`)
  return {
    nombre: `Postgres ${u.hostname.replace(/^[^.]*\./, '*.')}`,
    query: async (sql, params) => (await client.query(sql, params)).rows,
    close: () => client.end(),
  }
}

function urlDestino() {
  if (!process.env.DATABASE_URL) {
    const envFile = path.join(ROOT, '.env')
    if (existsSync(envFile)) { try { process.loadEnvFile(envFile) } catch { /* se informa abajo */ } }
  }
  const url = process.env.DATABASE_URL
  if (!url) {
    console.error('Falta DATABASE_URL. Opciones (no se pasa por argumento ni se imprime):')
    console.error('  · crear services/alas-api/.env (está en .gitignore) con una línea:')
    console.error('      DATABASE_URL=postgresql://postgres:<clave>@db.<proyecto>.supabase.co:5432/postgres')
    console.error('    (Supabase → Project Settings → Database → Connection string; directa o pooler en modo sesión)')
    console.error('  · o definir la variable de entorno DATABASE_URL en la terminal antes de correr el script.')
    console.error('  Para probar sin Supabase: --pglite. Para generar .sql sin conectarse: --solo-sql <dir>.')
    process.exit(1)
  }
  return url
}

/** Columnas del schema destino: Map(tabla → { cols: Map(col → {tipo, notNull, ident, json}), triggers }) */
async function leerDestino(db, schema) {
  const rows = await db.query(
    `SELECT c.relname AS tabla, a.attname AS col, format_type(a.atttypid, a.atttypmod) AS tipo, a.attnotnull AS nn,
            a.attidentity AS ident, (d.adbin IS NOT NULL) AS def,
            EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = c.oid AND NOT t.tgisinternal) AS trg
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
       LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
      WHERE n.nspname = $1 AND c.relkind = 'r' ORDER BY c.relname, a.attnum`, [schema])
  const checks = await db.query(
    `SELECT c.relname AS tabla, pg_get_constraintdef(k.oid) AS def FROM pg_constraint k
       JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1 AND k.contype = 'c' AND pg_get_constraintdef(k.oid) ILIKE '%json_valid%'`, [schema])
  const out = new Map()
  for (const r of rows) {
    const t = out.get(r.tabla) ?? { cols: new Map(), triggers: false }
    const si = (v) => v === true || v === 't'
    t.cols.set(r.col, { tipo: r.tipo, notNull: si(r.nn), ident: !!r.ident, def: si(r.def), json: false })
    t.triggers = t.triggers || si(r.trg)
    out.set(r.tabla, t)
  }
  for (const c of checks) {
    const t = out.get(c.tabla)
    for (const m of c.def.matchAll(/json_valid\(\(?"?(\w+)"?\)?/gi)) if (t?.cols.get(m[1])) t.cols.get(m[1]).json = true
  }
  return out
}

// ───────────────────────────── conversión de valores ─────────────────────────────
/** Valor SQLite → parámetro Postgres (string | number | Buffer | null), registrando problemas. */
function convertir(v, c, tabla, prob) {
  if (v === null || v === undefined) { if (c.notNull && !(c.ident)) prob.add(tabla, c.name, 'null_en_not_null'); return null }
  const vacioNull = () => { prob.add(tabla, c.name, 'vacio_a_null'); if (c.notNull) prob.add(tabla, c.name, 'null_en_not_null'); return null }
  if (ENTEROS.has(c.tipo)) {
    if (typeof v === 'bigint') return v.toString()
    if (typeof v === 'number') { if (!Number.isInteger(v)) prob.add(tabla, c.name, 'decimal_en_entero'); return String(v) }
    if (v instanceof Uint8Array) { prob.add(tabla, c.name, 'no_numerico'); return Buffer.from(v).toString('utf8') }
    const s = String(v)
    if (s === '') return vacioNull()
    if (!RE_INT.test(s)) prob.add(tabla, c.name, RE_NUM.test(s) ? 'decimal_en_entero' : 'no_numerico')
    return s.trim()
  }
  if (FLOTANTES.has(c.tipo) || c.tipo === 'numeric') {
    if (typeof v === 'bigint') return v.toString()
    if (typeof v === 'number') return v
    if (v instanceof Uint8Array) { prob.add(tabla, c.name, 'no_numerico'); return Buffer.from(v).toString('utf8') }
    const s = String(v)
    if (s === '') return vacioNull()
    if (!RE_NUM.test(s)) prob.add(tabla, c.name, 'no_numerico')
    return s.trim()
  }
  if (c.tipo === 'bytea') return v instanceof Uint8Array ? Buffer.from(v) : Buffer.from(String(v), 'utf8')
  let s
  if (v instanceof Uint8Array) { prob.add(tabla, c.name, 'blob_en_texto'); s = Buffer.from(v).toString('utf8') } else s = String(v)
  if (s.includes('\u0000')) { prob.add(tabla, c.name, 'nul_quitado'); s = s.replace(/\u0000/g, '') }
  if (c.json) { try { JSON.parse(s) } catch { prob.add(tabla, c.name, 'json_invalido') } }
  else if (RE_FECHA_NOMBRE.test(c.name) && s !== '' && !RE_ISO.test(s)) prob.add(tabla, c.name, 'fecha_no_iso')
  return s
}

/** Literal SQL de un parámetro ya convertido (para --solo-sql). */
function literal(v, c) {
  if (v === null) return 'NULL'
  if (Buffer.isBuffer(v)) return `'\\x${v.toString('hex')}'::bytea`
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : `'${v}'::double precision`
  if (ENTEROS.has(c.tipo) || FLOTANTES.has(c.tipo) || c.tipo === 'numeric') return `${strLit(v)}::${c.tipo}`
  return strLit(v)
}

// ───────────────────────────── plan por módulo ─────────────────────────────
function planModulo(lite, modulo, destino) {
  const prob = new Problemas()
  const avisos = []
  const esquema = leerEsquemaSqlite(lite)
  const { orden, ciclo } = ordenarPorFK(esquema)
  if (ciclo.length) avisos.push(`ciclo de FKs entre: ${ciclo.join(', ')} (puede fallar la carga)`)
  const enD1 = new Set(esquema.map(t => t.name))
  for (const t of destino.keys()) if (!enD1.has(t)) avisos.push(`${t}: existe en Postgres pero no en D1 (no se toca)`)
  const tablas = []
  for (const t of orden) {
    const dt = destino.get(t.name)
    if (!dt) { avisos.push(`${t.name}: no existe en el schema ${modulo} de Postgres → se omite`); continue }
    const cols = []
    for (const name of t.cols) {
      const d = dt.cols.get(name)
      if (!d) { prob.add(t.name, name, 'columna_solo_d1'); continue }
      cols.push({ name, ...d })
    }
    for (const [name, d] of dt.cols) {
      if (!t.cols.includes(name) && d.notNull && !d.def && !d.ident) avisos.push(`${t.name}.${name}: NOT NULL sin DEFAULT en Postgres y no existe en D1 (el INSERT fallará)`)
    }
    if (t.huerfanas) prob.add(t.name, '(fk)', 'fk_huerfana', t.huerfanas)
    const count = Number(lite.prepare(`SELECT COUNT(*) AS n FROM ${qi(t.name)}`).get().n)
    const identCol = cols.find(c => c.ident)
    tablas.push({
      nombre: t.name, cols, count, pk: t.pk, seq: t.seq, identCol, triggers: dt.triggers,
      filas: 0, checksum: 0n, maxIdent: null,
      /** Genera lotes { sql, params, filas } (parametrizados) o literales si literales = true. */
      *lotes(literales = false) {
        this.filas = 0; this.checksum = 0n; this.maxIdent = null
        if (!cols.length) return
        const head = `INSERT INTO ${qi(modulo)}.${qi(t.name)} (${cols.map(c => qi(c.name)).join(', ')})` +
          (identCol ? ' OVERRIDING SYSTEM VALUE' : '') + ' VALUES '
        const maxFilas = Math.max(1, Math.min(LOTE_MAX_FILAS, Math.floor(MAX_PARAMS / cols.length)))
        const orderBy = t.pk.length ? t.pk.map(qi).join(', ') : 'rowid'
        const stmt = lite.prepare(`SELECT ${cols.map(c => qi(c.name)).join(', ')} FROM ${qi(t.name)} ORDER BY ${orderBy}`)
        stmt.setReadBigInts(true)
        let tuplas = [], params = [], bytes = 0, n = 0
        const flush = () => {
          const lote = { sql: head + tuplas.join(literales ? ',\n' : ', '), params, filas: n }
          tuplas = []; params = []; bytes = 0; n = 0
          return lote
        }
        for (const row of stmt.iterate()) {
          const vals = cols.map(c => convertir(row[c.name], c, t.name, prob))
          const canonFila = vals.map((v, i) => canon(cols[i].tipo, v)).join('\u0000')
          this.checksum = (this.checksum + hashFila(canonFila)) & MOD64
          this.filas++
          if (identCol) {
            const v = vals[cols.indexOf(identCol)]
            if (v !== null && RE_INT.test(String(v))) { const b = BigInt(v); if (this.maxIdent === null || b > this.maxIdent) this.maxIdent = b }
          }
          let tupla
          if (literales) tupla = '(' + vals.map((v, i) => literal(v, cols[i])).join(', ') + ')'
          else {
            tupla = '(' + vals.map((_, i) => `$${params.length + i + 1}`).join(', ') + ')'
            params.push(...vals)
          }
          const b = Buffer.byteLength(canonFila) + tupla.length
          if (n && (n >= maxFilas || bytes + b > LOTE_MAX_BYTES)) {
            // la fila actual va al lote siguiente: rehacer sus placeholders
            const actualParams = literales ? [] : params.splice(params.length - vals.length)
            yield flush()
            if (!literales) { tupla = '(' + vals.map((_, i) => `$${i + 1}`).join(', ') + ')'; params.push(...actualParams) }
          }
          tuplas.push(tupla); bytes += b; n++
        }
        if (n) yield flush()
      },
      /** SQL de setval para la columna IDENTITY (después de recorrer lotes()). */
      setvalSql() {
        if (!identCol) return null
        let m = this.maxIdent ?? 0n
        if (this.seq !== null && this.seq > m) m = this.seq
        const sq = `pg_get_serial_sequence('${modulo}.${t.name.replace(/'/g, "''")}', '${identCol.name}')`
        return m > 0n ? `SELECT setval(${sq}, ${m}, true)` : `SELECT setval(${sq}, 1, false)`
      },
    })
  }
  if (modulo === 'core') {
    const n = Number(lite.prepare(`SELECT COUNT(*) AS n FROM users WHERE username <> lower(username)`).get()?.n ?? 0)
    if (n) prob.add('users', 'username', 'usuario_mayusculas', n)
  }
  return { modulo, tablas, prob, avisos }
}

// ───────────────────────────── carga ─────────────────────────────
async function cargar(db, plan) {
  const s = qi(plan.modulo)
  let errores = 0
  try {
    await db.query('BEGIN')
    for (const t of [...plan.tablas].reverse()) await db.query(`DELETE FROM ${s}.${qi(t.nombre)}`)
    await db.query('COMMIT')
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {})
    console.error(`  ERROR vaciando tablas: ${limpiarError(e)} — no se carga ${plan.modulo}`)
    return 1
  }
  for (const t of plan.tablas) {
    const tabla = `${s}.${qi(t.nombre)}`
    try {
      await db.query('BEGIN')
      if (t.triggers) await db.query(`ALTER TABLE ${tabla} DISABLE TRIGGER USER`)
      for (const lote of t.lotes()) await db.query(lote.sql, lote.params)
      if (t.triggers) await db.query(`ALTER TABLE ${tabla} ENABLE TRIGGER USER`)
      const sv = t.setvalSql()
      if (sv) await db.query(sv)
      await db.query('COMMIT')
      console.log(`  ${t.nombre}: ${t.filas} filas`)
    } catch (e) {
      errores++
      await db.query('ROLLBACK').catch(() => {})
      console.error(`  ERROR en ${t.nombre}: ${limpiarError(e)} (tabla revertida, queda vacía)`)
      for (const _ of t.lotes()) { /* completa conteo/checksum para la verificación */ }
    }
  }
  return errores
}

async function verificarDestino(db, plan) {
  console.log('  verificación (D1 vs Postgres: filas y checksum de todas las columnas):')
  let dif = 0
  for (const t of plan.tablas) {
    let n = 0, suma = 0n
    if (t.cols.length) {
      const sel = `SELECT ${t.cols.map(c => qi(c.name)).join(', ')} FROM ${qi(plan.modulo)}.${qi(t.nombre)}`
      await db.query('BEGIN')
      try {
        await db.query(`DECLARE verif NO SCROLL CURSOR FOR ${sel}`)
        for (;;) {
          const rows = await db.query('FETCH 5000 FROM verif')
          if (!rows.length) break
          for (const r of rows) {
            n++
            suma = (suma + hashFila(t.cols.map(c => canon(c.tipo, r[c.name])).join('\u0000'))) & MOD64
          }
        }
        await db.query('CLOSE verif')
      } finally { await db.query('COMMIT').catch(() => {}) }
    }
    const okN = n === t.filas && n === t.count, okS = suma === t.checksum
    if (!okN || !okS) dif++
    console.log(`    ${okN && okS ? 'OK ' : 'DIF'} ${t.nombre}: D1=${t.count} Postgres=${n}${okS ? ' checksum=igual' : ' checksum=DISTINTO'}`)
  }
  return dif
}

function escribirSql(plan, dir) {
  mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `${plan.modulo}.sql`)
  const fd = openSync(file, 'w')
  const w = (x) => writeSync(fd, x)
  const s = qi(plan.modulo)
  try {
    w(`-- Copia de datos D1 → Postgres · schema ${plan.modulo} · generado ${new Date().toISOString()} desde D1 ${target.slice(2)}\n`)
    w('-- Contiene DATOS REALES: no subir a git ni compartir fuera del Grupo; borrar después de ejecutar.\n')
    w('-- Re-ejecutable: vacía las tablas del módulo y las vuelve a cargar. psql: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f <archivo>\n\n')
    w("SET standard_conforming_strings = on;\nSET client_encoding = 'UTF8';\n\nBEGIN;\n")
    for (const t of [...plan.tablas].reverse()) w(`DELETE FROM ${s}.${qi(t.nombre)};\n`)
    w('COMMIT;\n')
    for (const t of plan.tablas) {
      const tabla = `${s}.${qi(t.nombre)}`
      w(`\n-- ${t.nombre}: ${t.count} filas\nBEGIN;\n`)
      if (t.triggers) w(`ALTER TABLE ${tabla} DISABLE TRIGGER USER;\n`)
      for (const lote of t.lotes(true)) w(lote.sql + ';\n')
      if (t.triggers) w(`ALTER TABLE ${tabla} ENABLE TRIGGER USER;\n`)
      const sv = t.setvalSql()
      if (sv) w(sv + ';\n')
      w('COMMIT;\n')
    }
    if (verificar) {
      w('\n-- Verificación: filas esperadas según D1\n')
      w(plan.tablas.map(t => `SELECT ${strLit(t.nombre)} AS tabla, COUNT(*) AS filas, ${t.filas} AS esperadas, ` +
        `CASE WHEN COUNT(*) = ${t.filas} THEN 'OK' ELSE 'DIFERENTE' END AS estado FROM ${s}.${qi(t.nombre)}`).join('\nUNION ALL\n') + ';\n')
    }
  } finally { closeSync(fd) }
  return file
}

// ───────────────────────────── principal ─────────────────────────────
if (soloSqlDir && dentroDelRepo(soloSqlDir)) {
  console.warn(`AVISO: ${soloSqlDir} está dentro de un repositorio git. Los .sql tienen datos reales: no los subas (preferí un directorio temporal).`)
}
if (target === '--remote') {
  console.warn('AVISO: --remote exporta cada base completa (todas sus filas cuentan como leídas) y la bloquea mientras dura.')
}

// El destino se abre ANTES de exportar nada (así un error de conexión no deja dumps a medias).
// --solo-sql necesita igual un catálogo con el esquema: usa una PGlite con supabase/schema.
let destino
if (soloSqlDir) {
  const { nuevaPGlite } = await import(pathToFileURL(path.join(ROOT, 'supabase', 'pglite.mjs')).href)
  const p = await nuevaPGlite({ esquema: true })
  destino = { nombre: 'archivos .sql', query: async (sql, params) => (await p.query(sql, params)).rows, close: () => p.close() }
} else destino = await conectarDestino()
console.log(`Destino: ${destino.nombre}`)

const tmp = mkdtempSync(path.join(tmpdir(), 'd1-a-supabase-'))
// el dump de D1 tiene datos reales: se borra siempre, también si algo llama a process.exit
const borrarTmp = () => rmSync(tmp, { recursive: true, force: true })
process.on('exit', borrarTmp)
process.on('SIGINT', () => process.exit(130))
let fallos = 0
const resumen = []
try {
  for (const modulo of modulos) {
    const d1Name = MODULOS[modulo]
    console.log(`\n== ${modulo}: ${d1Name} (${target.slice(2)}) → schema ${modulo}`)
    const dest = await leerDestino(destino, modulo)
    if (!dest.size) { console.error(`  El schema ${modulo} no existe o no tiene tablas: aplicar antes supabase/schema/NN_${modulo}.sql`); fallos++; continue }
    let lite
    try { lite = cargarEnMemoria(exportarD1(d1Name, tmp)) } catch (e) { console.error(`  ${e.message}`); fallos++; continue }
    try {
      const plan = planModulo(lite, modulo, dest)
      for (const a of plan.avisos) console.log(`  esquema: ${a}`)
      let dif = 0
      if (soloSqlDir) {
        const f = escribirSql(plan, path.resolve(soloSqlDir))
        console.log(`  → ${f}`)
        for (const t of plan.tablas) {
          console.log(`    ${t.nombre}: ${t.filas} filas${t.filas === t.count ? '' : `  ¡DIFERENCIA! (COUNT=${t.count})`}`)
          if (t.filas !== t.count) fallos++
        }
      } else {
        fallos += await cargar(destino, plan)
        if (verificar) { dif = await verificarDestino(destino, plan); fallos += dif }
      }
      if (!plan.prob.vacio) { console.log('  datos a revisar (tabla.columna: problema=cantidad):'); plan.prob.imprimir('    ') }
      resumen.push({ modulo, tablas: plan.tablas.length, filas: plan.tablas.reduce((a, t) => a + t.filas, 0), dif, prob: plan.prob })
    } finally { lite.close() }
  }
} finally {
  borrarTmp()
  await destino.close()
}

console.log('\nResumen:')
for (const r of resumen) console.log(`  ${r.modulo}: ${r.tablas} tablas, ${r.filas} filas${verificar && !soloSqlDir ? (r.dif ? `, ${r.dif} tabla(s) con diferencias` : ', verificación OK') : ''}`)
const tipos = new Set(resumen.flatMap(r => [...r.prob.m.values()].flatMap(e => Object.keys(e))))
if (tipos.size) { console.log('Referencias:'); for (const t of tipos) console.log(`  ${t}: ${DESCRIPCION[t] ?? t}`) }
if (fallos) { console.error(`\n${fallos} problema(s): revisar arriba.`); process.exit(1) }
