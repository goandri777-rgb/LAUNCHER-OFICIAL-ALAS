// Carga el Excel "CARGA DE FACTURAS" en flete.cuentas_factura (vista "Cuentas"
// de la Calculadora de flete). Los datos no se guardan en git: viven solo en la base.
//
//   node scripts/importar-cuentas-factura.mjs "<ruta al .xlsx>"            → solo revisa (no escribe)
//   node scripts/importar-cuentas-factura.mjs "<ruta al .xlsx>" --aplicar  → reemplaza la tabla
//
// Base: la de services/alas-api/.env (DATABASE_URL → Postgres/Supabase) o la de
// ENV_FILE=<archivo> (p. ej. DB_ENGINE=pglite para probar). Nunca imprime la URL.
// Lee la primera hoja cuya fila 1 tenga "CUENTA MAYOR"; toma las columnas A–F
// (cuenta mayor, descripción, CECO, OI, descripción OI, OBS) y descarta filas vacías.
// No muestra datos por pantalla: solo cantidades.
// Usa el paquete xlsx de apps/inventario (o ALAS_XLSX_DIR=<carpeta con node_modules/xlsx>).
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const archivo = process.argv[2]
const aplicar = process.argv.includes('--aplicar')
if (!archivo || !existsSync(archivo)) {
  console.error('Uso: node scripts/importar-cuentas-factura.mjs "<ruta al .xlsx>" [--aplicar]')
  process.exit(1)
}

const envFile = process.env.ENV_FILE ? path.resolve(process.env.ENV_FILE) : path.join(ROOT, '.env')
if (existsSync(envFile)) process.loadEnvFile(envFile)
if (!process.env.DB_ENGINE && process.env.DATABASE_URL) process.env.DB_ENGINE = 'postgres'

const xlsxDir = process.env.ALAS_XLSX_DIR || path.join(ROOT, '..', '..', 'apps', 'inventario')
const XLSX = createRequire(path.join(xlsxDir, 'package.json'))('xlsx')

const texto = v => {
  if (v == null) return null
  const s = String(v).replace(/\s+/g, ' ').trim()
  return s === '' ? null : s
}

const wb = XLSX.readFile(archivo)
const hoja = wb.SheetNames.find(n => {
  const fila = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null, range: 0 })[0] || []
  return fila.some(c => /cuenta\s*mayor/i.test(String(c || '')))
})
if (!hoja) { console.error('No encontré una hoja con la columna "CUENTA MAYOR".'); process.exit(1) }

const filas = XLSX.utils.sheet_to_json(wb.Sheets[hoja], { header: 1, defval: null, raw: false, blankrows: false }).slice(1)
const cuentas = []
for (const f of filas) {
  const [cuenta_mayor, cuenta_desc, ceco, oi, oi_desc, obs] = f.slice(0, 6).map(texto)
  if (![cuenta_mayor, cuenta_desc, ceco, oi, oi_desc, obs].some(Boolean)) continue
  cuentas.push({ orden: cuentas.length + 1, cuenta_mayor, cuenta_desc, ceco, oi, oi_desc, obs })
}
console.log(`Hoja "${hoja}": ${cuentas.length} filas con datos (columnas A–F).`)
if (!cuentas.length) process.exit(1)
if (!aplicar) { console.log('Solo revisión: no se escribió nada. Agregá --aplicar para cargar.'); process.exit(0) }

const { withDatabases, closeAllPools } = await import('../src/lib/db/index.js')
const env = withDatabases({ ...process.env })
const db = env.DB_FLETE
try {
  const ins = 'INSERT INTO cuentas_factura (orden, cuenta_mayor, cuenta_desc, ceco, oi, oi_desc, obs) VALUES (?, ?, ?, ?, ?, ?, ?)'
  await db.batch([
    db.prepare('DELETE FROM cuentas_factura'),
    ...cuentas.map(c => db.prepare(ins).bind(c.orden, c.cuenta_mayor, c.cuenta_desc, c.ceco, c.oi, c.oi_desc, c.obs)),
  ])
  const r = await db.prepare('SELECT COUNT(*) AS n FROM cuentas_factura').first()
  console.log(`Listo: ${r.n} filas en flete.cuentas_factura (${process.env.DB_ENGINE}).`)
} finally {
  await closeAllPools()
}
