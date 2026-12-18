// Genera src/generated/alas-client-text.js: el TEXTO de src/client/alas-client.js
// como módulo ES (`export default "<contenido>"`). Lo importa src/index.js para
// servir GET /client/alas-client.js.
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

export function renderClientTextModule(text) {
  return '// GENERADO por scripts/build-client-text.mjs a partir de src/client/alas-client.js.\n' +
    '// No editar a mano: cambiar src/client/alas-client.js y volver a correr el script.\n' +
    `export default ${JSON.stringify(text)};\n`
}

export function buildClientText({ check = false } = {}) {
  const expected = renderClientTextModule(readFileSync(CLIENT_SOURCE, 'utf8'))
  const current = existsSync(CLIENT_TEXT_MODULE) ? readFileSync(CLIENT_TEXT_MODULE, 'utf8') : null
  if (current === expected) return { changed: false }
  if (check) return { changed: true }
  mkdirSync(path.dirname(CLIENT_TEXT_MODULE), { recursive: true })
  writeFileSync(CLIENT_TEXT_MODULE, expected)
  return { changed: true }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const args = process.argv.slice(2)
  const check = args.includes('--check')
  const { changed } = buildClientText({ check })
  const rel = path.relative(ROOT, CLIENT_TEXT_MODULE)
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
