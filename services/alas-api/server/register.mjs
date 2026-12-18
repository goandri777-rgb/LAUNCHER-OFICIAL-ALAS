// Hook de carga para correr src/ en Node igual que en Workers.
//
// En wrangler.jsonc hay una regla "Text" (globs **/client/*.js): el
// `import CLIENT_JS from './client/alas-client.js'` de src/index.js recibe el
// TEXTO del archivo, no el módulo. Acá se replica eso, solo para archivos .js
// dentro de src/client/ (el resto de los módulos se carga normal).
//
//   node --import ./server/register.mjs server/node.mjs
//
// server/node.mjs también lo importa antes de cargar src/, así que el --import es
// opcional. Es idempotente: registrarlo dos veces no hace nada.
import * as nodeModule from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const FLAG = Symbol.for('alas-api.textClientHook')

// registerHooks existe desde Node 22.15 / 23.5. Sin él no hace nada: el import de
// src/generated/alas-client-text.js (scripts/build-client-text.mjs) no lo necesita.
if (!globalThis[FLAG] && typeof nodeModule.registerHooks === 'function') {
  globalThis[FLAG] = true

  const clientDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'client') + path.sep
  // Windows no distingue mayúsculas en rutas.
  const norm = process.platform === 'win32' ? (p) => p.toLowerCase() : (p) => p
  const clientDirNorm = norm(clientDir)

  function isClientText(url) {
    if (!url.startsWith('file:')) return false
    let file
    try { file = fileURLToPath(url) } catch { return false }
    if (!file.endsWith('.js')) return false
    const f = norm(path.resolve(file))
    // Solo archivos directos de src/client/ (igual que el glob **/client/*.js).
    return f.startsWith(clientDirNorm) && !f.slice(clientDirNorm.length).includes(path.sep)
  }

  nodeModule.registerHooks({
    load(url, context, nextLoad) {
      if (!isClientText(url)) return nextLoad(url, context)
      const text = readFileSync(fileURLToPath(url), 'utf8')
      return { format: 'module', source: `export default ${JSON.stringify(text)};\n`, shortCircuit: true }
    },
  })
}
