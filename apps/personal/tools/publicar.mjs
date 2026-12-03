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
const inject = (html, what) => once(html, '<head>', '<head>\n' + SYNC, what);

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
