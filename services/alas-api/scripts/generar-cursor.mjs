// Dibuja las figuras del cursor ALAS (flecha y mano, diseño CURSOR-ALAS.html) y las deja como imágenes adentro
// de src/client/alas-cursor.js, entre las marcas <fotos>. Solo hace falta correrlo si cambia el dibujo:
//
//   node scripts/generar-cursor.mjs && node scripts/build-client-text.mjs
//
// Usa el Chromium de playwright que ya tiene apps/launcher.
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const DESTINO = fileURLToPath(new URL('../src/client/alas-cursor.js', import.meta.url))
const { chromium } = createRequire(new URL('../../../apps/launcher/package.json', import.meta.url))('playwright')

function dibujar() {
  const S = 88, X = 36, Y = 32, INK = '#0B4A75', GRIS = '#93A1AD' // lado del lienzo y lugar de la punta
  const ARROW = new Path2D('M0 0V16.2L4.3 12.3 11.7 12Z')
  const PALM = new Path2D('M-2.1 11.5H13.3V16C13.3 21.4 10.2 24.6 5.9 24.6 2.2 24.6 -.2 23 -2.3 19.8Z')
  // Altura de la punta de índice, medio, anular y meñique; pulgar; corrimiento de la mano; apretada.
  const POSE = {
    mano: { i: 0, m: 8, r: 8.8, p: 10.2, tx: -5.4, ty: 12.4, ox: 0, oy: 0, press: 0 },
    toca: { i: 0, m: 8, r: 8.8, p: 10.2, tx: -5.4, ty: 12.4, ox: 0, oy: 0, press: 1 },
    abre: { i: 1.6, m: 0, r: 0.9, p: 4, tx: -7, ty: 11, ox: -5, oy: -11, press: 0 },
    puno: { i: 8.4, m: 7.8, r: 8.4, p: 9.8, tx: -3.6, ty: 13.4, ox: -5, oy: -13, press: 0 },
  }
  const sombra = (g, d) => { g.shadowColor = 'rgba(6,32,50,.32)'; g.shadowBlur = 3 * d; g.shadowOffsetY = d }
  const flecha = (g, d, col) => {
    g.lineJoin = 'round'
    g.save(); sombra(g, d); g.strokeStyle = '#fff'; g.lineWidth = 4; g.stroke(ARROW); g.restore()
    g.fillStyle = g.strokeStyle = col; g.lineWidth = 1.2; g.stroke(ARROW); g.fill(ARROW)
  }
  const mano = (g, d, A) => {
    const tips = [[0, A.i + A.press * 2.4], [3.9, A.m], [7.7, A.r], [11.3, A.p]], w = 4.2
    g.translate(A.ox, A.oy); g.scale(1 - A.press * 0.06, 1 - A.press * 0.06); g.lineCap = g.lineJoin = 'round'
    const parte = (extra, col) => {
      g.strokeStyle = g.fillStyle = col; g.lineWidth = extra || 0.01; g.stroke(PALM); g.fill(PALM); g.lineWidth = w + extra
      for (const [x, y] of tips) { g.beginPath(); g.moveTo(x, 15); g.lineTo(x, Math.min(14.9, y + w / 2)); g.stroke() }
      g.beginPath(); g.moveTo(0.2, 19); g.lineTo(A.tx, A.ty + w / 2); g.stroke()
    }
    g.save(); sombra(g, d); parte(3, '#fff'); g.restore(); parte(3, '#fff'); parte(0, INK)
    g.strokeStyle = 'rgba(255,255,255,.62)'; g.lineWidth = 0.9
    for (let i = 0; i < 3; i++) { const x = (tips[i][0] + tips[i + 1][0]) / 2, y = Math.max(tips[i][1], tips[i + 1][1]) + 1.7; g.beginPath(); g.moveTo(x, y); g.lineTo(x, Math.max(y + 0.1, 15)); g.stroke() }
  }
  const lienzo = (d, fn) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = S * d
    const g = cv.getContext('2d', { willReadFrequently: true }); g.scale(d, d); g.translate(X, Y); fn(g, d); return cv
  }
  const figuras = { flecha: (g, d) => flecha(g, d, INK), gris: (g, d) => flecha(g, d, GRIS) }
  for (const k of Object.keys(POSE)) figuras[k] = (g, d) => mano(g, d, POSE[k])
  const out = {}
  for (const [k, fn] of Object.entries(figuras)) {
    // Recorte: el mismo en las dos escalas; la punta siempre queda adentro.
    let l = X, t = Y, r = X + 1, b = Y + 1
    const px = lienzo(1, fn).getContext('2d').getImageData(0, 0, S, S).data
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (px[(y * S + x) * 4 + 3] > 2) { l = Math.min(l, x); t = Math.min(t, y); r = Math.max(r, x + 1); b = Math.max(b, y + 1) }
    out[k] = [1, 2].map((d) => {
      const c = document.createElement('canvas'); c.width = (r - l) * d; c.height = (b - t) * d
      c.getContext('2d').drawImage(lienzo(d, fn), -l * d, -t * d); return c.toDataURL('image/png').split(',')[1]
    }).concat(X - l, Y - t, r - l, b - t)
  }
  return out
}

const nav = await chromium.launch()
const fotos = await (await nav.newPage()).evaluate(dibujar)
await nav.close()
const texto = readFileSync(DESTINO, 'utf8')
const cuerpo = Object.entries(fotos).map(([k, [a, b, x, y]]) => `    ${k}: ['${a}', '${b}', ${x}, ${y}]`).join(',\n')
const nuevo = texto.replace(/(\/\* <fotos> \*\/)[\s\S]*?(\/\* <\/fotos> \*\/)/, (_, a, b) => `${a}\n${cuerpo}\n    ${b}`)
if (nuevo === texto && !texto.includes(cuerpo)) throw new Error('No encontré las marcas <fotos> en alas-cursor.js')
writeFileSync(DESTINO, nuevo)
for (const [k, [a, b, x, y, w, h]] of Object.entries(fotos)) console.log(k, `${w}×${h} px, punta ${x},${y}, ${Math.round((a.length + b.length) * 0.75)} bytes`)
