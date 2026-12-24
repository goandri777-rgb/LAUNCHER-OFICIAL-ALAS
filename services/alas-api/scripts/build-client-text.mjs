// Genera src/generated/alas-client-text.js: el TEXTO de src/client/alas-client.js
// como módulo ES (`export default "<contenido>"`). Lo importa src/index.js para
// servir GET /client/alas-client.js. Igual con src/client/alas-cursor.js →
// src/generated/alas-cursor-text.js (GET /client/alas-cursor.js, el cursor ALAS) y con
// src/client/alas-sound.js → src/generated/alas-sound-text.js (GET /client/alas-sound.js).
//
// Por qué: Workers lo resolvía con una regla "Text" de wrangler, pero Node/Vercel
// no tienen esa regla (y los hooks de carga no son confiables en Vercel). Un módulo
// JS común funciona igual en los tres: Workers (wrangler lo empaqueta como código;
// la carpeta generated/ NO entra en el glob **/client/*.js), Node y Vercel.
//
//   node scripts/build-client-text.mjs            genera (si cambió)
//   node scripts/build-client-text.mjs --check    sale con 1 si está desactualizado
//   node scripts/build-client-text.mjs --public public
//        además crea la carpeta de salida estática vacía que pide Vercel (ver vercel.json)
//
// El archivo generado se versiona (así wrangler deploy no necesita un paso de build) y
// test/node-server.test.mjs verifica que esté al día. Vercel lo regenera en cada build.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const CLIENT_SOURCE = path.join(ROOT, 'src', 'client', 'alas-client.js')
export const CLIENT_TEXT_MODULE = path.join(ROOT, 'src', 'generated', 'alas-client-text.js')
export const CURSOR_SOURCE = path.join(ROOT, 'src', 'client', 'alas-cursor.js')
export const CURSOR_TEXT_MODULE = path.join(ROOT, 'src', 'generated', 'alas-cursor-text.js')
export const SOUND_SOURCE = path.join(ROOT, 'src', 'client', 'alas-sound.js')
export const SOUND_TEXT_MODULE = path.join(ROOT, 'src', 'generated', 'alas-sound-text.js')
const FILES = [[CLIENT_SOURCE, CLIENT_TEXT_MODULE], [CURSOR_SOURCE, CURSOR_TEXT_MODULE], [SOUND_SOURCE, SOUND_TEXT_MODULE]]

export function renderClientTextModule(text, name = 'alas-client.js') {
  return `// GENERADO por scripts/build-client-text.mjs a partir de src/client/${name}.\n` +
    `// No editar a mano: cambiar src/client/${name} y volver a correr el script.\n` +
    `export default ${JSON.stringify(text)};\n`
}

export function buildClientText({ check = false } = {}) {
  let changed = false
  for (const [src, out] of FILES) {
    const expected = renderClientTextModule(readFileSync(src, 'utf8'), path.basename(src))
    const current = existsSync(out) ? readFileSync(out, 'utf8') : null
    if (current === expected) continue
    changed = true
    if (check) continue
    mkdirSync(path.dirname(out), { recursive: true })
    writeFileSync(out, expected)
  }
  return { changed }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const args = process.argv.slice(2)
  const check = args.includes('--check')
  const { changed } = buildClientText({ check })
  const rel = FILES.map(([, out]) => path.relative(ROOT, out)).join(' y ')
  if (check) {
    if (changed) { console.error(`${rel} está desactualizado: correr node scripts/build-client-text.mjs`); process.exit(1) }
    console.log(`${rel} al día`)
  } else {
    console.log(changed ? `${rel} generado` : `${rel} sin cambios`)
  }
  const i = args.indexOf('--public')
  if (i >= 0) {
    const dir = path.resolve(ROOT, args[i + 1] || 'public')
    if (!dir.startsWith(ROOT + path.sep)) { console.error('--public debe quedar dentro del servicio'); process.exit(1) }
    mkdirSync(dir, { recursive: true })
    // Única salida estática: la API no se indexa. El resto de las rutas va a la función.
    writeFileSync(path.join(dir, 'robots.txt'), 'User-agent: *\nDisallow: /\n')
  }
}
