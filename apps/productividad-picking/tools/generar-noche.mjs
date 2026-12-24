// Genera noche.css (modo noche del módulo) a partir de style.css.
//
// Uso:  node tools/generar-noche.mjs        (desde apps/productividad-picking)
//
// El modo noche lo prende el launcher: alas-client pone <html data-alas-theme="night">.
// Este script recorre style.css y, en cada regla que pinta algo claro, escribe la misma
// regla con el color pasado a noche, solo cuando la página está en noche:
//   · fondos y bordes claros  → azul noche (se respeta el tono: un rojo claro pasa a rojo oscuro)
//   · textos oscuros          → claros;  textos de color medio (rojo, verde) → un poco más vivos
//   · lo que ya es oscuro o de marca (botones, tarjetas azules) queda igual
// style.css no se toca: de día todo sigue exactamente como está. Después de cambiar
// style.css, volver a correr este script. Los ajustes a mano van en AJUSTES (abajo).
import { readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const NIGHT = 'html[data-alas-theme="night"]'

// ── Variables del módulo y ajustes a mano (van al principio y al final del archivo) ──
const VARS_NOCHE = {
  '--alas-surface': '#0f1d2b', '--alas-bg': '#0a1622', '--alas-border': 'rgba(120,186,236,.14)',
  '--alas-text-1': '#e6eef7', '--alas-text-2': '#b6c4d4', '--alas-text-3': '#8397ab',
  '--gray-100': '#13243a', '--gray-200': '#1b2f45', '--gray-300': '#2a4159',
  '--azul-tenue': '#123150', '--linea': '#1f3347', '--panel': '#0f1d2b',
  '--tinta': '#e6eef7', '--gris': '#a9b8c8', '--gris-2': '#8397ab', '--pos-bg': '#0f3324', '--neg-bg': '#3a1714',
}
// Dentro de las zonas oscuras las variables vuelven a su valor de día (se leen de :root en style.css).
function varsDeDia(css) {
  const root = (css.match(/:root\s*\{([^}]*)\}/) || [])[1] || ''
  return Object.keys(VARS_NOCHE).map(k => { const m = root.match(new RegExp(k + '\\s*:\\s*([^;]+)')); return m ? `${k}: ${m[1].trim()}` : null }).filter(Boolean).join('; ')
}
const CONTENEDORES_OSCUROS = 'alt det-kpis evo mm-k ot-blue pf-meta sidebar st-warn zn-cap zn-card zn-int'.split(' ')
const base = css => `${NIGHT} {
  color-scheme: dark;
  ${Object.entries(VARS_NOCHE).map(([k, v]) => `${k}: ${v}`).join('; ')};
}
${NIGHT} :is(${CONTENEDORES_OSCUROS.map(c => '.' + c).join(', ')}) { ${varsDeDia(css)}; }
${NIGHT} body { background: #0a1622; color: #e6eef7; }`
const AJUSTES = `/* Ajustes a mano */
${NIGHT} ::selection { background: rgba(56,189,248,.35); color: #fff; }
${NIGHT} input, ${NIGHT} select, ${NIGHT} textarea { color-scheme: dark; }
/* Mapa: el punteado de los departamentos sin datos (pattern con colores en el SVG) */
${NIGHT} #pmDots rect { fill: #102033; }
${NIGHT} #pmDots circle { fill: #2b4866; }`

// ── Zonas que ya son oscuras ────────────────────────────────────────────────────
// Clases que de día solo aparecen sobre fondo azul oscuro (barra lateral, tarjetas azules,
// medidores). Lo blanco que llevan adentro tiene que seguir blanco, así que las reglas que las
// nombran no se pasan a noche. Lista medida recorriendo las 8 vistas del módulo de día: si se
// agrega una tarjeta azul nueva, sumar su clase acá.
const ZONA_OSCURA = new Set(`alt bg btn--primary dest det-kpi det-kpis dk-bar dk-h dk-ico evo evo-ch2 evo-f evo-h
  evo-lbls evo-m evo-svg evo-x fg mk mm-cur mm-k mm-k__i mz3 mz3-bar mz3-f mz3-h nav-btn nav-btn--upload
  nav-btn__ico nav-btn__lbl opc-btn__n ot-blue ot-foot ot-gauge ot-gauge__c ot-gauge__l ot-gauge__v
  ot-hero__body ot-lbl ot-st ot-tile__go pf-meta pf-meta__body pf-meta__hoy pf-meta__r pf-ring pf-ring__c
  pf-z__ico rp-cfg rt-go seg3__pill sidebar sidebar__bottom sidebar__logo sidebar__nav sidebar__user
  sidebar__user-ico sidebar__user-role sidebar__user-txt st-meta st-warn zn-big zn-cap zn-card zn-card--z
  zn-chips zn-dl-all zn-int zn-meter zn-tag`.split(/\s+/))
const enZonaOscura = sel => (sel.match(/\.[\w-]+/g) || []).some(c => ZONA_OSCURA.has(c.slice(1)))

// ── Colores ───────────────────────────────────────────────────────────────────
const NAMED = { white: [255, 255, 255], black: [0, 0, 0] }
const COLOR_RE = /#[0-9a-f]{8}\b|#[0-9a-f]{6}\b|#[0-9a-f]{3,4}\b|rgba?\([^)]*\)|\b(?:white|black)\b/gi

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
function surface(c, kind) {
  const p = parse(c); if (!p) return c
  if (p.a < 0.6) return c                       // velos claros sobre tarjetas de color: quedan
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
}
// Textos en azul de marca (oscuro): de noche no se leen sobre el fondo, pasan a celeste.
const TEXTO_MARCA = { '--azul': '#8fcaf5', '--azul-2': '#7dbdf0', '--alas-brand': '#8fcaf5', '--alas-brand-dark': '#8fcaf5' }
function mapValue(kind, v) {
  if (kind === 'ink') { const m = v.match(/^var\((--[\w-]+)\)(\s*!important)?$/); if (m && TEXTO_MARCA[m[1]]) return TEXTO_MARCA[m[1]] + (m[2] || '') }
  if (/var\(/.test(v) && !COLOR_RE.test(v)) { COLOR_RE.lastIndex = 0; return v }
  COLOR_RE.lastIndex = 0
  return v.replace(COLOR_RE, c => kind === 'ink' ? ink(c) : kind === 'paint' ? paint(c) : kind === 'border' ? surface(c, 'border') : surface(c, 'bg'))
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
function prefix(sel) {
  return sel.split(',').map(s => s.trim()).filter(Boolean).filter(s => !enZonaOscura(s)).map(s => {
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
    if (!prefix(b.head)) continue
    const ch = []
    for (const { p, v } of decls(b.body)) {
      const kind = PROPS[p]; if (!kind) continue
      const nv = mapValue(kind, v)
      if (nv !== v) ch.push(`${p}: ${nv}`)
    }
    if (ch.length) lines.push(`${indent}${prefix(b.head).split('\n').join('\n' + indent)} { ${ch.join('; ')} }`)
  }
  return lines
}

const src = readFileSync(join(ROOT, 'style.css'), 'utf8')
const reglas = walk(strip(src))
const css = `/* noche.css: modo noche de Productividad / OTIF. GENERADO por tools/generar-noche.mjs a partir
   de style.css: no editar a mano (los ajustes van en el script). Solo vale con
   <html data-alas-theme="night">, que pone alas-client cuando el launcher está en Modo noche. */
${base(src)}

${reglas.join('\n')}

${AJUSTES}
`
writeFileSync(join(ROOT, 'noche.css'), css)
console.log('noche.css:', reglas.filter(l => l.includes('{') && !l.trim().startsWith('@')).length, 'reglas ·', (css.length / 1024).toFixed(0), 'KB')
