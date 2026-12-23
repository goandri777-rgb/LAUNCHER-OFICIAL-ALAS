// Empaqueta los módulos dentro del build del launcher: dist/modulos/<carpeta>/.
// Vercel publica un solo proyecto; los módulos se sirven desde un dominio aparte
// (ver vercel.json) para que no compartan origen con la sesión del launcher.
//
//   node scripts/bundle-modules.mjs          (después de vite build)
//   SKIP_INVENTARIO_INSTALL=1 ...            (no corre npm ci en los módulos que se compilan: inventario y waretrack)
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const APPS = resolve(HERE, '..', '..')
const KIT = resolve(APPS, '..', 'shared', 'alas-vista.js')
const OUT = resolve(HERE, '..', 'dist', 'modulos')

// carpeta pública → carpeta en apps/. Las claves del launcher que la usan están
// en services/alas-api (modules.url); calendario e inventario comparten carpeta,
// igual que personal y estibadores-bg.
export const MODULES = {
  flete: { dir: 'calculadora-flete' },
  'productividad-picking': { dir: 'productividad-picking' },
  borrados: { dir: 'items-borrados' },
  pedidos: { dir: 'caja-venta' },
  'control-facturas': { dir: 'control-facturas' },
  personal: { dir: 'personal' },
  'monitoreo-pedidos': { dir: 'monitoreo-pedidos' },
  inventario: { dir: 'inventario', build: true },
  waretrack: { dir: 'waretrack', build: true },
}

// Nada de esto se publica: fuentes, SQL, scripts de servidor, configuración.
const SKIP_NAMES = new Set([
  'node_modules', '.git', '.gitignore', '.vercelignore', '.vercel', 'vercel.json',
  'package.json', 'package-lock.json', 'server.js', 'README.md',
  'scripts', 'tools', 'fuentes', 'supabase', 'analisis', 'db', 'docs', 'modulos', 'dist',
])
const SKIP_EXT = /\.(sql|md|log|bak|xlsx?|xlsm|csv|env)$/i
const skip = (name) => SKIP_NAMES.has(name) || SKIP_EXT.test(name) || name.startsWith('.env')

function copyStatic(src, dest) {
  mkdirSync(dest, { recursive: true })
  for (const name of readdirSync(src)) {
    if (skip(name)) continue
    const from = join(src, name)
    const to = join(dest, name)
    if (statSync(from).isDirectory()) copyStatic(from, to)
    else cpSync(from, to)
  }
}

rmSync(OUT, { recursive: true, force: true })
for (const [key, mod] of Object.entries(MODULES)) {
  const src = join(APPS, mod.dir)
  if (!existsSync(src)) throw new Error(`Falta apps/${mod.dir}`)
  const dest = join(OUT, key)
  if (mod.build) {
    // La base va por VITE_BASE (no --base: Git Bash en Windows convierte /modulos/... en ruta local).
    const run = (cmd) => execSync(cmd, { cwd: src, stdio: 'inherit', env: { ...process.env, VITE_BASE: `/modulos/${key}/` } })
    if (!process.env.SKIP_INVENTARIO_INSTALL) run('npm ci --no-audit --no-fund')
    run('npx vite build --outDir dist-modulo --emptyOutDir')
    // Mismo filtro que los módulos estáticos: ni notas (.md) ni planillas al publicar.
    cpSync(join(src, 'dist-modulo'), dest, { recursive: true, filter: (from) => !SKIP_EXT.test(from) })
    rmSync(join(src, 'dist-modulo'), { recursive: true, force: true })
  } else {
    copyStatic(src, dest)
  }
  // ALAS Motion Kit: fuente única en shared/, cada módulo recibe su copia al publicar.
  cpSync(KIT, join(dest, 'alas-vista.js'))
  console.log(`módulo ${key} ← apps/${mod.dir}`)
}

// Sin indexar los módulos en buscadores.
writeFileSync(join(OUT, 'robots.txt'), 'User-agent: *\nDisallow: /\n')
console.log('Módulos listos en', relative(process.cwd(), OUT).split(sep).join('/'))
