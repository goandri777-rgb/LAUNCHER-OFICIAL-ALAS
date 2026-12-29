// Modo noche de Control de facturas: genera noche.css a partir de style.css.
//
// Uso:  node tools/generar-noche.mjs        (desde apps/control-facturas)
//
// La lógica está en shared/noche/generar-noche.mjs; acá va solo lo propio del módulo.
// Las reglas que quedan como de día (las que están sobre tarjetas azules) están en
// tools/noche-medido.json. Después de cambiar style.css, volver a correr este script.
import { readFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { generarNoche, NIGHT } from '../../../shared/noche/generar-noche.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
const medido = JSON.parse(readFileSync(join(AQUI, 'noche-medido.json'), 'utf8'))

generarNoche({
  root: join(AQUI, '..'),
  nombre: 'Control de facturas',
  saltar: medido.saltar,
  contenedores: medido.contenedores,
  // De noche la hora elegida (y el día elegido) resalta por clara, no por oscura.
  ajustes: `
html[data-alas-theme="night"] .tbd .ph-tr { color: #5FAEEF }
html[data-alas-theme="night"] .tbd :is(.ph-c.on .ph-b i,.ph-ds button.on u) { background: #A9D8FB }
`,
})
