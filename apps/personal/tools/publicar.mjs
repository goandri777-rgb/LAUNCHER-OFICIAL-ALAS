// Copia las apps del Módulo Personal a este repo SIN datos personales.
// Los datos viven en alas-api (base D1 alas-personal: tabla modulo_estado y tablas bg_*)
// y la página contenedora los carga al abrir; las copias publicadas arrancan vacías.
//
// Uso:  node tools/publicar.mjs "<carpeta Horas FOX>" "<calendario-vacaciones.html>" "<carpeta Horarios>"
//       node tools/publicar.mjs bg          → solo Estibadores BG (fuente: fuentes/estibadores-bg/index.html)
//       node tools/publicar.mjs reinyectar  → BG desde su fuente + vuelve a aplicar los bloques ALAS
//                                             (sincronización y navegación) a las copias ya publicadas
//                                             de FOX, Vacaciones y Horarios, sin necesitar sus fuentes.
//       En el monorepo: Horas FOX = apps/horas-fox, Horarios = apps/horarios.
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const reinyectar = args.length === 1 && args[0] === 'reinyectar';
const soloBG = args.length === 1 && (args[0] === 'bg' || reinyectar);
const [foxDir, vacFile, horDir] = soloBG ? [] : args;
if (!soloBG && (!foxDir || !vacFile || !horDir)) { console.error('Uso: node tools/publicar.mjs "<carpeta Horas FOX>" "<calendario-vacaciones.html>" "<carpeta Horarios>"\n     node tools/publicar.mjs bg\n     node tools/publicar.mjs reinyectar'); process.exit(1); }

const once = (s, a, b, what) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(`${what}: se esperaba 1 coincidencia y hay ${n}`); return s.replace(a, () => b); };

// Aviso a la página contenedora cada vez que la app guarda (no cambia la lógica de la app):
// envuelve setItem del localStorage de ESTE documento y le pasa la clave y el valor al padre.
const SYNC = '<script>/* ALAS · sincronización con el servidor (la agrega tools/publicar.mjs) */' +
  '(function(){try{var P=window.parent;if(P===window||!P.__alasModSync)return;var pr=Storage.prototype,s=pr.setItem;' +
  'pr.setItem=function(k,v){s.call(this,k,v);if(this===window.localStorage){try{P.__alasModSync(String(k),String(v));}catch(e){}}};}catch(e){}})();</script>';
// Navegación del módulo dentro de cada app; el cambio entre proyectos queda en las pestañas del Launcher.
const NAV = `<style>/* ALAS · navegación del módulo (la agrega tools/publicar.mjs) */
.alas-mod.on{background:#fff!important;color:#0B5F8D!important;box-shadow:0 2px 8px rgba(0,0,0,.14)}
.alas-mod.on:hover{background:#fff!important}
.alas-div{height:1px;margin:2px 8px;background:rgba(255,255,255,.18);flex:none}
/* La barra lateral queda solo con los módulos; las secciones pasan a filtros centrados arriba. */
.sidebar-icon[data-view],.sidebar-icon[data-sb],#sbInd{display:none!important}
.alas-seg{display:flex;width:max-content;max-width:100%;border:1px solid #d6e3ef;border-radius:12px;background:#fff;box-shadow:0 2px 10px rgba(15,36,64,.06);overflow:hidden}
.alas-seg button{display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 20px;font:700 13px/1 inherit;font-family:inherit;color:#475569;background:none;border:0;border-left:1px solid #e4ecf3;cursor:pointer;transition:background .2s,color .2s}
.alas-seg button:first-child{border-left:0}
.alas-seg button svg{width:17px;height:17px;stroke-width:2}
.alas-seg button:hover{background:#f1f6fb;color:#0B5F8D}
.alas-seg button.on{background:linear-gradient(135deg,#1478b8,#0B5F8D);color:#fff}
.top-in.alas-has-seg{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:16px}
.top-in.alas-has-seg>.top-actions{justify-self:end}
.alas-segw{display:flex;justify-content:center}
@media (max-width:1439px){.top-in.alas-has-seg{display:flex;flex-wrap:wrap;justify-content:space-between}.alas-segw{order:3;flex-basis:100%;margin-top:4px}}
.alas-cfg.on{border-color:#9cc3df!important;color:#0B5F8D!important;background:#eef5fb!important}
.alas-cfg:focus:not(:focus-visible){outline:none;box-shadow:none}
/* Botones del encabezado: misma altura y tamaño de letra */
.top-actions>.btn{height:40px;min-height:40px;padding:0 16px;font-size:13px;border-radius:12px;display:inline-flex;align-items:center;gap:8px}
.top-actions>.btn svg{width:16px;height:16px}
.top-actions>.btn{transform:none!important;opacity:1!important}
@media (max-width:760px){.alas-seg{overflow-x:auto}.alas-seg button{padding:0 12px;white-space:nowrap}}
</style>
<link rel="stylesheet" href="../movil.css">
<script>/* ALAS · navegación del módulo (la agrega tools/publicar.mjs) */
(function(){try{var P=window.parent;if(P===window||!P.__alasModOpen)return;
var me=/\\/fox\\//.test(location.pathname)?'fox':/\\/horarios\\//.test(location.pathname)?'horarios':/\\/bg\\//.test(location.pathname)?'bg':'vacaciones';
var apps=P.__alasModApps?P.__alasModApps():['vacaciones','fox'];
var box=document.querySelector('.sidebar-icons');if(!box)return;
var I={vacaciones:'<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
fox:'<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
bg:'<svg fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9.5a4.5 4.5 0 019 0M3.5 9.5h12M9.5 5v2"/><path d="M6.2 9.5v.8a3.3 3.3 0 006.6 0v-.8"/><path d="M2.5 21v-.6A5.4 5.4 0 017.9 15h3.2a5.4 5.4 0 015.4 5.4v.6"/><path d="M16.4 7.6a2.6 2.6 0 015.2 0M16.2 7.6h6.1M17.4 7.6v.5a1.6 1.6 0 003.2 0v-.5M18.9 12.3h.3a3.3 3.3 0 013.3 3.3v.9"/></svg>',
horarios:'<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M12 14v3l2 1"/></svg>',
back:'<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M11 15l-3-3m0 0l3-3m-3 3h8M3 12a9 9 0 1118 0 9 9 0 01-18 0z"/></svg>'};
function btn(cls,ico,txt,fn){var b=document.createElement('button');b.type='button';b.className='sidebar-icon '+cls;b.setAttribute('aria-label',txt);b.innerHTML=ico+'<span class="tooltip">'+txt+'</span>';b.onclick=fn;return b;}
var first=box.querySelector('.sidebar-icon');
[['vacaciones','Vacaciones'],['fox','Estibadores FOX'],['bg','Estibadores BG'],['horarios','Horarios Fábrica']].filter(function(m){return apps.indexOf(m[0])>=0;}).forEach(function(m){
  var b=btn('alas-mod'+(m[0]===me?' on':''),I[m[0]],m[1],function(){if(m[0]!==me)P.__alasModOpen(m[0]);});
  if(m[0]===me)b.setAttribute('aria-current','page');box.insertBefore(b,first);});
/* Secciones de la app: los botones originales quedan ocultos y los nuevos los "presionan" (la lógica de la app no cambia). */
var cfgO=document.querySelector('.sidebar-icon[data-view="config"]'),acts=document.querySelector('.top-actions');
var cfg=null;
if(me==='vacaciones'&&cfgO&&acts){cfg=document.createElement('button');cfg.type='button';cfg.className='btn btn--secondary btn--sm alas-cfg';
  cfg.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/></svg><span>Configuración</span>';
  cfg.onclick=function(){cfgO.click();};acts.insertBefore(cfg,acts.firstChild);}
var seg=null,secs=[].slice.call(document.querySelectorAll('.sidebar-icon[data-view]')).filter(function(o){return me!=='vacaciones'||o!==cfgO;});
if(me!=='vacaciones'&&secs.length){var top=document.querySelector('.top-in');seg=document.createElement('nav');seg.className='alas-seg';seg.setAttribute('aria-label','Secciones');
  secs.forEach(function(o){var b=document.createElement('button');b.type='button';b.dataset.v=o.dataset.view;b.innerHTML=o.querySelector('svg').outerHTML+(o.querySelector('.tooltip')||o).textContent.trim();b.onclick=function(){o.click();};seg.appendChild(b);});
  var w=document.createElement('div');w.className='alas-segw';w.appendChild(seg);top.classList.add('alas-has-seg');top.insertBefore(w,top.children[1]||null);}
function mark(){var inCfg=cfgO&&cfgO.classList.contains('active');if(cfg)cfg.classList.toggle('on',!!inCfg);
  if(seg)[].forEach.call(seg.children,function(b){var o=secs.filter(function(x){return x.dataset.view===b.dataset.v;})[0];b.classList.toggle('on',!!o&&o.classList.contains('active'));});}
new MutationObserver(mark).observe(box,{subtree:true,attributes:true,attributeFilter:['class']});mark();
}catch(e){}})();</script>
<script src="../movil.js"></script>
<script src="../alas-vista.js"></script>
<script>/* ALAS · movimiento entre secciones (la agrega tools/publicar.mjs) */
/* ALAS Motion Kit: la sección nueva entra desde el lado del botón tocado. Se SUMA
   (composite:'add') a la animación propia de la app, que no se toca. Sin el kit, nada cambia. */
(function(){try{var K=window.ALASVista;if(!K)return;var V=[].slice.call(document.querySelectorAll('section.view'));if(V.length<2)return;
var dir=0,cuando=0;
document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-view],[data-v]');if(!b||!b.parentNode)return;
  var her=[].slice.call(b.parentNode.children).filter(function(x){return x.hasAttribute('data-view')||x.hasAttribute('data-v');});
  var act=her.filter(function(x){return x.classList.contains('on')||x.classList.contains('active');})[0];
  var i=her.indexOf(act),j=her.indexOf(b);dir=(i<0||j<0||i===j)?0:(j>i?1:-1);cuando=Date.now();},true);
var quieto=function(){try{return matchMedia('(prefers-reduced-motion: reduce)').matches;}catch(e){return false;}};
var mo=new MutationObserver(function(ms){ms.forEach(function(m){var el=m.target;
  if(!el.classList.contains('on')||/(^|\\s)on(\\s|$)/.test(m.oldValue||'')||!dir||Date.now()-cuando>900||quieto()||typeof el.animate!=='function')return;
  try{el.animate([{transform:'translate3d('+(dir*K.T.LADO_APARTADO)+'px,0,0)'},{transform:'translate3d(0,0,0)'}],{duration:K.T.ENTRADA,easing:K.T.EASE,composite:'add'});}catch(e){}
  dir=0;});});
V.forEach(function(s){mo.observe(s,{attributes:true,attributeFilter:['class'],attributeOldValue:true});});
}catch(e){}})();</script>`;
const inject = (html, what) => once(once(html, '<head>', '<head>\n' + SYNC, what), '</body>', NAV + '\n</body>', what + ' (body)');
// Saca los bloques que agregó inject() (de esta versión o de una anterior) para volver a aplicarlos.
const uninject = (html, what) => {
  const a = html.replace(/\n<script>\/\* ALAS · sincronización[^\n]*?<\/script>/, '');
  const b = a.replace(/<style>\/\* ALAS · navegación del módulo[\s\S]*?<\/script>\n(?=<\/body>)/, '');
  if (a === html || b === a) throw new Error(`${what}: no se encontraron los bloques ALAS para reemplazar`);
  return b;
};

// ── Estibadores BG: no trae datos embebidos (todo viene de las tablas bg_* vía alas-api /m/personal/bg) ──
let bg = readFileSync(join(ROOT, 'fuentes', 'estibadores-bg', 'index.html'), 'utf8');
if (/C\.I\.?\s*\d{6,}|cedula:\s*["']\d{5,}/.test(bg)) throw new Error('Estibadores BG: hay C.I. en el archivo');
bg = inject(bg, 'Estibadores BG');
mkdirSync(join(ROOT, 'bg'), { recursive: true });
writeFileSync(join(ROOT, 'bg', 'index.html'), bg);
copyFileSync(join(ROOT, 'logo-alas-s.a.png'), join(ROOT, 'bg', 'logo-alas-s.a.png'));
copyFileSync(join(ROOT, 'fuentes', 'estibadores-bg', 'logo-bg.svg'), join(ROOT, 'bg', 'logo-bg.svg'));
console.log('bg/index.html', (bg.length / 1024).toFixed(0) + ' KB');
if (reinyectar) {
  for (const app of ['fox', 'vacaciones', 'horarios']) {
    const file = join(ROOT, app, 'index.html');
    let html = uninject(readFileSync(file, 'utf8').replace(/\r\n/g, '\n'), app);
    html = html.replace('/* publicado: los operarios vienen de Supabase */', '/* publicado: los operarios vienen del servidor */');
    if (/C\.I\.?\s*\d{6,}|ci:"\d{5,}"/.test(html)) throw new Error(`${app}: hay C.I. en el archivo`);
    html = inject(html, app);
    writeFileSync(file, html);
    console.log(`${app}/index.html`, (html.length / 1024).toFixed(0) + ' KB · bloques ALAS actualizados');
  }
}
if (soloBG) process.exit(0);

// ── Horas FOX: sin la lista de operarios de ejemplo (nombres y C.I.) ──
let fox = readFileSync(join(foxDir, 'index.html'), 'utf8');
fox = fox.replace(/const PEOPLE=\[[\s\S]*?\n\];/, m => { if (!/name:/.test(m)) throw new Error('FOX: PEOPLE no reconocido'); return 'const PEOPLE=[]; /* publicado: los operarios vienen del servidor */'; });
if (/C\.I\.?\s*\d{6,}|ci:"\d{5,}"/.test(fox)) throw new Error('FOX: todavía hay C.I. en el archivo');
fox = inject(fox, 'FOX');
mkdirSync(join(ROOT, 'fox'), { recursive: true });
writeFileSync(join(ROOT, 'fox', 'index.html'), fox);
copyFileSync(join(foxDir, 'logo-alas-s.a.png'), join(ROOT, 'fox', 'logo-alas-s.a.png'));

// ── Vacaciones: sin los datos de RRHH embebidos ──
let vac = readFileSync(vacFile, 'utf8');
vac = vac.replace(/(<script type="application\/json" id="base">)[\s\S]*?(<\/script>)/, (m, a, b) => a + '{"generado":"","people":[],"events":[]}' + b);
if (!vac.includes('id="base">{"generado":"","people":[],"events":[]}')) throw new Error('Vacaciones: no se encontró el bloque de datos');
vac = inject(vac, 'Vacaciones');
mkdirSync(join(ROOT, 'vacaciones'), { recursive: true });
writeFileSync(join(ROOT, 'vacaciones', 'index.html'), vac);

// ── Horarios (solo admin): la app no trae datos embebidos; vienen del servidor ──
let hor = readFileSync(join(horDir, 'index.html'), 'utf8');
if (/C\.I\.?\s*\d{6,}|ci:"\d{5,}"/.test(hor)) throw new Error('Horarios: hay C.I. en el archivo');
hor = inject(hor, 'Horarios');
mkdirSync(join(ROOT, 'horarios'), { recursive: true });
writeFileSync(join(ROOT, 'horarios', 'index.html'), hor);
copyFileSync(join(horDir, 'logo-alas-s.a.png'), join(ROOT, 'horarios', 'logo-alas-s.a.png'));

console.log('horarios/index.html', (hor.length / 1024).toFixed(0) + ' KB');
console.log('fox/index.html', (fox.length / 1024).toFixed(0) + ' KB · vacaciones/index.html', (vac.length / 1024).toFixed(0) + ' KB · sin datos personales');
