// Modo noche de Productividad / OTIF: genera noche.css a partir de style.css.
//
// Uso:  node tools/generar-noche.mjs        (desde apps/productividad-picking)
//
// La lógica está en shared/noche/generar-noche.mjs; acá va solo lo propio del módulo.
// Después de cambiar style.css, volver a correr este script.
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { generarNoche, NIGHT } from '../../../shared/noche/generar-noche.mjs'

generarNoche({
  root: join(dirname(fileURLToPath(import.meta.url)), '..'),
  nombre: 'Productividad / OTIF',
  // Clases que de día solo aparecen sobre fondo azul oscuro (barra lateral, tarjetas azules,
  // medidores). Lo blanco que llevan adentro tiene que seguir blanco. Lista medida recorriendo
  // las 8 vistas del módulo de día: si se agrega una tarjeta azul nueva, sumar su clase acá.
  zonaOscura: `alt bg btn--primary dest det-kpi det-kpis dk-bar dk-h dk-ico evo evo-ch2 evo-f evo-h
    evo-lbls evo-m evo-svg evo-x fg mk mm-cur mm-k mm-k__i mz3 mz3-bar mz3-f mz3-h nav-btn nav-btn--upload
    nav-btn__ico nav-btn__lbl opc-btn__n ot-blue ot-foot ot-gauge ot-gauge__c ot-gauge__l ot-gauge__v
    ot-hero__body ot-lbl ot-st ot-tile__go pf-meta pf-meta__body pf-meta__hoy pf-meta__r pf-ring pf-ring__c
    pf-z__ico rp-cfg rt-go seg3__pill sidebar sidebar__bottom sidebar__logo sidebar__nav sidebar__user
    sidebar__user-ico sidebar__user-role sidebar__user-txt st-meta st-warn zn-big zn-cap zn-card zn-card--z
    zn-chips zn-dl-all zn-int zn-meter zn-tag`,
  // Contenedores azules: adentro las variables del módulo vuelven a su valor de día.
  contenedores: 'alt det-kpis evo mm-k ot-blue pf-meta sidebar st-warn zn-cap zn-card zn-int',
  ajustes: `/* Mapa: el punteado de los departamentos sin datos (pattern con colores en el SVG) */
${NIGHT} #pmDots rect { fill: #102033; }
${NIGHT} #pmDots circle { fill: #2b4866; }`,
})
