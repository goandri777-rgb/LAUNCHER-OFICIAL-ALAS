// Copia final: Supabase VIEJOS (launcher-tawny, en producción) → Supabase nuevo (un schema por módulo).
//
//   node scripts/copiar-supabase-viejo.mjs <módulo|todos> [--pglite <dir>] [--verificar] [--solo-leer]
//                                          [--claves <archivo>] [--plan <archivo>] [--confirmar]
//                                          [--vaciar-si-origen-vacio] [--archivo <export.json|csv>]
//
//   módulos: los de scripts/plan-copia-final.json (caja flete facturas calendario otif personal).
//   "todos" no incluye los módulos marcados solo_archivo (personal): se corren aparte con --archivo.
//
// --archivo: export hecho por el usuario en el SQL Editor del proyecto viejo (tablas que anon no puede
//   leer por RLS). Un objeto JSON { "<tabla origen>": [filas como las da to_json] }, o el CSV/JSON que
//   descarga el SQL Editor con esa única columna. Las tablas que estén en el archivo salen de ahí (conteo
//   = filas del archivo); las demás, del REST como siempre. El archivo tiene datos reales: borrarlo al terminar.
//
// ORIGEN (SOLO LECTURA): REST de cada proyecto viejo con su clave anon (las mismas claves públicas que
//   usaban las páginas). Claves en un JSON { "<ref>": "<anon key>" }; por defecto ./supabase-anon.json
//   (en .gitignore). Se rechaza cualquier clave que no sea de rol anon / publishable (nunca service_role).
//   Solo se hacen GET y HEAD. Paginación por clave primaria (keyset), páginas de 1000.
//   Cada tabla se lee UNA vez a un temporal FUERA del repo (datos reales: se borra siempre al salir).
//
// DESTINO (uno de):
//   (por defecto)    Postgres con DATABASE_URL (variable de entorno o services/alas-api/.env). Nunca se
//                    imprime. Exige --confirmar y que la URL sea del proyecto destino_ref del plan
//                    (y nunca de un proyecto viejo).
//   --pglite <dir>   PGlite en disco en <dir> (prueba). Se aplica supabase/schema + migraciones + seed
//                    (re-ejecutable, anotado en public._alas_pglite_aplicados como src/lib/db/pglite.js).
//   --solo-leer      no escribe nada: lee el origen completo, convierte contra el esquema (PGlite en memoria)
//                    e informa conteos, columnas y conversiones.
//
// Carga, por módulo (todo o nada): primero se lee TODO el módulo; si alguna tabla falla, no se toca el
//   destino. Después, UNA transacción: DELETE de las tablas del plan en orden inverso de FKs, INSERT por
//   lotes (≤ 65535 parámetros, ≤ 4 MB) en orden de FKs con los triggers de usuario apagados
//   (DISABLE TRIGGER USER), SQL de tablas calculadas, setval de las IDENTITY a max(id). Error → ROLLBACK.
//   Tabla con 0 filas legibles en el origen y filas en el destino: se CONSERVA (puede ser RLS que oculta
//   filas a anon) salvo --vaciar-si-origen-vacio. Si eso choca con una FK hacia una tabla que se recarga,
//   el módulo no se carga.
//   Siempre verifica conteos (origen HEAD / leídas / destino). --verificar agrega checksum de las
//   columnas copiadas (suma de sha1 por fila, sin orden).
//
// Conversiones (destino: text, bigint, smallint, double precision): true/false → 1/0 · objeto/array →
//   texto JSON · fecha-hora con zona → ISO UTC (toISOString) · sin zona → tomada como UTC · columna
//   "hora" HH:MM:SS → HH:MM · número → texto en columnas text · '' en numérica → NULL · NUL quitado.
//   Las mismas reglas que scripts/importar-supabase.mjs. Se informan por tabla.columna con cantidades.
//
// Seguridad: nunca imprime filas, valores, claves ni URLs; solo nombres de tablas/columnas y cantidades.

import { createHash } from 'node:crypto'
import { closeSync, createReadStream, existsSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, writeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const MAX_PARAMS = 65535
const LOTE_MAX_BYTES = 4 * 1024 * 1024
const LOTE_MAX_FILAS = 2000

// ───────────────────────────── argumentos ─────────────────────────────
const args = process.argv.slice(2)
const flag = (f) => args.includes(f)
const valor = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined }
const planFile = path.resolve(valor('--plan') ?? path.join(ROOT, 'scripts', 'plan-copia-final.json'))
const PLAN = JSON.parse(readFileSync(planFile, 'utf8'))
const REGLAS = { fechas_a_iso_utc: true, hora_hhmm: ['hora'], tamano_pagina: 1000, ...(PLAN.reglas ?? {}) }
const PAGINA = REGLAS.tamano_pagina

const modArg = args[0]
const pgliteDir = valor('--pglite')
const soloLeer = flag('--solo-leer')
const verificar = flag('--verificar')
const vaciarSiVacio = flag('--vaciar-si-origen-vacio')
const clavesFile = path.resolve(valor('--claves') ?? path.join(ROOT, 'supabase-anon.json'))
const archivoArg = valor('--archivo')

const uso = () => {
  console.error('Uso: node scripts/copiar-supabase-viejo.mjs <módulo|todos> [--pglite <dir>] [--verificar] [--solo-leer] [--claves <archivo>] [--confirmar] [--vaciar-si-origen-vacio] [--archivo <export>]')
  console.error(`Módulos: ${Object.keys(PLAN.modulos).join(', ')}`)
  process.exit(1)
}
if (!modArg || modArg.startsWith('--') || !(modArg === 'todos' || PLAN.modulos[modArg])) uso()
if ((flag('--pglite') && (!pgliteDir || pgliteDir.startsWith('--'))) || (pgliteDir && soloLeer)) uso()
if (flag('--archivo') && (!archivoArg || archivoArg.startsWith('--'))) uso()
if (!pgliteDir && !soloLeer && !flag('--confirmar')) {
  console.error('Destino real (DATABASE_URL): agregar --confirmar. Para probar: --pglite <dir> o --solo-leer.')
  process.exit(1)
}
const modulos = modArg === 'todos' ? Object.keys(PLAN.modulos).filter(m => !PLAN.modulos[m].solo_archivo) : [modArg]
if (modArg !== 'todos' && PLAN.modulos[modArg].solo_archivo && !archivoArg) {
  console.error(`${modArg}: sus tablas no se leen con anon; exportarlas desde el SQL Editor y pasar --archivo <export>.`)
  process.exit(1)
}
const REFS_VIEJOS = new Set(Object.values(PLAN.modulos).flatMap(m => m.fuentes.map(f => f.ref)))

// ───────────────────────────── utilidades ─────────────────────────────
// CSV mínimo (RFC 4180: comillas dobles, "" escapado, saltos de línea dentro de comillas).
function parseCsv(texto) {
  const filas = []; let fila = []; let campo = ''; let q = false
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i]
    if (q) { if (ch === '"') { if (texto[i + 1] === '"') { campo += '"'; i++ } else q = false } else campo += ch; continue }
    if (ch === '"') q = true
    else if (ch === ',') { fila.push(campo); campo = '' }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && texto[i + 1] === '\n') i++; fila.push(campo); campo = ''; filas.push(fila); fila = [] }
    else campo += ch
  }
  if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila) }
  return filas.filter(f => f.some(c => c !== ''))
}

// Devuelve { "<tabla>": [filas] } a partir del export (ver --archivo arriba). Nunca imprime contenido.
function leerArchivoExport(file) {
  const texto = readFileSync(path.resolve(file), 'utf8').replace(/^\uFEFF/, '')
  const esTablas = (o) => o && typeof o === 'object' && !Array.isArray(o) && Object.values(o).every(Array.isArray)
  const desenvolver = (v) => {
    if (typeof v === 'string') { try { v = JSON.parse(v) } catch { return null } }
    if (esTablas(v)) return v
    // [{ datos: {...} }] o { datos: {...} }: una fila con una sola columna
    const uno = Array.isArray(v) && v.length === 1 ? v[0] : v
    if (uno && typeof uno === 'object' && !Array.isArray(uno)) {
      const vals = Object.values(uno)
      if (vals.length === 1) return desenvolver(vals[0])
    }
    return null
  }
  let out = null
  try { out = desenvolver(JSON.parse(texto)) } catch {
    const filas = parseCsv(texto)
    // encabezado + una fila con una columna
    if (filas.length === 2 && filas[1].length === 1) out = desenvolver(filas[1][0])
  }
  if (!out) { console.error('--archivo: formato no reconocido (se espera el export de una sola columna con { "<tabla>": [filas] }).'); process.exit(1) }
  return out
}
const qi = (id) => '"' + String(id).replace(/"/g, '""') + '"'
const seg = (ms) => `${(ms / 1000).toFixed(1)} s`

function limpiarError(e) {
  let msg = String(e?.message ?? e)
    .replace(/((?:invalid input syntax|invalid input value|out of range|value too long|invalid byte sequence)[^:"]*)(:?\s*)".*$/i, '$1: <oculto>')
    .replace(/(Key \().*$/i, '$1…)')
    .replace(/postgres(ql)?:\/\/\S+/gi, '<url>')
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
  imprimir(indent) { for (const [k, e] of [...this.m].sort()) console.log(`${indent}${k}: ${Object.entries(e).map(([t, n]) => `${t}=${n}`).join(', ')}`) }
}
const DESCRIPCION = {
  bool_a_entero: 'true/false → 1/0',
  json_a_texto: 'objeto/array → texto JSON',
  fecha_iso_utc: 'fecha-hora con zona → ISO UTC',
  fecha_sin_zona: 'fecha-hora sin zona → tomada como UTC (revisar)',
  hora_hhmm: 'HH:MM:SS → HH:MM',
  numero_a_texto: 'número en columna text → texto',
  vacio_a_null: "'' en columna numérica → NULL",
  no_numerico: 'texto no numérico en columna numérica (la carga falla)',
  decimal_en_entero: 'decimal en columna entera (la carga falla)',
  nul_quitado: 'carácter NUL quitado',
  null_en_not_null: 'NULL en NOT NULL (la carga falla)',
  columna_sin_destino: 'columna del origen que no existe en el destino (se omite)',
  falta_en_origen: 'columna del destino que no viene del origen (queda en DEFAULT/NULL)',
  falta_en_origen_not_null: 'columna NOT NULL sin DEFAULT que no viene del origen (la carga falla)',
}
const ENTEROS = new Set(['bigint', 'integer', 'smallint'])
const FLOTANTES = new Set(['double precision', 'real'])
const RE_INT = /^\s*[-+]?\d+\s*$/
const RE_NUM = /^\s*[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?\s*$/
const TS_TZ = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?([+-]\d{2}(:?\d{2})?|Z)$/
const TS_NOTZ = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?$/

function canon(tipo, v) {
  if (v === null || v === undefined) return '\u0001N'
  if (ENTEROS.has(tipo)) return BigInt(typeof v === 'string' ? v.trim() : v).toString()
  if (FLOTANTES.has(tipo) || tipo === 'numeric') return String(Number(v))
  return String(v)
}
const hashFila = (s) => createHash('sha1').update(s).digest().readBigUInt64BE(0)
const MOD64 = (1n << 64n) - 1n

/** Valor JSON de PostgREST → parámetro Postgres según el tipo destino. */
function convertir(v, c, tabla, prob) {
  if (v === null || v === undefined) { if (c.notNull && !c.ident && !c.def) prob.add(tabla, c.name, 'null_en_not_null'); return null }
  if (typeof v === 'boolean') { prob.add(tabla, c.name, 'bool_a_entero'); return ENTEROS.has(c.tipo) || FLOTANTES.has(c.tipo) ? (v ? 1 : 0) : (v ? '1' : '0') }
  if (typeof v === 'object') { prob.add(tabla, c.name, 'json_a_texto'); v = JSON.stringify(v) }
  if (ENTEROS.has(c.tipo)) {
    if (typeof v === 'number') { if (!Number.isInteger(v)) prob.add(tabla, c.name, 'decimal_en_entero'); return String(v) }
    const s = String(v)
    if (s.trim() === '') { prob.add(tabla, c.name, 'vacio_a_null'); if (c.notNull) prob.add(tabla, c.name, 'null_en_not_null'); return null }
    if (!RE_INT.test(s)) prob.add(tabla, c.name, RE_NUM.test(s) ? 'decimal_en_entero' : 'no_numerico')
    return s.trim()
  }
  if (FLOTANTES.has(c.tipo) || c.tipo === 'numeric') {
    if (typeof v === 'number') return v
    const s = String(v)
    if (s.trim() === '') { prob.add(tabla, c.name, 'vacio_a_null'); if (c.notNull) prob.add(tabla, c.name, 'null_en_not_null'); return null }
    if (!RE_NUM.test(s)) prob.add(tabla, c.name, 'no_numerico')
    return s.trim()
  }
  if (typeof v === 'number') { prob.add(tabla, c.name, 'numero_a_texto'); return String(v) }
  let s = String(v)
  if (s.includes('\u0000')) { prob.add(tabla, c.name, 'nul_quitado'); s = s.replace(/\u0000/g, '') }
  if (REGLAS.fechas_a_iso_utc) {
    if (TS_TZ.test(s)) {
      const d = new Date(s.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'))
      if (!Number.isNaN(d.getTime())) { s = d.toISOString(); prob.add(tabla, c.name, 'fecha_iso_utc') }
    } else if (TS_NOTZ.test(s)) {
      const d = new Date(s.replace(' ', 'T') + 'Z')
      if (!Number.isNaN(d.getTime())) { s = d.toISOString(); prob.add(tabla, c.name, 'fecha_sin_zona') }
    }
  }
  if (REGLAS.hora_hhmm.includes(c.name) && /^\d{2}:\d{2}:\d{2}/.test(s)) { s = s.slice(0, 5); prob.add(tabla, c.name, 'hora_hhmm') }
  return s
}

// ───────────────────────────── origen: REST solo lectura ─────────────────────────────
function cargarClaves() {
  if (!existsSync(clavesFile)) {
    console.error('Falta el archivo de claves anon (JSON { "<ref>": "<anon key>" }). Por defecto services/alas-api/supabase-anon.json (no versionado); otro: --claves <archivo>.')
    process.exit(1)
  }
  const keys = JSON.parse(readFileSync(clavesFile, 'utf8'))
  for (const ref of REFS_VIEJOS) {
    const k = keys[ref]
    if (!k) continue
    if (/^sb_secret_/.test(k)) { console.error(`La clave de ${ref} es secreta: solo se aceptan claves anon/publishable.`); process.exit(1) }
    if (!/^sb_publishable_/.test(k)) {
      let pl = {}
      try { pl = JSON.parse(Buffer.from(String(k).split('.')[1] ?? '', 'base64url').toString()) } catch { /* se rechaza abajo */ }
      if (pl.role !== 'anon') { console.error(`La clave de ${ref} no es de rol anon: se rechaza (solo lectura con clave pública).`); process.exit(1) }
      if (pl.ref && pl.ref !== ref) { console.error(`La clave guardada para ${ref} es de otro proyecto.`); process.exit(1) }
    }
  }
  return keys
}

/** Solo GET/HEAD. Errores sin datos: estado HTTP y código de PostgREST/Postgres. */
async function rest(ref, key, query, { method = 'GET', headers = {}, intentos = 4, timeoutMs = 120_000 } = {}) {
  if (method !== 'GET' && method !== 'HEAD') throw new Error('solo lectura: método no permitido')
  const url = `https://${ref}.supabase.co/rest/v1/${query}`
  let ultimo
  for (let intento = 1; intento <= intentos; intento++) {
    let r
    try {
      r = await fetch(url, { method, headers: { apikey: key, Authorization: `Bearer ${key}`, ...headers }, signal: AbortSignal.timeout(timeoutMs) })
    } catch (e) { ultimo = new Error(e.name === 'TimeoutError' ? `sin respuesta en ${timeoutMs / 1000} s` : `red: ${e.cause?.code ?? e.name}`) }
    if (r) {
      if (r.ok || r.status === 416) return r
      let code = ''
      if (method === 'GET') { try { code = (await r.json())?.code ?? '' } catch { /* sin cuerpo */ } }
      ultimo = new Error(`HTTP ${r.status}${code ? ` ${code}` : ''}`)
      if (r.status < 500 && r.status !== 429) throw ultimo
    }
    if (intento < intentos) await new Promise(res => setTimeout(res, 1500 * intento))
  }
  throw ultimo
}

async function contarOrigen(ref, key, tabla) {
  // count=exact en tablas grandes puede dar timeout (HTTP 500): un solo intento y después count=planned
  for (const [modo, exacto] of [['exact', true], ['planned', false]]) {
    try {
      const r = await rest(ref, key, `${tabla}?select=*`, { method: 'HEAD', headers: { Prefer: `count=${modo}`, Range: '0-0' }, intentos: exacto ? 1 : 2, timeoutMs: exacto ? 45_000 : 60_000 })
      const n = Number((r.headers.get('content-range') || '').split('/')[1])
      if (Number.isFinite(n)) return { n, exacto }
    } catch (e) { if (exacto && /HTTP (401|403|404)/.test(e.message)) return { n: null, exacto, error: e.message } }
  }
  return { n: null, exacto: false, error: 'sin conteo' }
}

const enc = (v) => encodeURIComponent(String(v))
async function getJson(ref, key, query, extra) {
  const r = await rest(ref, key, query, { headers: extra })
  return r.status === 416 ? [] : r.json()
}

/** Lee toda la tabla por páginas; onRows(filas) por página. Keyset por PK (1 o 2 columnas), si no offset. */
async function leerTodo(ref, key, tabla, pk, onRows) {
  const base = `${tabla}?select=*`
  if (pk.length === 1) {
    const [a] = pk
    let last
    for (;;) {
      const rows = await getJson(ref, key, `${base}&order=${a}.asc&limit=${PAGINA}${last !== undefined ? `&${a}=gt.${enc(last)}` : ''}`)
      if (!rows.length) return
      await onRows(rows)
      last = rows[rows.length - 1][a]
    }
  }
  if (pk.length === 2) {
    const [a, b] = pk
    let A, B
    for (;;) {
      if (A !== undefined) {
        // resto del grupo a = A
        const rows = await getJson(ref, key, `${base}&${a}=eq.${enc(A)}&${b}=gt.${enc(B)}&order=${b}.asc&limit=${PAGINA}`)
        if (rows.length) { await onRows(rows); B = rows[rows.length - 1][b]; continue }
      }
      const rows = await getJson(ref, key, `${base}&order=${a}.asc,${b}.asc&limit=${PAGINA}${A !== undefined ? `&${a}=gt.${enc(A)}` : ''}`)
      if (!rows.length) return
      await onRows(rows)
      A = rows[rows.length - 1][a]; B = rows[rows.length - 1][b]
    }
  }
  const order = pk.length ? `&order=${pk.map(c => `${c}.asc`).join(',')}` : ''
  for (let from = 0; ; from += PAGINA) {
    const rows = await getJson(ref, key, `${base}${order}`, { Range: `${from}-${from + PAGINA - 1}` })
    if (!rows.length) return
    await onRows(rows)
  }
}

// ───────────────────────────── destino ─────────────────────────────
async function abrirPglite(dataDir, conSeed) {
  const { importarPaquete, SUPABASE_DIR } = await import(pathToFileURL(path.join(ROOT, 'supabase', 'pglite.mjs')).href)
  const mod = await importarPaquete('@electric-sql/pglite')
  if (!mod?.PGlite) { console.error('Falta @electric-sql/pglite en services/alas-api.'); process.exit(1) }
  const db = dataDir ? new mod.PGlite(dataDir) : new mod.PGlite()
  await db.waitReady
  await db.exec(`CREATE TABLE IF NOT EXISTS public._alas_pglite_aplicados (archivo text PRIMARY KEY, aplicado text NOT NULL);
    DO $$ DECLARE r text; BEGIN FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN EXECUTE format('CREATE ROLE %I NOLOGIN', r); END IF; END LOOP; END $$;`)
  const hechos = new Set((await db.query('SELECT archivo FROM public._alas_pglite_aplicados')).rows.map(r => r.archivo))
  for (const [kind, dir] of [['schema', 'schema'], ['migracion', 'migraciones'], ...(conSeed ? [['seed', 'seed']] : [])]) {
    const full = path.join(SUPABASE_DIR, dir)
    if (!existsSync(full)) continue
    for (const f of readdirSync(full).filter(n => n.endsWith('.sql')).sort()) {
      const k = `${kind}/${f}`
      if (hechos.has(k)) continue
      await db.exec(readFileSync(path.join(full, f), 'utf8'))
      await db.exec('RESET search_path')
      await db.query('INSERT INTO public._alas_pglite_aplicados (archivo, aplicado) VALUES ($1, $2)', [k, new Date().toISOString()])
    }
  }
  return {
    nombre: dataDir ? 'PGlite en disco' : 'PGlite en memoria (solo catálogo)',
    query: async (sql, params) => (await db.query(sql, params)).rows,
    close: () => db.close(),
  }
}

async function conectarPostgres() {
  if (!process.env.DATABASE_URL) {
    const envFile = path.join(ROOT, '.env')
    if (existsSync(envFile)) { try { process.loadEnvFile(envFile) } catch { /* abajo */ } }
  }
  const url = process.env.DATABASE_URL
  if (!url) { console.error('Falta DATABASE_URL (variable de entorno o services/alas-api/.env).'); process.exit(1) }
  let u
  try { u = new URL(url) } catch { console.error('DATABASE_URL inválida.'); process.exit(1) }
  const ident = `${u.hostname} ${decodeURIComponent(u.username)}`
  for (const ref of REFS_VIEJOS) if (ident.includes(ref)) { console.error('DATABASE_URL apunta a un proyecto VIEJO: se cancela.'); process.exit(1) }
  if (PLAN.destino_ref && !ident.includes(PLAN.destino_ref)) { console.error('DATABASE_URL no es del proyecto destino del plan (destino_ref): se cancela.'); process.exit(1) }
  const { importarPaquete } = await import(pathToFileURL(path.join(ROOT, 'supabase', 'pglite.mjs')).href)
  const pgMod = await importarPaquete('pg')
  const pg = pgMod?.default ?? pgMod
  if (!pg?.Client) { console.error('Falta el paquete pg.'); process.exit(1) }
  const sslmode = (u.searchParams.get('sslmode') || '').toLowerCase()
  for (const k of ['sslmode', 'ssl', 'sslcert', 'sslkey', 'sslrootcert', 'sslpassword', 'uselibpqcompat', 'pgbouncer']) u.searchParams.delete(k)
  const ca = process.env.DATABASE_CA_CERT
  const ssl = sslmode === 'disable' ? false : ca ? { ca: ca.replace(/\\n/g, '\n'), rejectUnauthorized: true } : { rejectUnauthorized: false }
  const client = new pg.Client({ connectionString: u.toString(), ssl, types: { getTypeParser: () => (v) => v }, connectionTimeoutMillis: 15000 })
  try { await client.connect() } catch (e) { console.error(`No se pudo conectar a Postgres: ${limpiarError(e)}`); process.exit(1) }
  // Supabase (pooler) usa extra_float_digits = 0: los double se leen con 15 cifras y el checksum
  // daría DISTINTO sin que cambie nada guardado. 3 = todas las cifras (lo mismo que se insertó).
  await client.query('SET extra_float_digits = 3')
  await client.query(`SET statement_timeout = '30min'`)
  return { nombre: 'Postgres (destino_ref)', query: async (sql, params) => (await client.query(sql, params)).rows, close: () => client.end() }
}

/** Catálogo del schema: tablas → columnas, PK, triggers; FKs internas al schema. */
async function leerCatalogo(db, schema) {
  const rows = await db.query(
    `SELECT c.relname AS tabla, a.attname AS col, format_type(a.atttypid, a.atttypmod) AS tipo, a.attnotnull AS nn,
            a.attidentity AS ident, (d.adbin IS NOT NULL) AS def,
            EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = c.oid AND NOT t.tgisinternal) AS trg
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
       LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
      WHERE n.nspname = $1 AND c.relkind = 'r' ORDER BY c.relname, a.attnum`, [schema])
  const si = (v) => v === true || v === 't'
  const tablas = new Map()
  for (const r of rows) {
    const t = tablas.get(r.tabla) ?? { cols: new Map(), triggers: false, pk: [], fks: [] }
    t.cols.set(r.col, { name: r.col, tipo: r.tipo, notNull: si(r.nn), ident: !!r.ident, def: si(r.def) })
    t.triggers = t.triggers || si(r.trg)
    tablas.set(r.tabla, t)
  }
  const pks = await db.query(
    `SELECT c.relname AS tabla, a.attname AS col, array_position(i.indkey::int2[], a.attnum) AS pos
       FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid JOIN pg_namespace n ON n.oid = c.relnamespace
       JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = ANY(i.indkey)
      WHERE i.indisprimary AND n.nspname = $1 ORDER BY 1, 3`, [schema])
  for (const r of pks) tablas.get(r.tabla)?.pk.push(r.col)
  const fks = await db.query(
    `SELECT c.relname AS tabla, rc.relname AS ref FROM pg_constraint k
       JOIN pg_class c ON c.oid = k.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
       JOIN pg_class rc ON rc.oid = k.confrelid JOIN pg_namespace rn ON rn.oid = rc.relnamespace
      WHERE k.contype = 'f' AND n.nspname = $1 AND rn.nspname = $1`, [schema])
  for (const r of fks) tablas.get(r.tabla)?.fks.push(r.ref)
  return tablas
}

function ordenarPorFK(nombres, catalogo) {
  const set = new Set(nombres)
  const orden = []; const hechos = new Set()
  let avance = true
  while (avance) {
    avance = false
    for (const n of nombres) {
      if (hechos.has(n)) continue
      const deps = (catalogo.get(n)?.fks ?? []).filter(r => r !== n && set.has(r))
      if (deps.every(d => hechos.has(d))) { orden.push(n); hechos.add(n); avance = true }
    }
  }
  return [...orden, ...nombres.filter(n => !hechos.has(n))]
}

// ───────────────────────────── lectura de un módulo ─────────────────────────────
function tablasDelPlan(mod) {
  const out = []
  for (const f of mod.fuentes) for (const t of f.tablas) {
    const e = typeof t === 'string' ? { origen: t } : t
    out.push({ ref: f.ref, origen: e.origen, destino: e.destino ?? e.origen, omitir: e.omitir ?? [], renombrar: e.renombrar ?? {} })
  }
  return out
}

async function leerModulo(nombre, mod, catalogo, keys, tmp, archivo) {
  const prob = new Problemas()
  const tablas = []
  let error = false
  for (const p of tablasDelPlan(mod)) {
    const dt = catalogo.get(p.destino)
    const t = { ...p, origenHead: null, exacto: false, leidas: 0, checksum: 0n, cols: [], maxIdent: null, spool: path.join(tmp, `${nombre}-${p.destino}.ndjson`), ms: 0, error: null }
    tablas.push(t)
    if (!dt) { t.error = `${p.destino} no existe en el schema ${mod.schema}`; error = true; console.error(`  ERROR ${p.origen}: ${t.error}`); continue }
    const deArchivo = !!archivo && Object.prototype.hasOwnProperty.call(archivo, p.origen)
    t.fuente = deArchivo ? 'archivo' : 'rest'
    const key = keys[p.ref]
    if (!deArchivo && !key) { t.error = `falta la clave anon de ${p.ref}`; error = true; console.error(`  ERROR ${p.origen}: ${t.error}`); continue }
    const t0 = Date.now()
    if (deArchivo) { t.origenHead = archivo[p.origen].length; t.exacto = true }
    else {
      const c = await contarOrigen(p.ref, key, p.origen)
      t.origenHead = c.n; t.exacto = c.exacto
      if (c.error && c.n === null) { t.error = `conteo: ${c.error}`; error = true; console.error(`  ERROR ${p.origen}: no se puede leer con anon (${c.error})`); continue }
    }
    const fd = openSync(t.spool, 'w')
    let buf = ''
    let srcCols = null
    try {
      const leer = deArchivo
        ? async (cb) => { const filas = archivo[p.origen]; for (let i = 0; i < filas.length; i += PAGINA) await cb(filas.slice(i, i + PAGINA)) }
        : (cb) => leerTodo(p.ref, key, p.origen, dt.pk.map(c2 => Object.entries(p.renombrar).find(([, d]) => d === c2)?.[0] ?? c2), cb)
      await leer(async (rows) => {
        if (!srcCols) {
          srcCols = Object.keys(rows[0])
          for (const sc of srcCols) {
            const dn = p.renombrar[sc] ?? sc
            if (p.omitir.includes(sc) || !dt.cols.has(dn)) { prob.add(p.destino, sc, 'columna_sin_destino'); continue }
            t.cols.push({ ...dt.cols.get(dn), src: sc })
          }
          for (const [dn, d] of dt.cols) {
            if (t.cols.some(x => x.name === dn)) continue
            prob.add(p.destino, dn, d.notNull && !d.def && !d.ident ? 'falta_en_origen_not_null' : 'falta_en_origen')
          }
        }
        const identCol = t.cols.find(x => x.ident)
        for (const row of rows) {
          const vals = t.cols.map(col => convertir(row[col.src], col, p.destino, prob))
          t.checksum = (t.checksum + hashFila(vals.map((v, i) => canon(t.cols[i].tipo, v)).join('\u0000'))) & MOD64
          if (identCol) { const v = vals[t.cols.indexOf(identCol)]; if (v !== null && RE_INT.test(String(v))) { const b = BigInt(v); if (t.maxIdent === null || b > t.maxIdent) t.maxIdent = b } }
          buf += JSON.stringify(vals) + '\n'
          t.leidas++
        }
        if (buf.length > 1 << 20) { writeSync(fd, buf); buf = '' }
      })
      if (buf) writeSync(fd, buf)
    } catch (e) {
      t.error = `lectura: ${e.message}`; error = true
      console.error(`  ERROR leyendo ${p.origen} (${p.ref}): ${e.message}`)
    } finally { closeSync(fd) }
    t.ms = Date.now() - t0
    if (!t.error) {
      const marca = t.origenHead === t.leidas ? '' : t.exacto ? '  ¡DIFERENCIA con el conteo del origen (¿cambió durante la lectura?)!' : '  (conteo del origen estimado)'
      console.log(`  leída ${deArchivo ? 'archivo' : p.ref}.${p.origen} → ${mod.schema}.${p.destino}: ${t.leidas} filas (origen ${t.exacto ? '' : '~'}${t.origenHead}) en ${seg(t.ms)}${marca}`)
    }
  }
  return { tablas, prob, error }
}

async function* lotes(t, schema) {
  if (!t.cols.length || !t.leidas) return
  const head = `INSERT INTO ${qi(schema)}.${qi(t.destino)} (${t.cols.map(c => qi(c.name)).join(', ')})` +
    (t.cols.some(c => c.ident) ? ' OVERRIDING SYSTEM VALUE' : '') + ' VALUES '
  const maxFilas = Math.max(1, Math.min(LOTE_MAX_FILAS, Math.floor(MAX_PARAMS / t.cols.length)))
  let tuplas = [], params = [], bytes = 0
  const rl = createInterface({ input: createReadStream(t.spool, 'utf8'), crlfDelay: Infinity })
  for await (const line of rl) {
    if (!line) continue
    const vals = JSON.parse(line)
    if (tuplas.length && (tuplas.length >= maxFilas || bytes + line.length > LOTE_MAX_BYTES)) {
      yield { sql: head + tuplas.join(', '), params }
      tuplas = []; params = []; bytes = 0
    }
    tuplas.push('(' + vals.map((_, i) => `$${params.length + i + 1}`).join(', ') + ')')
    params.push(...vals)
    bytes += line.length
  }
  if (tuplas.length) yield { sql: head + tuplas.join(', '), params }
}

// ───────────────────────────── carga de un módulo (una transacción) ─────────────────────────────
async function cargarModulo(db, nombre, mod, catalogo, lect) {
  const s = qi(mod.schema)
  const calculadas = Object.keys(mod.calculadas ?? {})
  const contar = async (t) => Number((await db.query(`SELECT COUNT(*) AS n FROM ${s}.${qi(t)}`))[0].n)
  // tablas con 0 filas en el origen y datos en el destino: se conservan (posible RLS)
  const conservar = new Set()
  for (const t of lect.tablas) {
    if (t.leidas === 0 && !vaciarSiVacio) {
      const n = await contar(t.destino)
      if (n > 0) { conservar.add(t.destino); console.log(`  se CONSERVA ${t.destino}: origen 0 filas legibles, destino ${n} (usar --vaciar-si-origen-vacio para vaciarla)`) }
    }
  }
  const recargar = [...new Set([...lect.tablas.map(t => t.destino), ...calculadas])].filter(t => !conservar.has(t))
  // una tabla que no se recarga y tiene FK a una que sí: el DELETE la vaciaría (CASCADE) o fallaría
  const choque = []
  for (const [tn, dt] of catalogo) {
    if (recargar.includes(tn)) continue
    const padres = dt.fks.filter(r => recargar.includes(r))
    if (padres.length && await contar(tn) > 0) choque.push(`${tn} → ${padres.join(', ')}`)
  }
  if (choque.length) {
    console.error(`  ERROR: tablas que no se recargan pero dependen (FK) de tablas que sí: ${choque.join('; ')}. No se carga ${nombre}.`)
    return { errores: 1 }
  }
  const orden = ordenarPorFK(recargar, catalogo)
  const porDestino = new Map(lect.tablas.map(t => [t.destino, t]))
  const t0 = Date.now()
  try {
    await db.query('BEGIN')
    for (const tn of [...orden].reverse()) await db.query(`DELETE FROM ${s}.${qi(tn)}`)
    for (const tn of orden) {
      const t = porDestino.get(tn)
      if (!t) continue
      const tabla = `${s}.${qi(tn)}`
      const dt = catalogo.get(tn)
      if (dt.triggers) await db.query(`ALTER TABLE ${tabla} DISABLE TRIGGER USER`)
      for await (const lote of lotes(t, mod.schema)) await db.query(lote.sql, lote.params)
      if (dt.triggers) await db.query(`ALTER TABLE ${tabla} ENABLE TRIGGER USER`)
      const ident = t.cols.find(c => c.ident)
      if (ident) {
        const sq = `pg_get_serial_sequence('${mod.schema}.${tn}', '${ident.name}')`
        await db.query(t.maxIdent > 0n ? `SELECT setval(${sq}, ${t.maxIdent}, true)` : `SELECT setval(${sq}, 1, false)`)
      }
    }
    for (const [tn, sql] of Object.entries(mod.calculadas ?? {})) { await db.query(sql); console.log(`  calculada ${tn}: ${await contar(tn)} filas`) }
    await db.query('COMMIT')
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {})
    console.error(`  ERROR cargando ${nombre}: ${limpiarError(e)} — ROLLBACK, el destino queda como estaba`)
    return { errores: 1 }
  }
  console.log(`  cargado ${nombre} en una transacción (${seg(Date.now() - t0)})`)
  return { errores: 0, conservar }
}

async function verificarModulo(db, mod, lect, conservar) {
  let dif = 0
  for (const t of lect.tablas) {
    if (conservar?.has(t.destino)) continue
    const sel = `${qi(mod.schema)}.${qi(t.destino)}`
    let n = 0, suma = 0n
    if (verificar && t.cols.length) {
      await db.query('BEGIN')
      try {
        await db.query(`DECLARE verif NO SCROLL CURSOR FOR SELECT ${t.cols.map(c => qi(c.name)).join(', ')} FROM ${sel}`)
        for (;;) {
          const rows = await db.query('FETCH 5000 FROM verif')
          if (!rows.length) break
          for (const r of rows) { n++; suma = (suma + hashFila(t.cols.map(c => canon(c.tipo, r[c.name])).join('\u0000'))) & MOD64 }
        }
        await db.query('CLOSE verif')
      } finally { await db.query('COMMIT').catch(() => {}) }
    } else n = Number((await db.query(`SELECT COUNT(*) AS n FROM ${sel}`))[0].n)
    const okN = n === t.leidas && (!t.exacto || t.origenHead === t.leidas)
    const okS = !verificar || suma === t.checksum
    if (!okN || !okS) dif++
    t.destinoN = n
    console.log(`    ${okN && okS ? 'OK ' : 'DIF'} ${t.destino.padEnd(24)} origen=${t.exacto ? '' : '~'}${t.origenHead} leídas=${t.leidas} destino=${n}${verificar ? (okS ? ' checksum=igual' : ' checksum=DISTINTO') : ''}`)
  }
  return dif
}

// ───────────────────────────── principal ─────────────────────────────
const archivo = archivoArg ? leerArchivoExport(archivoArg) : null
if (archivo) console.log(`Archivo de export: ${Object.keys(archivo).length} tabla(s) (${Object.entries(archivo).map(([t, f]) => `${t}=${f.length}`).join(', ')})`)
// Claves anon solo si alguna tabla se lee por REST.
const necesitaClaves = modulos.some(m => tablasDelPlan(PLAN.modulos[m]).some(p => !(archivo && Object.prototype.hasOwnProperty.call(archivo, p.origen))))
const keys = necesitaClaves ? cargarClaves() : {}
const destino = soloLeer ? await abrirPglite(null, false) : pgliteDir ? await abrirPglite(path.resolve(pgliteDir), true) : await conectarPostgres()
console.log(`Destino: ${soloLeer ? 'ninguno (--solo-leer; catálogo en PGlite en memoria)' : destino.nombre}`)

const tmp = mkdtempSync(path.join(tmpdir(), 'supabase-viejo-'))
const borrarTmp = () => rmSync(tmp, { recursive: true, force: true }) // datos reales: siempre se borra
process.on('exit', borrarTmp)
process.on('SIGINT', () => process.exit(130))
let fallos = 0
const resumen = []
const inicio = Date.now()
try {
  for (const nombre of modulos) {
    const mod = PLAN.modulos[nombre]
    const tm = Date.now()
    console.log(`\n== ${nombre} → schema ${mod.schema} (${mod.fuentes.map(f => f.ref).join(', ')})`)
    const catalogo = await leerCatalogo(destino, mod.schema)
    if (!catalogo.size) { console.error(`  El schema ${mod.schema} no existe: aplicar supabase/schema primero.`); fallos++; continue }
    const lect = await leerModulo(nombre, mod, catalogo, keys, tmp, archivo)
    if (!lect.prob.vacio) { console.log('  columnas y conversiones (tabla.columna: tipo=cantidad):'); lect.prob.imprimir('    ') }
    const tLeer = Date.now() - tm
    let dif = 0
    if (lect.error) { console.error(`  ${nombre}: hubo errores de lectura → no se carga (destino sin cambios).`); fallos++ }
    else if (!soloLeer) {
      const r = await cargarModulo(destino, nombre, mod, catalogo, lect)
      fallos += r.errores
      if (!r.errores) { console.log('  verificación:'); dif = await verificarModulo(destino, mod, lect, r.conservar); fallos += dif }
    } else {
      for (const t of lect.tablas) if (t.exacto && t.origenHead !== t.leidas) { fallos++; dif++ }
    }
    for (const t of lect.tablas) rmSync(t.spool, { force: true })
    resumen.push({ nombre, tablas: lect.tablas.length, filas: lect.tablas.reduce((a, t) => a + t.leidas, 0), dif, error: lect.error, tLeer, total: Date.now() - tm, prob: lect.prob })
  }
} finally {
  borrarTmp()
  await destino.close()
}

console.log('\nResumen:')
for (const r of resumen) console.log(`  ${r.nombre}: ${r.tablas} tablas, ${r.filas} filas leídas · lectura ${seg(r.tLeer)} · total ${seg(r.total)}${r.error ? ' · NO CARGADO' : r.dif ? ` · ${r.dif} tabla(s) con diferencias` : soloLeer ? '' : ' · OK'}`)
console.log(`  duración total: ${seg(Date.now() - inicio)}`)
const tipos = new Set(resumen.flatMap(r => [...r.prob.m.values()].flatMap(e => Object.keys(e))))
if (tipos.size) { console.log('Referencias:'); for (const t of tipos) console.log(`  ${t}: ${DESCRIPCION[t] ?? t}`) }
if (fallos) { console.error(`\n${fallos} problema(s): revisar arriba.`); process.exit(1) }
