/* Texturas procedurales (canvas) — sin descargas externas. Se crean una sola vez y se reutilizan.
 * Pavimento, hormigón, techo de chapa, madera de pallets, cartón y la gráfica ALAS de los remolques. */
import * as THREE from 'three';

const cache = new Map<string, THREE.Texture>();
function make(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat?: [number, number], srgb = true) {
  if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  cache.set(key, t); return t;
}
function noise(g: CanvasRenderingContext2D, w: number, h: number, n: number, a: number, light = false) {
  let s = 1234567; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) { const v = light ? 255 : Math.floor(R() * 90); g.fillStyle = `rgba(${v},${v},${v},${R() * a})`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
}

export const asphaltTex = (rx: number, ry: number) => make(`asphalt${rx}x${ry}`, 256, 256, (g, w, h) => { g.fillStyle = '#C9D0DA'; g.fillRect(0, 0, w, h); noise(g, w, h, 5200, 0.22); noise(g, w, h, 1500, 0.35, true); }, [rx, ry]);
export const concreteTex = (rx: number, ry: number) => make(`concrete${rx}x${ry}`, 256, 256, (g, w, h) => {
  g.fillStyle = '#E9EDF2'; g.fillRect(0, 0, w, h); noise(g, w, h, 2600, 0.08);
  g.strokeStyle = 'rgba(120,135,155,.22)'; g.lineWidth = 2; g.strokeRect(0, 0, w, h);
}, [rx, ry]);
export const floorTex = (rx: number, ry: number) => make(`floor${rx}x${ry}`, 256, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#EEF1F5'); gr.addColorStop(1, '#E3E8EE'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  noise(g, w, h, 1800, 0.06); g.strokeStyle = 'rgba(140,155,175,.25)'; g.lineWidth = 1.5; g.strokeRect(0.5, 0.5, w - 1, h - 1);
}, [rx, ry]);
/** Chapa trapezoidal azul: franjas claras/oscuras alternadas. */
export const roofTex = (rx: number) => make(`roof${rx}`, 128, 64, (g, w, h) => {
  for (let x = 0; x < w; x++) { const k = (Math.sin((x / w) * Math.PI * 2 * 4) + 1) / 2; const l = 46 + k * 14; g.fillStyle = `hsl(224,78%,${l}%)`; g.fillRect(x, 0, 1, h); }
  noise(g, w, h, 300, 0.05, true);
}, [rx, 1]);
export const wallTex = (rx: number) => make(`wall${rx}`, 128, 128, (g, w, h) => {
  g.fillStyle = '#F3F5F9'; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 16) { g.fillStyle = 'rgba(150,165,185,.20)'; g.fillRect(x, 0, 2, h); g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(x + 2, 0, 1, h); }
}, [rx, 1]);
export const doorTex = () => make('door', 64, 128, (g, w, h) => {
  g.fillStyle = '#C3CBD6'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 10) { g.fillStyle = 'rgba(90,105,125,.35)'; g.fillRect(0, y, w, 2); g.fillStyle = 'rgba(255,255,255,.45)'; g.fillRect(0, y + 2, w, 1); }
});
export const woodTex = () => make('wood', 128, 64, (g, w, h) => {
  g.fillStyle = '#B78A57'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 16) { g.fillStyle = 'rgba(80,50,20,.35)'; g.fillRect(0, y, w, 2); }
  for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(120,80,40,${0.1 + Math.random() * 0.15})`; g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.bezierCurveTo(w / 3, y + 3, (2 * w) / 3, y - 3, w, y); g.stroke(); }
});
/** Caja de cartón con cinta: el color de cada instancia la tiñe (estado del inventario). */
export const cartonTex = () => make('carton', 128, 128, (g, w, h) => {
  g.fillStyle = '#F1E3CC'; g.fillRect(0, 0, w, h); noise(g, w, h, 900, 0.05);
  g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(w / 2 - 9, 0, 18, h);
  g.strokeStyle = 'rgba(110,80,45,.35)'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, w - 3, h - 3); g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.lineWidth = 1.5; g.stroke();
});
/** Mancha suave para sombras de contacto (oclusión falsa bajo objetos). */
export const blobTex = () => make('blob', 128, 128, (g, w, h) => {
  const r = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(15,25,45,.55)'); r.addColorStop(0.55, 'rgba(15,25,45,.22)'); r.addColorStop(1, 'rgba(15,25,45,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, h);
}, undefined, false);

/** Lado del remolque con la gráfica oficial ALAS (logo-alas.png) sobre blanco y franja azul. */
let logoImg: HTMLImageElement | null = null; const logoWaiters: (() => void)[] = [];
function loadLogo(cb: () => void) {
  if (logoImg?.complete && logoImg.naturalWidth) return cb();
  logoWaiters.push(cb); if (logoImg) return;
  logoImg = new Image(); logoImg.src = '/logo-alas.png'; logoImg.onload = () => logoWaiters.splice(0).forEach(f => f());
}
export function trailerTex(brand: 'alas' | 'third') {
  const key = 'trailer-' + brand; if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const g = c.getContext('2d')!;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; cache.set(key, t);
  const paint = () => {
    const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#FFFFFF'); gr.addColorStop(1, '#EEF2F7'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 256);
    g.fillStyle = 'rgba(160,175,195,.35)'; for (let x = 0; x < 1024; x += 64) g.fillRect(x, 0, 2, 256);
    if (brand === 'alas') {
      g.fillStyle = '#1F5FD1'; g.fillRect(0, 206, 1024, 26); g.fillStyle = '#9CA3AF'; g.fillRect(0, 232, 1024, 6);
      if (logoImg?.naturalWidth) { const lw = 560, lh = lw * (logoImg.naturalHeight / logoImg.naturalWidth); g.drawImage(logoImg, 70, 104 - lh / 2, lw, lh); }
      g.fillStyle = '#334155'; g.font = '600 30px Inter, Arial'; g.fillText('Logística · Distribución', 690, 118);
    } else { g.fillStyle = '#0F172A'; g.fillRect(0, 210, 1024, 18); g.fillStyle = '#475569'; g.font = '700 54px Inter, Arial'; g.fillText('TRANSPORTE TERCERIZADO', 90, 130); }
    t.needsUpdate = true;
  };
  paint(); if (brand === 'alas') loadLogo(paint);
  return t;
}
/** Logo ALAS para el disco del techo. */
export function roofLogoTex() {
  const key = 'roofLogo'; if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d')!;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; cache.set(key, t);
  const paint = () => {
    g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(256, 256, 256, 0, Math.PI * 2); g.fill();
    if (logoImg?.naturalWidth) { // solo el triángulo (parte izquierda del logo)
      const sw = logoImg.naturalHeight * 1.05; g.drawImage(logoImg, 0, 0, sw, logoImg.naturalHeight, 106, 116, 300, 300 * (logoImg.naturalHeight / sw));
    }
    t.needsUpdate = true;
  };
  paint(); loadLogo(paint); return t;
}
