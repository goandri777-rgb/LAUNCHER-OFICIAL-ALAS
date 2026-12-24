// Plugin de PostCSS: agrega al CSS de la app React su versión de noche (reglas con el prefijo
// html[data-alas-theme="night"]). Corre después de Tailwind, así que cubre también las clases
// de colores fijos (bg-white, bg-blue-50…); los tokens (--surface, --ink…) toman su valor de
// noche. Funciona igual en `vite` y en `vite build`.
import { MEDIDO, NIGHT, TOKENS_NOCHE, nocheDeCss } from './config.mjs'

// Marcas para lo que la medición no puede saber: una clase de Tailwind que en unos lugares está
// sobre fondo claro y en otros sobre una barra azul (p. ej. bg-white en "Nueva tarea").
//   noche-blanco → de noche sigue blanco
const AJUSTES = `${NIGHT} .noche-blanco { background-color: #fff; }`

const ARCHIVOS = [
  { re: /\/src\/index\.css$/, clave: 'index.css', opciones: { vars: TOKENS_NOCHE, fondo: 'rgb(10 22 34)', ajustes: AJUSTES } },
  { re: /\/src\/styles\/modelShell\.css$/, clave: 'modelShell.css', opciones: { base: false, sustituirVars: true } },
]

export default function noche() {
  return {
    postcssPlugin: 'alas-noche',
    OnceExit(root, { result, parse }) {
      const from = String(result.opts.from || '').replace(/\\/g, '/').replace(/\?.*$/, '')
      const a = ARCHIVOS.find(x => x.re.test(from)); if (!a) return
      const m = MEDIDO[a.clave] || {}
      const r = nocheDeCss(root.toString(), { saltar: m.saltar || [], contenedores: m.contenedores || [], ...a.opciones })
      root.append(parse(r.css, { from: undefined }))
      if (r.faltan.length) result.warn(`modo noche: ${r.faltan.length} selectores medidos ya no están en ${a.clave} (volver a medir): ${r.faltan.slice(0, 3).join(' | ')}`)
    },
  }
}
noche.postcss = true
