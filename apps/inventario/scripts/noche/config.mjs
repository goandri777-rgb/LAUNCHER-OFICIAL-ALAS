// Modo noche de Inventario: configuración común del plugin de PostCSS (app React) y del
// generador de las apps embebidas (Acuses e Inventario, en public/).
//
// El modo noche lo prende el launcher: alas-client pone <html data-alas-theme="night"> en la
// app React, y src/lib/temaFrames.ts lo copia a las apps embebidas (iframes del mismo origen).
// La lógica de colores está en shared/noche/generar-noche.mjs.
import { existsSync, readFileSync } from 'node:fs'

export { nocheDeCss, NIGHT } from '../../../../shared/noche/generar-noche.mjs'

// Reglas que quedan como de día porque sus elementos están siempre sobre fondo azul, y los
// contenedores azules. Se mide de día recorriendo las pantallas con datos de ejemplo; la clave
// es el nombre del archivo CSS. Si se agrega una tarjeta azul nueva, sumar su selector acá.
const MEDIDO_URL = new URL('./medido.json', import.meta.url)
export const MEDIDO = existsSync(MEDIDO_URL) ? JSON.parse(readFileSync(MEDIDO_URL, 'utf8')) : {}

// Tokens de la app React (src/index.css): Tailwind los usa como "R G B".
export const TOKENS_NOCHE = {
  '--surface': '15 29 43', '--surface-2': '10 22 34', '--surface-3': '19 36 58',
  '--border': '31 51 71', '--border-strong': '42 65 89',
  '--ink': '230 238 247', '--ink-2': '182 196 212', '--ink-3': '131 151 171',
  // azul de marca un poco más claro: de noche también se usa como texto
  '--brand': '30 128 186', '--brand-soft': '18 49 80',
}

// Hojas de las apps embebidas: cada una tiene su noche-*.css al lado (lo enlaza su .html).
// base: bloque con el fondo de la página (una vez por página).
export const HOJAS = [
  { css: 'public/acuse/css/alas-theme.css', base: true },
  { css: 'public/acuse/css/dashboard-acuses.css', base: true },
  { css: 'public/acuse/css/date-picker-pro.css' },
  { css: 'public/inventario-app/style.css', base: true },
  { css: 'public/inventario-app/calendario-inventarios.css' },
]
export const salidaDe = (css) => css.replace(/([^/]+)\.css$/, 'noche-$1.css')
export const claveDe = (css) => css.split('/').pop()
