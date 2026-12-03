// Copia Horas FOX y Vacaciones a este repo SIN datos personales.
// Los datos viven en Supabase (tabla modulo_estado) y la página contenedora
// los carga al abrir; las copias publicadas arrancan vacías.
//
// Uso:  node tools/publicar.mjs "<carpeta Horas FOX>" "<calendario-vacaciones.html>"
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const [foxDir, vacFile] = process.argv.slice(2);
if (!foxDir || !vacFile) { console.error('Uso: node tools/publicar.mjs "<carpeta Horas FOX>" "<calendario-vacaciones.html>"'); process.exit(1); }

const once = (s, a, b, what) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(`${what}: se esperaba 1 coincidencia y hay ${n}`); return s.replace(a, () => b); };

// Aviso a la página contenedora cada vez que la app guarda (no cambia la lógica de la app):
// envuelve setItem del localStorage de ESTE documento y le pasa la clave y el valor al padre.
const SYNC = '<script>/* ALAS · sincronización con Supabase (la agrega tools/publicar.mjs) */' +
  '(function(){try{var P=window.parent;if(P===window||!P.__alasModSync)return;var pr=Storage.prototype,s=pr.setItem;' +
  'pr.setItem=function(k,v){s.call(this,k,v);if(this===window.localStorage){try{P.__alasModSync(String(k),String(v));}catch(e){}}};}catch(e){}})();</script>';
// Navegación del módulo DENTRO de la barra lateral de cada app (la página contenedora no tiene barra propia):
// arriba los dos módulos, una línea, las secciones de la app y abajo "Launcher" con el estado de guardado.
const NAV = `<style>/* ALAS · navegación del módulo (la agrega tools/publicar.mjs) */
.alas-mod.on{background:#fff!important;color:#0B5F8D!important;box-shadow:0 2px 8px rgba(0,0,0,.14)}
.alas-mod.on:hover{background:#fff!important}
.alas-div{height:1px;margin:2px 8px;background:rgba(255,255,255,.18);flex:none}
.alas-back{position:relative}
.alas-dot{position:absolute;left:30px;top:10px;width:9px;height:9px;border-radius:50%;background:#94a3b8;box-shadow:0 0 0 2px #0a5885}
.alas-back.ok .alas-dot{background:#22c55e}.alas-back.busy .alas-dot{background:#f59e0b;animation:alasP 1s infinite}.alas-back.err .alas-dot{background:#ef4444}
.alas-back .tooltip small{display:block;font-size:11px;font-weight:500;opacity:.75;margin-top:1px}
.alas-back .tooltip{line-height:1.15;text-align:left}
@keyframes alasP{50%{opacity:.35}}
@media (max-width:760px){.alas-div{width:1px;height:30px;margin:auto 0}.alas-dot{left:auto;right:6px;top:6px}}
</style>
<script>/* ALAS · navegación del módulo (la agrega tools/publicar.mjs) */
(function(){try{var P=window.parent;if(P===window||!P.__alasModOpen)return;
var me=/\\/fox\\//.test(location.pathname)?'fox':'vacaciones';
var box=document.querySelector('.sidebar-icons');if(!box)return;
var I={vacaciones:'<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
fox:'<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
back:'<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M11 15l-3-3m0 0l3-3m-3 3h8M3 12a9 9 0 1118 0 9 9 0 01-18 0z"/></svg>'};
function btn(cls,ico,txt,fn){var b=document.createElement('button');b.type='button';b.className='sidebar-icon '+cls;b.setAttribute('aria-label',txt);b.innerHTML=ico+'<span class="tooltip">'+txt+'</span>';b.onclick=fn;return b;}
var first=box.querySelector('.sidebar-icon');
[['vacaciones','Vacaciones'],['fox','Estibadores FOX']].forEach(function(m){
  var b=btn('alas-mod'+(m[0]===me?' on':''),I[m[0]],m[1],function(){if(m[0]!==me)P.__alasModOpen(m[0]);});
  if(m[0]===me)b.setAttribute('aria-current','page');box.insertBefore(b,first);});
var d=document.createElement('div');d.className='alas-div';box.insertBefore(d,first);
var old=document.getElementById('btnBack');if(old)old.remove();
var back=btn('alas-back',I.back+'<i class="alas-dot"></i>','Launcher',function(){P.__alasModBack();});
back.querySelector('.tooltip').appendChild(document.createElement('small'));box.appendChild(back);
window.__alasModPaint=function(s){back.classList.remove('ok','busy','err','empty');back.classList.add(s.cls);var m=back.querySelector('small');m.textContent=s.text;if(s.user){m.appendChild(document.createElement('br'));m.appendChild(document.createTextNode(s.user));}back.title='Volver al launcher';};
window.__alasModPaint(P.__alasModState(me));
}catch(e){}})();</script>`;
const inject = (html, what) => once(once(html, '<head>', '<head>\n' + SYNC, what), '</body>', NAV + '\n</body>', what + ' (body)');

// ── Horas FOX: sin la lista de operarios de ejemplo (nombres y C.I.) ──
let fox = readFileSync(join(foxDir, 'index.html'), 'utf8');
fox = fox.replace(/const PEOPLE=\[[\s\S]*?\n\];/, m => { if (!/name:/.test(m)) throw new Error('FOX: PEOPLE no reconocido'); return 'const PEOPLE=[]; /* publicado: los operarios vienen de Supabase */'; });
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

console.log('fox/index.html', (fox.length / 1024).toFixed(0) + ' KB · vacaciones/index.html', (vac.length / 1024).toFixed(0) + ' KB · sin datos personales');
