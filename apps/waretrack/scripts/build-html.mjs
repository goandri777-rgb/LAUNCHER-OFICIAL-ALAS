/* WARETRACK en UN solo archivo HTML (se abre con doble clic, sin servidor): npm run build:html [salida.html]
 * Compila aparte (no toca dist/) y mete adentro el JS, el CSS, la pantalla de carga, el logo y los modelos GLB. */
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)); const out = resolve(process.argv[2] ?? join(root, 'WARETRACK-ALAS.html'));
const pub = f => join(root, 'public', f); const uri = (f, mime) => `data:${mime};base64,${readFileSync(pub(f)).toString('base64')}`;
/** reemplazo exacto: si el código cambió y no aparece una sola vez, corta en lugar de generar un archivo roto */
const swap = (s, a, b, what) => { if (s.split(a).length !== 2) throw new Error(`build:html: no se encontró una sola vez ${what}`); return s.replace(a, () => b); };
const logo = uri('logo-alas.png', 'image/png');
const glb = Object.fromEntries(readdirSync(pub('models/polyfork')).filter(f => f.endsWith('.glb')).map(f => [f.slice(0, -4), uri(`models/polyfork/${f}`, 'model/gltf-binary')]));
const inlineAssets = { name: 'wt-inline-assets', enforce: 'pre', transform(code, id) {
  if (id.endsWith('/scene/polyfork.tsx')) return { code: swap(code, '`${import.meta.env.BASE_URL}models/polyfork/${name}.glb`', `(${JSON.stringify(glb)} as Record<string, string>)[name]`, 'la ruta de los modelos'), map: null };
  if (id.endsWith('/scene/textures.ts')) return { code: swap(code, '`${import.meta.env.BASE_URL}logo-alas.png`', JSON.stringify(logo), 'la ruta del logo'), map: null };
} };

// HTML suelto: se abre sin sesión del launcher (src/data/alasSso.ts) y sin alas-client.js, que se saca más abajo.
process.env.VITE_WT_STANDALONE = '1';
const dir = mkdtempSync(join(tmpdir(), 'wt-html-'));
try {
  await build({ root, configFile: false, logLevel: 'warn', plugins: [inlineAssets, react()], build: { outDir: dir, emptyOutDir: true, copyPublicDir: false, chunkSizeWarningLimit: 9000, rollupOptions: { output: { inlineDynamicImports: true } } } });
  const files = readdirSync(join(dir, 'assets')); const js = files.filter(f => f.endsWith('.js')), css = files.filter(f => f.endsWith('.css'));
  if (js.length !== 1 || css.length !== 1) throw new Error(`build:html: se esperaba un JS y un CSS, hay ${files.join(', ')}`);
  const safe = s => s.replace(/<\/script/gi, '<\\/script');
  let html = readFileSync(join(dir, 'index.html'), 'utf8');
  html = html.replace(/\s*<link rel="preload" href="[^"]*logo-alas\.png"[^>]*>/, '');
  // sin pedidos a la API: si el <script> de alas-client.js cambió y no se encuentra, corta en vez de dejarlo adentro
  const cli = /\s*<script src="[^"]*\/client\/alas-client\.js"[^>]*><\/script>/g;
  if ((html.match(cli) || []).length !== 1) throw new Error('build:html: no se encontró una sola vez alas-client.js en index.html');
  html = html.replace(cli, '');
  html = html.replace(/<link rel="stylesheet" href="[^"]*alas-loader\.css"[^>]*>/, () => `<style>${readFileSync(pub('alas-loader.css'), 'utf8')}</style>`);
  html = html.replace(/<script src="[^"]*alas-loader\.js"([^>]*)><\/script>/, (_, attrs) => `<script${attrs}>${safe(readFileSync(pub('alas-loader.js'), 'utf8'))}</script>`);
  html = html.replace(/<link rel="stylesheet"[^>]*href="[^"]*assets\/[^"]*\.css"[^>]*>/, () => `<style>${readFileSync(join(dir, 'assets', css[0]), 'utf8')}</style>`);
  html = html.replace(/<script type="module"[^>]*src="[^"]*assets\/[^"]*\.js"[^>]*><\/script>/, () => `<script type="module">${safe(readFileSync(join(dir, 'assets', js[0]), 'utf8'))}</script>`);
  const left = html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, '').match(/(?:src|href)="(?!https?:|data:|#)[^"]+"/g); if (left) throw new Error(`build:html: quedaron archivos sueltos: ${left.join(', ')}`);
  writeFileSync(out, html); console.log(`${out} · ${(html.length / 1048576).toFixed(2)} MB`);
} finally { rmSync(dir, { recursive: true, force: true }); }
