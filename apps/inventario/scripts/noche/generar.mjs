// Genera los noche-*.css de las apps embebidas (Acuses e Inventario, en public/) a partir de
// sus hojas de día. Uso:  node scripts/noche/generar.mjs      (desde apps/inventario)
// Después de cambiar una de esas hojas, volver a correrlo. La app React no lo necesita: su
// modo noche lo arma el plugin de PostCSS en cada build.
import { readFileSync, writeFileSync } from 'node:fs'
import { HOJAS, MEDIDO, claveDe, nocheDeCss, salidaDe } from './config.mjs'

for (const h of HOJAS) {
  const m = MEDIDO[claveDe(h.css)] || {}
  const r = nocheDeCss(readFileSync(h.css, 'utf8'), { saltar: m.saltar || [], contenedores: m.contenedores || [], base: !!h.base, sustituirVars: true })
  const out = `/* ${salidaDe(h.css).split('/').pop()}: modo noche de ${claveDe(h.css)}. GENERADO por scripts/noche/generar.mjs
   (apps/inventario): no editar a mano. Solo vale con <html data-alas-theme="night">. */
${r.css}`
  writeFileSync(salidaDe(h.css), out)
  console.log(salidaDe(h.css), '·', r.reglas, 'reglas ·', (out.length / 1024).toFixed(0), 'KB')
  if (r.faltan.length) console.log(`  aviso: ${r.faltan.length} selectores medidos ya no están en ${claveDe(h.css)} (volver a medir)`)
}
