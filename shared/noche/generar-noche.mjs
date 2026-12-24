// Modo noche de los módulos ALAS: genera noche.css a partir de style.css.
//
// El modo noche lo prende el launcher: alas-client pone <html data-alas-theme="night">.
// Se recorre style.css y, en cada regla que pinta algo claro, se escribe la misma regla con el
// color pasado a noche, solo cuando la página está en noche:
//   · fondos y bordes claros  → azul noche (se respeta el tono: un rojo claro pasa a rojo oscuro)
//   · textos oscuros          → claros;  textos de color medio (rojo, verde) → un poco más vivos
//   · lo que ya es oscuro o de marca (botones, tarjetas azules) queda igual
// style.css no se toca: de día todo sigue exactamente como está.
//
// Cada módulo tiene su tools/generar-noche.mjs con su configuración (zonas oscuras y ajustes a
// mano) y llama a generarNoche(). Después de cambiar style.css del módulo, volver a correrlo.
// Este archivo no se publica (shared/ solo aporta alas-vista.js a los módulos).
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'

export const NIGHT = 'html[data-alas-theme="night"]'

// Tokens comunes de los módulos (los que no estén en el :root del módulo no se usan).
export const VARS_NOCHE = {
  '--alas-surface': '#0f1d2b', '--alas-bg': '#0a1622', '--alas-border': 'rgba(120,186,236,.14)',
  '--alas-text-1': '#e6eef7', '--alas-text-2': '#b6c4d4', '--alas-text-3': '#8397ab',
  '--gray-100': '#13243a', '--gray-200': '#1b2f45', '--gray-300': '#2a4159',
  '--azul-tenue': '#123150', '--linea': '#1f3347', '--panel': '#0f1d2b',
  '--tinta': '#e6eef7', '--gris': '#a9b8c8', '--gris-2': '#8397ab', '--pos-bg': '#0f3324', '--neg-bg': '#3a1714',
}
// Textos en azul de marca (oscuro): de noche no se leen sobre el fondo, pasan a celeste.
const TEXTO_MARCA_DEF = { '--azul': '#8fcaf5', '--azul-2': '#7dbdf0', '--alas-brand': '#8fcaf5', '--alas-brand-dark': '#8fcaf5' }

let ZONA_OSCURA = new Set()
let SALTAR = new Set(), SALTADAS = new Set()
let TEXTO_MARCA = TEXTO_MARCA_DEF
let VARS_COLOR = null   // con sustituirVars: { '--x': '#fff' } leídas del :root
// Mismo selector escrito por el navegador o en style.css (comillas, espacios, mayúsculas).
const canon = s => s.replace(/\\2c\s?/gi, '\\,').replace(/["']/g, '').replace(/\s*([>+~])\s*/g, '$1').replace(/\s+/g, ' ').trim().toLowerCase()
const enZonaOscura = sel => {
  if (SALTAR.size && SALTAR.has(canon(sel))) { SALTADAS.add(canon(sel)); return true }
  return (sel.match(/\.[\w-]+/g) || []).some(c => ZONA_OSCURA.has(c.slice(1)))
}
const lista = x => Array.isArray(x) ? x : String(x || '').split(/\s+/).filter(Boolean)

// ── Colores ───────────────────────────────────────────────────────────────────
const NAMED = { white: [255, 255, 255], black: [0, 0, 0] }
// La primera opción es la forma de Tailwind: rgb(255 255 255 / var(--tw-bg-opacity, 1)).
const COLOR_RE = /rgba?\(\s*\d+\s+\d+\s+\d+\s*\/\s*var\([^()]*\)\s*\)|#[0-9a-f]{8}\b|#[0-9a-f]{6}\b|#[0-9a-f]{3,4}\b|rgba?\([^)]*\)|\b(?:white|black)\b/gi
const TW_RE = /^rgba?\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\/\s*(var\([^()]*\))\s*\)$/i
// Convierte un color; si es de Tailwind, convierte el rgb y deja su opacidad variable.
function color(c, fn) {
  const tw = c.match(TW_RE)
  if (!tw) return fn(c)
  const base = `rgb(${tw[1]},${tw[2]},${tw[3]})`, nv = fn(base)
  if (nv === base) return c
  const p = parse(nv); return p ? `rgb(${p.rgb.join(' ')} / ${tw[4]})` : c
}

function parse(c) {
  const s = c.toLowerCase()
  if (s[0] === '#') {
    let h = s.slice(1)
    if (h.length <= 4) h = h.split('').map(x => x + x).join('')
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1
    return { rgb: [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)), a }
  }
  if (NAMED[s]) return { rgb: NAMED[s], a: 1 }
  const m = s.match(/rgba?\(([^)]*)\)/); if (!m) return null
  const p = m[1].split(/[\s,/]+/).filter(Boolean)
  if (p.length < 3 || p.slice(0, 3).some(x => x.includes('%') || isNaN(+x))) return null
  const a = p[3] == null ? 1 : p[3].endsWith('%') ? parseFloat(p[3]) / 100 : +p[3]
  return { rgb: p.slice(0, 3).map(Number), a }
}
function toHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2
  if (mx === mn) return [0, 0, l]
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn)
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}
function fromHsl([h, s, l]) {
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l)
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
  return [f(0), f(8), f(4)].map(x => Math.round(Math.max(0, Math.min(1, x)) * 255))
}
const out = (rgb, a) => a >= 0.999 ? '#' + rgb.map(x => x.toString(16).padStart(2, '0')).join('') : `rgba(${rgb.join(',')},${+a.toFixed(3)})`

// Fondo o borde claro → oscuro (mismo tono; los blancos y grises toman el azul noche).
function surface(c, kind, velos = false) {
  const p = parse(c); if (!p) return c
  if (p.a < 0.6 && !velos) return c             // velos claros sobre tarjetas de color: quedan
  let [h, s, l] = toHsl(p.rgb)
  if (l < 0.62) return c                        // ya es oscuro o de marca
  const neutral = s < 0.18
  if (neutral) { h = 210; s = 0.42 } else s = Math.min(s, 0.5)
  if (l >= 0.8) l = kind === 'border' ? 0.2 + (1 - l) * 0.5 : 0.115 + (1 - l) * 0.55
  else l = 0.3 + (l - 0.62) * 0.6               // rellenos medios (barras, etiquetas)
  return out(fromHsl([h, s, l]), p.a)
}
// Texto oscuro → claro; texto de color medio → más vivo; lo claro queda.
function ink(c) {
  const p = parse(c); if (!p) return c
  let [h, s, l] = toHsl(p.rgb)
  if (l >= 0.62) return c
  if (l <= 0.45) { l = 0.93 - l * 0.5; s = s < 0.18 ? 0.25 : Math.min(s, 0.8); if (s === 0.25) h = 212 }
  else l = l + 0.15
  return out(fromHsl([h, s, l]), p.a)
}
// fill/stroke de SVG: claro → oscuro, oscuro → claro.
function paint(c) {
  const p = parse(c); if (!p) return c
  const l = toHsl(p.rgb)[2]
  return l >= 0.8 ? surface(c, 'bg') : l <= 0.3 ? ink(c) : c
}

const PROPS = {
  background: 'bg', 'background-color': 'bg', 'background-image': 'bg',
  color: 'ink', 'caret-color': 'ink', '-webkit-text-fill-color': 'ink', 'text-decoration-color': 'ink',
  border: 'border', 'border-color': 'border', 'border-top': 'border', 'border-right': 'border', 'border-bottom': 'border', 'border-left': 'border',
  'border-top-color': 'border', 'border-right-color': 'border', 'border-bottom-color': 'border', 'border-left-color': 'border',
  outline: 'border', 'outline-color': 'border', 'column-rule': 'border',
  'box-shadow': 'shadow', fill: 'paint', stroke: 'paint',
  // Tailwind guarda algunos colores en variables propias
  // (en los degradés también se pasan los velos: un via-blue-50/30 sobre fondo de noche se ve gris)
  '--tw-gradient-from': 'grad', '--tw-gradient-via': 'grad', '--tw-gradient-to': 'grad', '--tw-gradient-stops': 'grad',
  '--tw-ring-color': 'border', '--tw-divide-color': 'border', '--tw-shadow-color': 'shadow',
}
// Textos en azul de marca (oscuro): de noche no se leen sobre el fondo, pasan a celeste.
function mapValue(kind, v) {
  if (kind === 'ink') { const m = v.match(/^var\((--[\w-]+)\)(\s*!important)?$/); if (m && TEXTO_MARCA[m[1]]) return TEXTO_MARCA[m[1]] + (m[2] || '') }
  // var(--x) de color del :root → su valor, para convertirlo según la propiedad donde se usa
  if (VARS_COLOR) v = v.replace(/var\((--[\w-]+)(?:\s*,[^()]*)?\)/g, (all, k) => VARS_COLOR[k] || all)
  if (/var\(/.test(v) && !COLOR_RE.test(v)) { COLOR_RE.lastIndex = 0; return v }
  COLOR_RE.lastIndex = 0
  return v.replace(COLOR_RE, c => color(c, x => kind === 'ink' ? ink(x) : kind === 'paint' ? paint(x) : kind === 'border' ? surface(x, 'border') : surface(x, 'bg', kind === 'grad')))
}

// ── CSS: bloques (@media se respeta; @keyframes y @font-face se saltean) ─────────
function strip(css) { return css.replace(/\/\*[\s\S]*?\*\//g, '') }
function blocks(css) {
  const res = []; let i = 0
  while (i < css.length) {
    const open = css.indexOf('{', i); if (open < 0) break
    const head = css.slice(i, open).trim()
    let depth = 1, j = open + 1
    while (j < css.length && depth) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; j++ }
    res.push({ head: head.replace(/^[;}\s]+/, ''), body: css.slice(open + 1, j - 1) })
    i = j
  }
  return res
}
// Selectores de una regla, sin cortar dentro de :is(…) / :not(…).
function partes(sel) {
  const out = []; let d = 0, cur = ''
  for (const ch of sel) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { out.push(cur.trim()); cur = '' } else cur += ch }
  if (cur.trim()) out.push(cur.trim())
  return out
}
function prefix(list) {
  return list.map(s => {
    if (/^:root\b/.test(s)) return NIGHT + s.slice(5)
    if (/^html\b/.test(s)) return NIGHT + s.slice(4)
    return `${NIGHT} ${s}`
  }).join(',\n')
}
function decls(body) {
  return body.split(/;(?![^(]*\))/).map(d => d.trim()).filter(Boolean).map(d => {
    const k = d.indexOf(':'); if (k < 0) return null
    return { p: d.slice(0, k).trim().toLowerCase(), v: d.slice(k + 1).trim() }
  }).filter(Boolean)
}
function walk(css, indent = '') {
  const lines = []
  for (const b of blocks(css)) {
    if (/^@(-webkit-)?keyframes|^@font-face|^@import|^@charset/i.test(b.head)) continue
    if (/^@(media|supports|container)/i.test(b.head)) {
      const inner = walk(b.body, indent + '  ')
      if (inner.length) lines.push(`${indent}${b.head} {`, ...inner, `${indent}}`)
      continue
    }
    // Toda regla con color se repite en noche, aunque no cambie: el prefijo de noche suma
    // prioridad, y si solo se repitieran las que cambian, una regla general pasada a noche le
    // ganaría a una más específica de día (p. ej. la celda blanca a la celda azul de "hoy").
    const ds = decls(b.body).filter(d => PROPS[d.p])
    if (!ds.length) continue
    const sels = partes(b.head), oscuras = sels.filter(enZonaOscura), claras = sels.filter(s => !oscuras.includes(s))
    const emit = (list, items) => lines.push(`${indent}${prefix(list).split('\n').join('\n' + indent)} { ${items.map(d => `${d.p}: ${d.v}`).join('; ')} }`)
    if (claras.length) emit(claras, ds.map(d => ({ p: d.p, v: mapValue(PROPS[d.p], d.v) })))
    if (oscuras.length) emit(oscuras, ds)
  }
  return lines
}


// Variables del :root del módulo, con su valor de día.
function varsDeDia(css, vars) {
  const root = (css.match(/:root\s*\{([^}]*)\}/) || [])[1] || ''
  return Object.keys(vars).map(k => { const m = root.match(new RegExp(k + '\\s*:\\s*([^;]+)')); return m ? [k, m[1].trim()] : null }).filter(Boolean)
}

/**
 * Arma el CSS de noche para un CSS de día. Opciones:
 * @param {string|string[]} [o.zonaOscura]  clases que de día solo están sobre fondo azul oscuro:
 *                                         las reglas que las nombran quedan como de día
 * @param {string[]} [o.saltar]   selectores exactos cuyos elementos de día están siempre sobre
 *                                fondo azul (medido): quedan como de día
 * @param {string|string[]} [o.contenedores] contenedores azules (clase o selector): adentro las
 *                                         variables vuelven a su valor de día
 * @param {object} [o.vars]        valores de noche de las variables del :root (por defecto, VARS_NOCHE)
 * @param {boolean} [o.base]       escribir el bloque de variables y el fondo de la página (true)
 * @param {string} [o.ajustes]     CSS a mano (usar NIGHT como prefijo)
 * @param {string} [o.fondo]       fondo de la página de noche
 * @param {boolean} [o.sustituirVars] en noche, cada var(--x) de color del :root se cambia por su
 *                                valor convertido según la propiedad donde se usa (no hace falta
 *                                dar valores de noche a mano para esas variables)
 * @returns {{ css: string, reglas: number, faltan: string[] }}
 */
export function nocheDeCss(src, { zonaOscura = [], saltar = [], contenedores = [], vars = {}, textoMarca = {}, ajustes = '', fondo = '#0a1622', base = true, sustituirVars = false } = {}) {
  ZONA_OSCURA = new Set(lista(zonaOscura))
  SALTAR = new Set(saltar.map(canon)); SALTADAS = new Set()
  TEXTO_MARCA = { ...TEXTO_MARCA_DEF, ...textoMarca }
  const limpio = strip(src)
  VARS_COLOR = null
  if (sustituirVars) {
    VARS_COLOR = {}
    for (const b of blocks(limpio)) {
      if (!/^:root$/.test(b.head)) continue
      for (const d of decls(b.body)) {
        if (!d.p.startsWith('--')) continue
        COLOR_RE.lastIndex = 0
        const m = d.v.match(COLOR_RE)
        if (m && m.length === 1 && m[0].length === d.v.length) VARS_COLOR[d.p] = d.v
      }
    }
  }
  const todas = { ...VARS_NOCHE, ...vars }
  const dia = varsDeDia(limpio, todas)
  const usadas = dia.map(([k]) => k)
  const cont = (Array.isArray(contenedores) ? contenedores : lista(contenedores))
    .map(c => /^[\w-]+$/.test(c) ? '.' + c : c)
    .filter(c => !/::|:hover|:focus|:active/.test(c))
  const reglas = walk(limpio)
  const cabeza = !base ? '' : `${NIGHT} {
  color-scheme: dark;
  ${usadas.map(k => `${k}: ${todas[k]}`).join('; ')};
}
${cont.length && dia.length ? `${NIGHT} :is(${cont.join(', ')}) { ${dia.map(([k, v]) => `${k}: ${v}`).join('; ')}; }\n` : ''}${NIGHT} body { background: ${fondo}; color: #e6eef7; }
`
  const css = `${cabeza}
${reglas.join('\n')}

/* Ajustes a mano */
${base ? `${NIGHT} ::selection { background: rgba(56,189,248,.35); color: #fff; }
${NIGHT} input, ${NIGHT} select, ${NIGHT} textarea { color-scheme: dark; }
` : ''}${ajustes.trim()}
`
  const todos = new Set(); (function junta(c) { for (const b of blocks(c)) { if (/^@(media|supports|container)/i.test(b.head)) junta(b.body); else if (!b.head.startsWith('@')) partes(b.head).forEach(s => todos.add(canon(s))) } })(limpio)
  const faltan = [...SALTAR].filter(s => !todos.has(s))
  return { css, reglas: reglas.filter(l => l.includes('{') && !l.trim().startsWith('@')).length, faltan }
}

/**
 * Escribe noche.css de un módulo a partir de su style.css (mismas opciones que nocheDeCss, más):
 * @param {string} o.root          carpeta del módulo
 * @param {string} o.nombre        nombre del módulo (va en el encabezado)
 * @param {string} [o.css]         CSS de día, relativo a root ('style.css')
 * @param {string} [o.salida]      archivo de salida, relativo a root ('noche.css')
 * @param {string} [o.generador]   script que lo genera (va en el encabezado)
 */
export function generarNoche({ root, nombre, css = 'style.css', salida = 'noche.css', generador = 'tools/generar-noche.mjs', ...opciones }) {
  const r = nocheDeCss(readFileSync(join(root, css), 'utf8'), opciones)
  const out = `/* ${salida}: modo noche de ${nombre}. GENERADO por ${generador} a partir
   de ${css}: no editar a mano (los ajustes van en el script). Solo vale con
   <html data-alas-theme="night">, que pone alas-client cuando el launcher está en Modo noche. */
${r.css}`
  writeFileSync(join(root, salida), out)
  console.log(`${salida}:`, r.reglas, 'reglas ·', (out.length / 1024).toFixed(0), 'KB')
  if (r.faltan.length) console.log(`  aviso: ${r.faltan.length} selectores de "saltar" ya no están en ${css} (volver a medir):`, r.faltan.slice(0, 8).join(' | '))
}
