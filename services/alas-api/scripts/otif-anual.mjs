// Respaldo anual y cierre de año del Reporte OTIF (schema otif).
//
//   node scripts/otif-anual.mjs tamano
//   node scripts/otif-anual.mjs respaldar --anio 2026 [--hasta-mes 2026-11] --carpeta <dir>
//   node scripts/otif-anual.mjs verificar --carpeta <dir>
//   node scripts/otif-anual.mjs cerrar    --carpeta <dir> [--hasta-mes 2026-11] [--sin-vacuum] --confirmar
//   node scripts/otif-anual.mjs restaurar --carpeta <dir> [--meses 2026-03,2026-04] --confirmar
//   Opción de prueba en todos: --pglite <dir> (PGlite en disco en vez de la base real).
//
// Base: DATABASE_URL (variable de entorno, ENV_FILE o services/alas-api/.env). Nunca se imprime.
//   Se cancela si no es del proyecto destino_ref de scripts/plan-copia-final.json o si es de un
//   proyecto viejo. Este script NUNCA imprime filas, valores, claves ni URLs: solo conteos y tamaños.
//
// Meses: por fecha_carga en hora de Paraguay (UTC-3), igual que la pantalla (rangoMes en app.js).
//   Un pedido es del mes M si M-01T00:00-03:00 <= fecha_carga < (M+1)-01T00:00-03:00.
//
// respaldar (SOLO LECTURA: una transacción REPEATABLE READ READ ONLY, una foto consistente):
//   pedidos del período + sus entregas + sus líneas; importaciones, regiones, materiales y config
//   completos (son chicos). Un archivo .ndjson.gz por tabla (una fila JSON por línea, los valores
//   tal como los da Postgres) + manifest.json (filas, sha256, conteos por mes) + LEEME.txt.
//   Se escribe en <dir>.parcial y se renombra al terminar: una carpeta sin ".parcial" está completa.
//   La carpeta no puede estar dentro de un repositorio git (datos de negocio fuera del repo).
//
// verificar: sha256 y filas de cada archivo contra el manifest; conteos por mes del archivo contra el
//   manifest; y, si la base sigue teniendo esos meses, conteos de la base contra el manifest.
//
// cerrar (BORRA de la base; exige --confirmar): antes de borrar nada verifica el respaldo completo
//   (archivos + conteos) y que cada mes a borrar tenga en la base EXACTAMENTE los conteos y la última
//   actualización del respaldo (si alguien subió un Excel después, se cancela: respaldar de nuevo).
//   Después, mes por mes y cada mes en su transacción: líneas, entregas y pedidos del mes; si lo
//   borrado no coincide con el respaldo → ROLLBACK de ese mes y se detiene. Luego las importaciones
//   que quedaron sin filas y están en el respaldo. Catálogos (regiones, materiales, config) se quedan.
//   Al final VACUUM (FULL, ANALYZE) de cada tabla, de la más chica a la más grande (en Supabase el
//   espacio no vuelve con DELETE solo) e informa el tamaño de la base antes y después.
//   --hasta-mes: borra solo hasta ese mes (por defecto, todo el período del respaldo).
//
// restaurar (ESCRIBE; exige --confirmar): vuelve a cargar el respaldo (o los --meses pedidos) con
//   ON CONFLICT DO NOTHING: no pisa nada de lo que ya está en la base.

import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createGunzip, createGzip } from 'node:zlib'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const S = 'otif'
const FORMATO = 'alas-otif-respaldo/1'
const PAGINA = 2000
const MAX_PARAMS = 60000
const CATALOGOS = ['otif_importaciones', 'otif_regiones', 'otif_materiales', 'otif_config']
const DATOS = ['otif_pedidos', 'otif_entregas', 'otif_lineas']
const TABLAS = [...CATALOGOS, ...DATOS]
const PK = {
  otif_importaciones: ['id'], otif_regiones: ['region_cod'], otif_materiales: ['material'], otif_config: ['id'],
  otif_pedidos: ['doc_vtas'], otif_entregas: ['entrega'], otif_lineas: ['doc_vtas', 'pos'],
}

// ───────────────────────────── argumentos ─────────────────────────────
const args = process.argv.slice(2)
const cmd = args[0]
const flag = (n) => args.includes(n)
const valor = (n) => { const i = args.indexOf(n); return i > 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : null }
function uso(msg) {
  if (msg) console.error(msg)
  console.error(`Uso:
  node scripts/otif-anual.mjs tamano
  node scripts/otif-anual.mjs respaldar --anio AAAA [--hasta-mes AAAA-MM] --carpeta <dir>
  node scripts/otif-anual.mjs verificar --carpeta <dir>
  node scripts/otif-anual.mjs cerrar    --carpeta <dir> [--hasta-mes AAAA-MM] [--sin-vacuum] --confirmar
  node scripts/otif-anual.mjs restaurar --carpeta <dir> [--meses AAAA-MM,...] --confirmar
  (prueba: --pglite <dir> en cualquiera)`)
  process.exit(1)
}
if (!['tamano', 'respaldar', 'verificar', 'cerrar', 'restaurar'].includes(cmd)) uso()
const pgliteDir = valor('--pglite')
if (flag('--pglite') && !pgliteDir) uso('--pglite necesita una carpeta.')

// ───────────────────────────── meses (hora de Paraguay) ─────────────────────────────
const RE_MES = /^\d{4}-(0[1-9]|1[0-2])$/
const sigMes = (m) => { let [y, n] = m.split('-').map(Number); n++; if (n > 12) { n = 1; y++ } return `${y}-${String(n).padStart(2, '0')}` }
const inicioMes = (m) => `${m}-01T00:00:00-03:00`
const msInicio = (m) => Date.parse(inicioMes(m))
function mesesEntre(desde, hasta) { const out = []; for (let m = desde; m <= hasta; m = sigMes(m)) out.push(m); return out }
function mesDe(iso) {
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return null
  return new Date(t - 3 * 3600e3).toISOString().slice(0, 7)
}

// ───────────────────────────── utilidades ─────────────────────────────
const qi = (id) => '"' + String(id).replace(/"/g, '""') + '"'
const T = (t) => `${S}.${qi(t)}`
const nf = (n) => Number(n).toLocaleString('es-PY')
const mb = (b) => (Number(b) / 1048576).toFixed(1) + ' MB'
// Mensaje de error sin valores (pg pone las claves en detail; algunos mensajes las repiten).
const limpiarError = (e) => String(e?.message || e).replace(/postgres(ql)?:\/\/\S+/gi, '<url>').replace(/\(([^)]*)\)=\([^)]*\)/g, '($1)=(…)').slice(0, 300)
const json = (row) => JSON.stringify(row, (_, v) => typeof v === 'bigint' ? v.toString() : v)

// Repositorio git que contiene la carpeta (null si ninguno). Un .git en la carpeta de usuario
// (C:\Users\<usuario>) no cuenta: abarcaría todo el disco del usuario y no es un proyecto.
function dentroDeRepo(dir) {
  const home = path.resolve(homedir()).toLowerCase()
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    if (existsSync(path.join(d, '.git')) && d.toLowerCase() !== home) return d
    if (path.dirname(d) === d) return null
  }
}

async function sha256(file) {
  const h = createHash('sha256')
  for await (const chunk of createReadStream(file)) h.update(chunk)
  return h.digest('hex')
}

/** Escribe líneas a un .ndjson.gz respetando la contrapresión. */
function escritor(file) {
  const gz = createGzip({ level: 6 })
  const out = createWriteStream(file)
  gz.pipe(out)
  let filas = 0
  return {
    async fila(row) {
      filas++
      if (!gz.write(json(row) + '\n')) await new Promise(r => gz.once('drain', r))
    },
    get filas() { return filas },
    cerrar: () => new Promise((res, rej) => { out.once('finish', res); out.once('error', rej); gz.end() }),
  }
}

async function* leerNdjson(file) {
  const rl = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity })
  for await (const line of rl) if (line) yield JSON.parse(line)
}

// ───────────────────────────── conexión ─────────────────────────────
async function abrir() {
  const { importarPaquete, archivoEsquema } = await import(pathToFileURL(path.join(ROOT, 'supabase', 'pglite.mjs')).href)
  if (pgliteDir) {
    const mod = await importarPaquete('@electric-sql/pglite')
    if (!mod?.PGlite) { console.error('Falta @electric-sql/pglite.'); process.exit(1) }
    const db = new mod.PGlite(path.resolve(pgliteDir))
    await db.waitReady
    const hay = (await db.query(`SELECT 1 FROM pg_namespace WHERE nspname = '${S}'`)).rows.length
    if (!hay) {
      await db.exec(`DO $$ DECLARE r text; BEGIN FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN EXECUTE format('CREATE ROLE %I NOLOGIN', r); END IF; END LOOP; END $$;`)
      await db.exec(readFileSync(archivoEsquema('otif'), 'utf8'))
    }
    return { nombre: 'PGlite (prueba)', real: false, query: async (sql, p) => (await db.query(sql, p)).rows, close: () => db.close() }
  }
  const envFile = process.env.ENV_FILE ? path.resolve(process.env.ENV_FILE) : path.join(ROOT, '.env')
  if (!process.env.DATABASE_URL && existsSync(envFile)) { try { process.loadEnvFile(envFile) } catch { /* abajo */ } }
  const url = process.env.DATABASE_URL
  if (!url) { console.error('Falta DATABASE_URL (variable de entorno, ENV_FILE o services/alas-api/.env).'); process.exit(1) }
  let u
  try { u = new URL(url) } catch { console.error('DATABASE_URL inválida.'); process.exit(1) }
  const plan = JSON.parse(readFileSync(path.join(ROOT, 'scripts', 'plan-copia-final.json'), 'utf8'))
  const viejos = new Set(Object.values(plan.modulos || {}).flatMap(m => (m.fuentes || []).map(f => f.ref)))
  const ident = `${u.hostname} ${decodeURIComponent(u.username)}`
  for (const ref of viejos) if (ident.includes(ref)) { console.error('DATABASE_URL apunta a un proyecto VIEJO: se cancela.'); process.exit(1) }
  if (!plan.destino_ref || !ident.includes(plan.destino_ref)) { console.error('DATABASE_URL no es del proyecto nuevo (destino_ref): se cancela.'); process.exit(1) }
  const pgMod = await importarPaquete('pg')
  const pg = pgMod?.default ?? pgMod
  if (!pg?.Client) { console.error('Falta el paquete pg.'); process.exit(1) }
  const sslmode = (u.searchParams.get('sslmode') || '').toLowerCase()
  for (const k of ['sslmode', 'ssl', 'sslcert', 'sslkey', 'sslrootcert', 'sslpassword', 'uselibpqcompat', 'pgbouncer']) u.searchParams.delete(k)
  if (u.port === '6543') { console.error('DATABASE_URL usa el pooler en modo transacción (6543): este script necesita modo sesión (5432).'); process.exit(1) }
  const ca = process.env.DATABASE_CA_CERT
  const ssl = sslmode === 'disable' ? false : ca ? { ca: ca.replace(/\\n/g, '\n'), rejectUnauthorized: true } : { rejectUnauthorized: false }
  // Valores como los da Postgres (texto): se guardan y se vuelven a insertar sin conversiones.
  const client = new pg.Client({ connectionString: u.toString(), ssl, types: { getTypeParser: () => (v) => v }, connectionTimeoutMillis: 15000 })
  try { await client.connect() } catch (e) { console.error(`No se pudo conectar a Postgres: ${limpiarError(e)}`); process.exit(1) }
  await client.query('SET extra_float_digits = 3')          // double con todas sus cifras
  await client.query(`SET statement_timeout = '30min'`)
  await client.query(`SET application_name = 'alas-otif-anual'`)
  return { nombre: 'Supabase (proyecto nuevo)', real: true, query: async (sql, p) => (await client.query(sql, p)).rows, close: () => client.end() }
}

async function tamanos(db) {
  const [{ total }] = await db.query('SELECT pg_database_size(current_database())::text AS total')
  const tablas = await db.query(
    `SELECT c.relname AS tabla, pg_total_relation_size(c.oid)::text AS bytes FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relkind = 'r' ORDER BY pg_total_relation_size(c.oid) DESC`, [S])
  return { total: Number(total), tablas: Object.fromEntries(tablas.map(r => [r.tabla, Number(r.bytes)])) }
}

/** Conteos de la base para un mes: pedidos, entregas, líneas y última actualización. */
async function conteosMes(db, m) {
  const r = await db.query(
    `WITH p AS (SELECT doc_vtas, actualizado_en FROM ${T('otif_pedidos')}
                 WHERE fecha_carga::timestamptz >= $1::timestamptz AND fecha_carga::timestamptz < $2::timestamptz)
     SELECT (SELECT count(*) FROM p)::text AS pedidos,
            (SELECT count(*) FROM ${T('otif_entregas')} e JOIN p USING (doc_vtas))::text AS entregas,
            (SELECT count(*) FROM ${T('otif_lineas')} l JOIN p USING (doc_vtas))::text AS lineas,
            (SELECT max(actualizado_en COLLATE "C") FROM p) AS max_act_pedidos,
            (SELECT max(e.actualizado_en COLLATE "C") FROM ${T('otif_entregas')} e JOIN p USING (doc_vtas)) AS max_act_entregas`,
    [inicioMes(m), inicioMes(sigMes(m))])
  const x = r[0]
  return { pedidos: Number(x.pedidos), entregas: Number(x.entregas), lineas: Number(x.lineas), max_act_pedidos: x.max_act_pedidos ?? null, max_act_entregas: x.max_act_entregas ?? null }
}
const mismosConteos = (a, b) => ['pedidos', 'entregas', 'lineas', 'max_act_pedidos', 'max_act_entregas'].every(k => String(a[k] ?? '') === String(b[k] ?? ''))

// ───────────────────────────── respaldar ─────────────────────────────
async function respaldar() {
  const anio = valor('--anio'), carpeta = valor('--carpeta')
  if (!/^\d{4}$/.test(anio || '') || !carpeta) uso('respaldar necesita --anio AAAA y --carpeta <dir>.')
  const hastaMes = valor('--hasta-mes') || `${anio}-12`
  if (!RE_MES.test(hastaMes) || !hastaMes.startsWith(anio)) uso('--hasta-mes debe ser AAAA-MM del mismo año.')
  const dir = path.resolve(carpeta), tmp = dir + '.parcial'
  const repo = dentroDeRepo(path.dirname(dir))
  if (repo) { console.error('La carpeta está dentro de un repositorio git: los respaldos tienen datos de negocio y no pueden ir al repo. Elegí otra (por ejemplo el Escritorio).'); process.exit(1) }
  if (existsSync(dir)) { console.error('La carpeta ya existe: elegí una nueva (no se pisa un respaldo).'); process.exit(1) }
  rmSync(tmp, { recursive: true, force: true })
  mkdirSync(tmp, { recursive: true })

  const meses = mesesEntre(`${anio}-01`, hastaMes)
  const desde = inicioMes(meses[0]), hasta = inicioMes(sigMes(hastaMes))
  const db = await abrir()
  console.log(`Base: ${db.nombre} · período ${meses[0]} a ${hastaMes} (hora de Paraguay)`)
  const antes = await tamanos(db)
  const porMes = Object.fromEntries(meses.map(m => [m, { pedidos: 0, entregas: 0, lineas: 0, max_act_pedidos: null, max_act_entregas: null }]))
  const archivos = {}
  const w = {}
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    for (const t of TABLAS) w[t] = escritor(path.join(tmp, `${t}.ndjson.gz`))

    // Catálogos completos (keyset por PK).
    for (const t of CATALOGOS) {
      const pk = PK[t]
      let ultimo = null
      for (;;) {
        const rows = await db.query(
          `SELECT * FROM ${T(t)} ${ultimo === null ? '' : `WHERE ${qi(pk[0])} > $1`} ORDER BY ${qi(pk[0])} LIMIT ${PAGINA}`,
          ultimo === null ? [] : [ultimo])
        for (const r of rows) await w[t].fila(r)
        if (rows.length < PAGINA) break
        ultimo = rows[rows.length - 1][pk[0]]
      }
      process.stdout.write(`  ${t}: ${nf(w[t].filas)} filas\n`)
    }

    // Pedidos del período por páginas; de cada página, sus entregas y líneas.
    let ultimo = null
    for (;;) {
      const params = [desde, hasta]
      if (ultimo !== null) params.push(ultimo)
      const ped = await db.query(
        `SELECT * FROM ${T('otif_pedidos')}
          WHERE fecha_carga::timestamptz >= $1::timestamptz AND fecha_carga::timestamptz < $2::timestamptz
          ${ultimo === null ? '' : 'AND doc_vtas > $3'} ORDER BY doc_vtas LIMIT ${PAGINA}`, params)
      if (!ped.length) break
      const mesDoc = new Map()
      for (const p of ped) {
        const m = mesDe(p.fecha_carga)
        if (!porMes[m]) throw new Error('Un pedido del período cae fuera de los meses calculados (fecha_carga con formato inesperado).')
        mesDoc.set(p.doc_vtas, m)
        const c = porMes[m]
        c.pedidos++
        if (p.actualizado_en != null && (c.max_act_pedidos === null || p.actualizado_en > c.max_act_pedidos)) c.max_act_pedidos = p.actualizado_en
        await w.otif_pedidos.fila(p)
      }
      const docs = ped.map(p => p.doc_vtas)
      const ent = await db.query(`SELECT * FROM ${T('otif_entregas')} WHERE doc_vtas = ANY($1::text[]) ORDER BY entrega`, [docs])
      for (const e of ent) {
        const c = porMes[mesDoc.get(e.doc_vtas)]
        c.entregas++
        if (e.actualizado_en != null && (c.max_act_entregas === null || e.actualizado_en > c.max_act_entregas)) c.max_act_entregas = e.actualizado_en
        await w.otif_entregas.fila(e)
      }
      const lin = await db.query(`SELECT * FROM ${T('otif_lineas')} WHERE doc_vtas = ANY($1::text[]) ORDER BY doc_vtas, pos`, [docs])
      for (const l of lin) { porMes[mesDoc.get(l.doc_vtas)].lineas++; await w.otif_lineas.fila(l) }
      process.stdout.write(`\r  pedidos: ${nf(w.otif_pedidos.filas)} · entregas: ${nf(w.otif_entregas.filas)} · líneas: ${nf(w.otif_lineas.filas)}   `)
      if (ped.length < PAGINA) break
      ultimo = ped[ped.length - 1].doc_vtas
    }
    process.stdout.write('\n')

    // Control dentro de la misma foto: los conteos por mes de la base = lo escrito.
    for (const m of meses) {
      const c = await conteosMes(db, m)
      if (!mismosConteos(c, porMes[m])) throw new Error(`Conteos de ${m} distintos entre la base y lo escrito: respaldo cancelado.`)
    }
    await db.query('COMMIT')
  } catch (e) {
    try { await db.query('ROLLBACK') } catch { /* nada */ }
    for (const t of Object.keys(w)) { try { await w[t].cerrar() } catch { /* nada */ } }
    await db.close()
    rmSync(tmp, { recursive: true, force: true })
    console.error(`Error: ${limpiarError(e)} · No se guardó nada.`)
    process.exit(1)
  }
  await db.close()

  for (const t of TABLAS) {
    await w[t].cerrar()
    const f = path.join(tmp, `${t}.ndjson.gz`)
    archivos[t] = { archivo: `${t}.ndjson.gz`, filas: w[t].filas, bytes: statSync(f).size, sha256: await sha256(f) }
  }
  const manifest = {
    formato: FORMATO, anio: Number(anio), desde_mes: meses[0], hasta_mes: hastaMes, desde, hasta,
    creado_en: new Date().toISOString(), origen: db.nombre,
    base_mb_al_respaldar: Number((antes.total / 1048576).toFixed(1)),
    tablas: archivos, meses: porMes,
  }
  writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify(manifest, null, 2))
  writeFileSync(path.join(tmp, 'LEEME.txt'), leeme(manifest), 'utf8')
  renameSync(tmp, dir)

  console.log(`\nRespaldo completo en: ${dir}`)
  console.log(`  ${nf(archivos.otif_pedidos.filas)} pedidos · ${nf(archivos.otif_entregas.filas)} entregas · ${nf(archivos.otif_lineas.filas)} líneas`)
  console.log(`  ${mb(Object.values(archivos).reduce((a, x) => a + x.bytes, 0))} en disco · base al respaldar: ${mb(antes.total)}`)
  console.log('  Siguiente: node scripts/otif-anual.mjs verificar --carpeta "<esa carpeta>"')
}

function leeme(m) {
  const filas = Object.entries(m.meses).map(([k, c]) => `  ${k}   ${String(c.pedidos).padStart(7)} pedidos  ${String(c.entregas).padStart(7)} entregas  ${String(c.lineas).padStart(8)} líneas`).join('\r\n')
  return [
    'RESPALDO OTIF (Reporte de pedidos en tiempo y forma) · ALAS',
    '',
    `Período: ${m.desde_mes} a ${m.hasta_mes} (por fecha de carga del pedido, hora de Paraguay)`,
    `Hecho el: ${m.creado_en} (UTC)`,
    '',
    'Pedidos por mes:',
    filas,
    '',
    'Qué hay en esta carpeta:',
    '  otif_pedidos / otif_entregas / otif_lineas .ndjson.gz : los datos del período.',
    '  otif_importaciones / otif_regiones / otif_materiales / otif_config : catálogos completos.',
    '  manifest.json : cantidad de filas y huella (sha256) de cada archivo, para comprobar que no se dañó.',
    '',
    'Son archivos comprimidos con una fila por línea (JSON). No se abren con Excel: se vuelven a cargar',
    'con "node scripts/otif-anual.mjs restaurar" (services/alas-api del monorepo).',
    '',
    'Contiene datos de clientes y vendedores: guardar en una carpeta de la empresa, no compartir por chat',
    'ni subir a repositorios. No cambiar ni renombrar los archivos (la verificación falla).',
    '',
  ].join('\r\n')
}

// ───────────────────────────── verificar (archivos) ─────────────────────────────
async function leerRespaldo(carpeta, { detalle = true } = {}) {
  const dir = path.resolve(carpeta)
  const mf = path.join(dir, 'manifest.json')
  if (!existsSync(mf)) { console.error('No hay manifest.json en esa carpeta (¿respaldo incompleto o carpeta equivocada?).'); process.exit(1) }
  const m = JSON.parse(readFileSync(mf, 'utf8'))
  if (m.formato !== FORMATO) { console.error('Formato de respaldo desconocido.'); process.exit(1) }
  const problemas = []
  for (const t of TABLAS) {
    const a = m.tablas[t]
    const f = path.join(dir, a?.archivo || '')
    if (!a || !existsSync(f)) { problemas.push(`${t}: falta el archivo`); continue }
    if (statSync(f).size !== a.bytes || await sha256(f) !== a.sha256) problemas.push(`${t}: el archivo cambió o está dañado (sha256)`)
  }
  if (problemas.length) return { dir, m, problemas }
  // Filas y conteos por mes leyendo los archivos.
  const filas = {}
  const mesDoc = new Map()
  const porMes = Object.fromEntries(Object.keys(m.meses).map(k => [k, { pedidos: 0, entregas: 0, lineas: 0, max_act_pedidos: null, max_act_entregas: null }]))
  for (const t of TABLAS) {
    let n = 0
    for await (const r of leerNdjson(path.join(dir, m.tablas[t].archivo))) {
      n++
      if (t === 'otif_pedidos') {
        const k = mesDe(r.fecha_carga); const c = porMes[k]
        if (!c) { problemas.push('otif_pedidos: hay un pedido fuera del período'); continue }
        mesDoc.set(r.doc_vtas, k); c.pedidos++
        if (r.actualizado_en != null && (c.max_act_pedidos === null || r.actualizado_en > c.max_act_pedidos)) c.max_act_pedidos = r.actualizado_en
      } else if (t === 'otif_entregas' || t === 'otif_lineas') {
        const c = porMes[mesDoc.get(r.doc_vtas)]
        if (!c) { problemas.push(`${t}: hay filas sin su pedido`); continue }
        if (t === 'otif_entregas') {
          c.entregas++
          if (r.actualizado_en != null && (c.max_act_entregas === null || r.actualizado_en > c.max_act_entregas)) c.max_act_entregas = r.actualizado_en
        } else c.lineas++
      }
    }
    filas[t] = n
    if (n !== m.tablas[t].filas) problemas.push(`${t}: ${n} filas en el archivo, el manifest dice ${m.tablas[t].filas}`)
  }
  for (const k of Object.keys(m.meses)) if (!mismosConteos(porMes[k], m.meses[k])) problemas.push(`${k}: los conteos del archivo no coinciden con el manifest`)
  if (detalle) for (const t of TABLAS) console.log(`  ${t}: ${nf(filas[t])} filas · sha256 OK`)
  return { dir, m, problemas: [...new Set(problemas)] }
}

async function verificar() {
  const carpeta = valor('--carpeta')
  if (!carpeta) uso('verificar necesita --carpeta <dir>.')
  console.log('Archivos:')
  const { m, problemas } = await leerRespaldo(carpeta)
  if (problemas.length) { console.error('PROBLEMAS:\n  ' + problemas.join('\n  ')); process.exit(1) }
  const db = await abrir()
  console.log(`Base (${db.nombre}), mes por mes:`)
  let distintos = 0
  for (const [k, c] of Object.entries(m.meses)) {
    const b = await conteosMes(db, k)
    const estado = mismosConteos(b, c) ? 'igual al respaldo'
      : b.pedidos === 0 ? 'ya no está en la base (cerrado)'
      : (distintos++, `DISTINTO: base ${nf(b.pedidos)} pedidos / ${nf(b.entregas)} entregas / ${nf(b.lineas)} líneas` + (b.pedidos === c.pedidos && b.entregas === c.entregas && b.lineas === c.lineas ? ' (mismas cantidades, pero se actualizó después del respaldo)' : ''))
    console.log(`  ${k}: ${nf(c.pedidos)} pedidos · ${estado}`)
  }
  await db.close()
  console.log(distintos ? `\n${distintos} mes(es) cambiaron después del respaldo: para cerrarlos hay que respaldar de nuevo.` : '\nRespaldo verificado: archivos sanos y coinciden con la base.')
}

// ───────────────────────────── cerrar ─────────────────────────────
async function cerrar() {
  const carpeta = valor('--carpeta')
  if (!carpeta) uso('cerrar necesita --carpeta <dir> del respaldo.')
  console.log('1) Verificando el respaldo (archivos)…')
  const { m, problemas } = await leerRespaldo(carpeta, { detalle: false })
  if (problemas.length) { console.error('El respaldo tiene problemas, no se borra nada:\n  ' + problemas.join('\n  ')); process.exit(1) }
  const hastaMes = valor('--hasta-mes') || m.hasta_mes
  if (!RE_MES.test(hastaMes) || hastaMes < m.desde_mes || hastaMes > m.hasta_mes) uso(`--hasta-mes debe estar entre ${m.desde_mes} y ${m.hasta_mes} (lo que cubre el respaldo).`)
  const meses = mesesEntre(m.desde_mes, hastaMes)
  if (!pgliteDir && !flag('--confirmar')) { console.error('Esto BORRA datos de la base real: agregar --confirmar.'); process.exit(1) }
  const db = await abrir()

  console.log(`2) Comparando la base con el respaldo (${meses[0]} a ${hastaMes})…`)
  const aBorrar = []
  for (const k of meses) {
    const b = await conteosMes(db, k)
    if (b.pedidos === 0 && b.entregas === 0 && b.lineas === 0) { console.log(`  ${k}: ya vacío`); continue }
    if (!mismosConteos(b, m.meses[k])) {
      await db.close()
      console.error(`  ${k}: la base NO coincide con el respaldo (se cargó o actualizó algo después). No se borró nada. Hacé un respaldo nuevo y cerrá con ese.`)
      process.exit(1)
    }
    aBorrar.push(k)
    console.log(`  ${k}: ${nf(b.pedidos)} pedidos · ${nf(b.entregas)} entregas · ${nf(b.lineas)} líneas · coincide`)
  }
  const antes = await tamanos(db)
  console.log(`  Base ahora: ${mb(antes.total)}`)

  console.log('3) Borrando mes por mes…')
  for (const k of aBorrar) {
    const p = [inicioMes(k), inicioMes(sigMes(k))]
    const enRango = `p.fecha_carga::timestamptz >= $1::timestamptz AND p.fecha_carga::timestamptz < $2::timestamptz`
    try {
      await db.query('BEGIN')
      await db.query(`LOCK TABLE ${T('otif_pedidos')}, ${T('otif_entregas')}, ${T('otif_lineas')} IN SHARE ROW EXCLUSIVE MODE`)
      const re = await conteosMes(db, k)
      if (!mismosConteos(re, m.meses[k])) throw new Error('la base cambió mientras se cerraba')
      const [l] = await db.query(`WITH d AS (DELETE FROM ${T('otif_lineas')} l USING ${T('otif_pedidos')} p WHERE l.doc_vtas = p.doc_vtas AND ${enRango} RETURNING 1) SELECT count(*)::text AS n FROM d`, p)
      const [e] = await db.query(`WITH d AS (DELETE FROM ${T('otif_entregas')} e USING ${T('otif_pedidos')} p WHERE e.doc_vtas = p.doc_vtas AND ${enRango} RETURNING 1) SELECT count(*)::text AS n FROM d`, p)
      const [q] = await db.query(`WITH d AS (DELETE FROM ${T('otif_pedidos')} p WHERE ${enRango} RETURNING 1) SELECT count(*)::text AS n FROM d`, p)
      const c = m.meses[k]
      if (Number(q.n) !== c.pedidos || Number(e.n) !== c.entregas || Number(l.n) !== c.lineas) throw new Error('lo borrado no coincide con el respaldo')
      await db.query('COMMIT')
      console.log(`  ${k}: borrado (${nf(q.n)} pedidos · ${nf(e.n)} entregas · ${nf(l.n)} líneas)`)
    } catch (err) {
      try { await db.query('ROLLBACK') } catch { /* nada */ }
      await db.close()
      console.error(`  ${k}: ${limpiarError(err)} → ese mes quedó como estaba (ROLLBACK). Los meses anteriores ya se cerraron. Nada más se tocó.`)
      process.exit(1)
    }
  }

  // Importaciones del respaldo que quedaron sin ninguna fila.
  const ids = []
  for await (const r of leerNdjson(path.join(path.resolve(carpeta), m.tablas.otif_importaciones.archivo))) ids.push(r.id)
  if (ids.length) {
    const [r] = await db.query(
      `WITH d AS (DELETE FROM ${T('otif_importaciones')} i WHERE i.id = ANY($1::text[])
         AND NOT EXISTS (SELECT 1 FROM ${T('otif_pedidos')} x WHERE x.importacion_id = i.id)
         AND NOT EXISTS (SELECT 1 FROM ${T('otif_entregas')} x WHERE x.importacion_id = i.id)
         AND NOT EXISTS (SELECT 1 FROM ${T('otif_lineas')} x WHERE x.importacion_id = i.id) RETURNING 1)
       SELECT count(*)::text AS n FROM d`, [ids])
    console.log(`  importaciones sin filas borradas: ${nf(r.n)}`)
  }

  if (flag('--sin-vacuum')) console.log('4) VACUUM salteado (--sin-vacuum): el espacio no se libera hasta hacerlo.')
  else {
    console.log('4) Liberando espacio (VACUUM FULL, de la tabla más chica a la más grande)…')
    const orden = ['otif_importaciones', ...DATOS].sort((a, b) => (antes.tablas[a] || 0) - (antes.tablas[b] || 0))
    for (const t of orden) {
      const t0 = Date.now()
      await db.query(`VACUUM (FULL, ANALYZE) ${T(t)}`)
      console.log(`  ${t}: listo (${((Date.now() - t0) / 1000).toFixed(0)} s)`)
    }
  }
  const despues = await tamanos(db)
  await db.close()
  console.log(`\nBase: ${mb(antes.total)} → ${mb(despues.total)}`)
  for (const t of DATOS) console.log(`  ${t}: ${mb(antes.tablas[t] || 0)} → ${mb(despues.tablas[t] || 0)}`)
}

// ───────────────────────────── restaurar ─────────────────────────────
async function restaurar() {
  const carpeta = valor('--carpeta')
  if (!carpeta) uso('restaurar necesita --carpeta <dir>.')
  const { dir, m, problemas } = await leerRespaldo(carpeta, { detalle: false })
  if (problemas.length) { console.error('El respaldo tiene problemas:\n  ' + problemas.join('\n  ')); process.exit(1) }
  const pedidos = valor('--meses') ? valor('--meses').split(',').map(s => s.trim()) : Object.keys(m.meses)
  for (const k of pedidos) if (!m.meses[k]) uso(`El respaldo no tiene el mes ${k}.`)
  const meses = new Set(pedidos)
  if (!pgliteDir && !flag('--confirmar')) { console.error('Esto ESCRIBE en la base real: agregar --confirmar.'); process.exit(1) }
  const db = await abrir()

  const cols = {}
  for (const r of await db.query(`SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = $1`, [S])) (cols[r.t] ||= new Set()).add(r.c)
  const docs = new Set()
  const resultado = {}
  for (const t of TABLAS) {
    let lote = [], leidas = 0, insertadas = 0, keys = null
    const vaciar = async () => {
      if (!lote.length) return
      const vals = [], ph = []
      for (const r of lote) { ph.push('(' + keys.map((k) => { vals.push(r[k] ?? null); return '$' + vals.length }).join(',') + ')') }
      const [x] = await db.query(`WITH i AS (INSERT INTO ${T(t)} (${keys.map(qi).join(',')}) VALUES ${ph.join(',')} ON CONFLICT DO NOTHING RETURNING 1) SELECT count(*)::text AS n FROM i`, vals)
      insertadas += Number(x.n); lote = []
    }
    for await (const r of leerNdjson(path.join(dir, m.tablas[t].archivo))) {
      if (t === 'otif_pedidos') { if (!meses.has(mesDe(r.fecha_carga))) continue; docs.add(r.doc_vtas) }
      else if ((t === 'otif_entregas' || t === 'otif_lineas') && !docs.has(r.doc_vtas)) continue
      if (!keys) keys = Object.keys(r).filter(k => cols[t]?.has(k))
      leidas++
      lote.push(r)
      if ((lote.length + 1) * keys.length > MAX_PARAMS || lote.length >= 1000) await vaciar()
    }
    await vaciar()
    resultado[t] = { leidas, insertadas }
    console.log(`  ${t}: ${nf(leidas)} en el respaldo · ${nf(insertadas)} cargadas · ${nf(leidas - insertadas)} ya estaban`)
  }
  await db.close()
  console.log('Restauración terminada.')
}

// ───────────────────────────── tamano ─────────────────────────────
async function tamano() {
  const db = await abrir()
  const t = await tamanos(db)
  await db.close()
  console.log(`Base completa: ${mb(t.total)} (el plan gratuito pasa a solo lectura a los 500 MB)`)
  for (const [k, v] of Object.entries(t.tablas)) console.log(`  ${k}: ${mb(v)}`)
}

await ({ tamano, respaldar, verificar, cerrar, restaurar })[cmd]()
