/* Texturas procedurales (canvas) — sin descargas externas. Se crean una sola vez y se reutilizan.
 * Pavimento, hormigón, techo de chapa, madera de pallets, cartón y la gráfica ALAS de los remolques.
 *
 * Nitidez: las texturas se dibujan a 512 px o más (antes 64–128 px, se veían borrosas al acercar),
 * con mipmaps y filtrado anisotrópico para que el piso y el techo, vistos en ángulo, no se emborronen.
 * Los bordes (nervios de la chapa, juntas, cintas) se dibujan con valores enteros para que queden definidos. */
import * as THREE from 'three';

const cache = new Map<string, THREE.Texture>();
const ANISO = 8;
function tune(t: THREE.Texture, srgb = true) {
  t.anisotropy = ANISO; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
function make(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat?: [number, number], srgb = true) {
  if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; draw(g, w, h);
  const t = tune(new THREE.CanvasTexture(c), srgb);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  cache.set(key, t); return t;
}
/** Generador pseudoaleatorio con semilla: la misma textura sale igual siempre. */
function rng(seed: number) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
function noise(g: CanvasRenderingContext2D, w: number, h: number, n: number, a: number, light = false, seed = 1234567) {
  const R = rng(seed);
  for (let i = 0; i < n; i++) { const v = light ? 255 : Math.floor(R() * 90); g.fillStyle = `rgba(${v},${v},${v},${R() * a})`; g.fillRect(R() * w, R() * h, 1 + R() * 1.5, 1 + R() * 1.5); }
}
/** Manchas grandes y suaves (desgaste, humedad): rompen la repetición sin ensuciar. */
function blotches(g: CanvasRenderingContext2D, w: number, h: number, n: number, rgb: string, a: number, seed = 99) {
  const R = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = R() * w, y = R() * h, r = 20 + R() * w * 0.18; const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${rgb},${a * (0.4 + R() * 0.6)})`); gr.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
/** Chapa trapezoidal: cresta plana clara, flanco iluminado, valle y flanco en sombra (período = p px). */
function trapezoid(g: CanvasRenderingContext2D, w: number, h: number, p: number, crest: string, lit: string, valley: string, shade: string) {
  for (let x0 = 0; x0 < w; x0 += p) {
    const a = Math.round(p * 0.34), b = Math.round(p * 0.12), c = Math.round(p * 0.42);
    g.fillStyle = crest; g.fillRect(x0, 0, a, h);
    g.fillStyle = lit; g.fillRect(x0 + a, 0, b, h);
    g.fillStyle = valley; g.fillRect(x0 + a + b, 0, c, h);
    g.fillStyle = shade; g.fillRect(x0 + a + b + c, 0, p - a - b - c, h);
    g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x0, 0, 1, h); // filo de la cresta
  }
}

export const asphaltTex = (rx: number, ry: number) => make(`asphalt${rx}x${ry}`, 512, 512, (g, w, h) => {
  g.fillStyle = '#C5CCD7'; g.fillRect(0, 0, w, h);
  blotches(g, w, h, 10, '120,132,150', 0.12, 7);
  noise(g, w, h, 22000, 0.2, false, 11); noise(g, w, h, 6000, 0.35, true, 13);
}, [rx, ry]);
export const concreteTex = (rx: number, ry: number) => make(`concrete${rx}x${ry}`, 512, 512, (g, w, h) => {
  g.fillStyle = '#E8ECF1'; g.fillRect(0, 0, w, h);
  blotches(g, w, h, 8, '150,160,175', 0.10, 21);
  noise(g, w, h, 9000, 0.07, false, 23); noise(g, w, h, 2500, 0.25, true, 29);
  // juntas de corte (losas) y borde de losa
  g.fillStyle = 'rgba(105,118,138,.38)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h); g.fillRect(0, h / 2 - 1, w, 1); g.fillRect(w / 2 - 1, 0, 1, h);
  g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(0, 2, w, 1); g.fillRect(2, 0, 1, h);
}, [rx, ry]);
export const floorTex = (rx: number, ry: number) => make(`floor${rx}x${ry}`, 512, 512, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#EEF1F5'); gr.addColorStop(1, '#E4E9EF'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  blotches(g, w, h, 6, '170,180,195', 0.08, 31);
  noise(g, w, h, 6000, 0.05, false, 37);
  g.fillStyle = 'rgba(130,145,168,.32)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h);
}, [rx, ry]);
/** Chapa trapezoidal azul del techo. */
export const roofTex = (rx: number) => make(`roof${rx}`, 512, 128, (g, w, h) => {
  trapezoid(g, w, h, 128, 'hsl(208,70%,40%)', 'hsl(208,66%,48%)', 'hsl(208,74%,33%)', 'hsl(209,80%,26%)');
  noise(g, w, h, 1200, 0.05, true, 41);
}, [rx, 1]);
/** (heredada) Muro claro con nervios. */
export const wallTex = (rx: number) => make(`wall${rx}`, 512, 256, (g, w, h) => {
  trapezoid(g, w, h, 64, '#F5F7FA', '#FFFFFF', '#E6EBF1', '#D3DAE4');
}, [rx, 1]);
/** Portón seccional: paneles horizontales con canal, ventanas en el tercer panel y zócalo. */
export const doorTex = () => make('door', 256, 512, (g, w, h) => {
  g.fillStyle = '#C7CED9'; g.fillRect(0, 0, w, h);
  const n = 6, ph = h / n;
  for (let i = 0; i < n; i++) {
    const y = Math.round(i * ph);
    const gr = g.createLinearGradient(0, y, 0, y + ph); gr.addColorStop(0, '#D3D9E2'); gr.addColorStop(1, '#B9C2CF'); g.fillStyle = gr; g.fillRect(0, y, w, Math.ceil(ph));
    g.fillStyle = 'rgba(70,84,104,.55)'; g.fillRect(0, y, w, 3); g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(0, y + 3, w, 2);
    for (const k of [0.33, 0.66]) { g.fillStyle = 'rgba(90,104,124,.22)'; g.fillRect(0, Math.round(y + ph * k), w, 2); }
  }
  // ventanas
  const wy = Math.round(ph * 1 + ph * 0.25); for (let k = 0; k < 4; k++) { const x = Math.round(w * 0.08 + k * w * 0.225); g.fillStyle = '#2B3A52'; g.fillRect(x, wy, Math.round(w * 0.17), Math.round(ph * 0.45)); g.fillStyle = 'rgba(160,190,240,.45)'; g.fillRect(x + 3, wy + 3, Math.round(w * 0.07), Math.round(ph * 0.45) - 6); }
  g.fillStyle = '#2D3440'; g.fillRect(0, h - 10, w, 10);
});
/** Madera de pallet: tablas con veta, nudos y separación entre tablas. */
export const woodTex = () => make('wood', 512, 256, (g, w, h) => {
  const R = rng(53);
  const boards = 4, bh = h / boards;
  for (let b = 0; b < boards; b++) {
    const y = Math.round(b * bh); const tone = 52 + R() * 10;
    g.fillStyle = `hsl(31,${44 + R() * 8}%,${tone}%)`; g.fillRect(0, y, w, Math.ceil(bh));
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = `rgba(105,68,32,${0.12 + R() * 0.18})`; g.lineWidth = 1 + R() * 1.2; g.beginPath();
      const yy = y + 4 + R() * (bh - 8); g.moveTo(0, yy); g.bezierCurveTo(w / 3, yy + (R() - 0.5) * 8, (2 * w) / 3, yy + (R() - 0.5) * 8, w, yy); g.stroke();
    }
    if (R() > 0.4) { const x = R() * w, yy = y + bh * (0.3 + R() * 0.4); g.fillStyle = 'rgba(90,55,25,.55)'; g.beginPath(); g.ellipse(x, yy, 7 + R() * 5, 4 + R() * 2, 0, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = 'rgba(60,38,18,.65)'; g.fillRect(0, y, w, 3); g.fillStyle = 'rgba(255,235,205,.35)'; g.fillRect(0, y + 3, w, 1);
    // clavos
    for (const x of [18, w / 2, w - 18]) { g.fillStyle = '#5B5B5B'; g.beginPath(); g.arc(x, y + bh / 2, 2.4, 0, Math.PI * 2); g.fill(); }
  }
});
/** Caja de cartón: cinta, etiqueta con código de barras y flechas "este lado arriba".
 *  El color de cada instancia la tiñe (estado del inventario), por eso la base es clara. */
export const cartonTex = () => make('carton', 512, 512, (g, w, h) => {
  g.fillStyle = '#F2E4CD'; g.fillRect(0, 0, w, h); noise(g, w, h, 5000, 0.05, false, 61);
  // fibras corrugadas tenues
  for (let x = 0; x < w; x += 6) { g.fillStyle = 'rgba(150,115,70,.05)'; g.fillRect(x, 0, 2, h); }
  // cinta
  g.fillStyle = 'rgba(255,255,255,.62)'; g.fillRect(w / 2 - 34, 0, 68, h); g.fillStyle = 'rgba(140,110,70,.25)'; g.fillRect(w / 2 - 34, 0, 2, h); g.fillRect(w / 2 + 32, 0, 2, h);
  // etiqueta
  const lx = 46, ly = 300, lw = 160, lh = 120; g.fillStyle = '#FFFFFF'; g.fillRect(lx, ly, lw, lh); g.strokeStyle = 'rgba(60,60,60,.35)'; g.lineWidth = 2; g.strokeRect(lx, ly, lw, lh);
  g.fillStyle = '#1F2937'; g.fillRect(lx + 12, ly + 14, 90, 8); g.fillRect(lx + 12, ly + 30, 60, 6);
  const R = rng(67); let x = lx + 12; while (x < lx + lw - 12) { const bw = 1 + Math.floor(R() * 4); g.fillRect(x, ly + 52, bw, 54); x += bw + 1 + Math.floor(R() * 3); }
  // flechas "este lado arriba"
  g.fillStyle = 'rgba(40,40,40,.55)';
  for (const ax of [w - 150, w - 100]) { g.beginPath(); g.moveTo(ax, 70); g.lineTo(ax + 18, 98); g.lineTo(ax + 7, 98); g.lineTo(ax + 7, 130); g.lineTo(ax - 7, 130); g.lineTo(ax - 7, 98); g.lineTo(ax - 18, 98); g.closePath(); g.fill(); }
  g.fillRect(w - 172, 140, 94, 4);
  // aristas
  g.strokeStyle = 'rgba(110,80,45,.45)'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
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
/** Paneles del furgón: base blanca, juntas verticales con remaches y franja inferior. */
function trailerBase(g: CanvasRenderingContext2D, W: number, H: number) {
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#FFFFFF'); gr.addColorStop(1, '#ECF0F6'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 128) {
    g.fillStyle = 'rgba(150,165,188,.45)'; g.fillRect(x, 0, 3, H); g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(x + 3, 0, 1, H);
    g.fillStyle = 'rgba(120,135,160,.55)'; for (let y = 24; y < H; y += 48) { g.beginPath(); g.arc(x + 9, y, 2.2, 0, Math.PI * 2); g.fill(); }
  }
  g.fillStyle = 'rgba(150,165,188,.5)'; g.fillRect(0, 10, W, 3); g.fillRect(0, H - 14, W, 3);
}
export function trailerTex(brand: 'alas' | 'third') {
  const key = 'trailer-' + brand; if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement('canvas'); c.width = 2048; c.height = 512; const g = c.getContext('2d')!;
  const t = tune(new THREE.CanvasTexture(c)); cache.set(key, t);
  const paint = () => {
    g.setTransform(2, 0, 0, 2, 0, 0); // se dibuja en coordenadas 1024×256 al doble de resolución
    trailerBase(g, 1024, 256);
    if (brand === 'alas') {
      g.fillStyle = '#1F5FD1'; g.fillRect(0, 204, 1024, 28); g.fillStyle = '#0F3A8C'; g.fillRect(0, 232, 1024, 5);
      if (logoImg?.naturalWidth) { const lw = 560, lh = lw * (logoImg.naturalHeight / logoImg.naturalWidth); g.drawImage(logoImg, 70, 104 - lh / 2, lw, lh); }
      g.fillStyle = '#334155'; g.font = '600 30px Inter, Arial'; g.fillText('Logística · Distribución', 690, 118);
    } else { g.fillStyle = '#0F172A'; g.fillRect(0, 210, 1024, 18); g.fillStyle = '#475569'; g.font = '700 54px Inter, Arial'; g.fillText('TRANSPORTE TERCERIZADO', 90, 130); }
    g.setTransform(1, 0, 0, 1, 0, 0); t.needsUpdate = true;
  };
  paint(); if (brand === 'alas') loadLogo(paint);
  return t;
}
/** Logo ALAS para el disco del techo. */
export function roofLogoTex() {
  const key = 'roofLogo'; if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d')!;
  const t = tune(new THREE.CanvasTexture(c)); cache.set(key, t);
  const paint = () => {
    g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(256, 256, 256, 0, Math.PI * 2); g.fill();
    if (logoImg?.naturalWidth) { // solo el triángulo (parte izquierda del logo)
      const sw = logoImg.naturalHeight * 1.05; g.drawImage(logoImg, 0, 0, sw, logoImg.naturalHeight, 106, 116, 300, 300 * (logoImg.naturalHeight / sw));
    }
    t.needsUpdate = true;
  };
  paint(); loadLogo(paint); return t;
}
/** Tanque de agua de Central (foto del usuario, 4 dic 2026): columna blanca con "ALAS" en vertical y tanque
 *  con el triángulo del logo. El contenido va centrado en el canvas; el modelo gira el cilindro para que mire a cámara. */
export function towerColumnTex() {
  return make('towerCol', 512, 1024, (g, w, h) => {
    g.fillStyle = '#F7F9FB'; g.fillRect(0, 0, w, h);
    g.save(); g.translate(w / 2, h * 0.56); g.rotate(-Math.PI / 2);
    g.fillStyle = '#1F4FA8'; g.font = '800 150px Inter, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ALAS', 0, 0);
    g.restore();
  });
}
export function towerTankTex() {
  const key = 'towerTank'; if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d')!;
  const t = tune(new THREE.CanvasTexture(c)); cache.set(key, t);
  const paint = () => {
    g.fillStyle = '#F7F9FB'; g.fillRect(0, 0, 1024, 512);
    if (logoImg?.naturalWidth) { // solo el triángulo (parte izquierda del logo), como en la foto
      const sw = logoImg.naturalHeight * 1.05, dw = 300, dh = dw * (logoImg.naturalHeight / sw);
      g.drawImage(logoImg, 0, 0, sw, logoImg.naturalHeight, 512 - dw / 2, 250 - dh / 2, dw, dh);
    }
    t.needsUpdate = true;
  };
  paint(); loadLogo(paint); return t;
}

/* ── v2: estilo "maqueta" limpio ───────────────────────────────────────────── */
/** Chapa trapezoidal azul para muros laterales, con junta horizontal de paneles y leve suciedad abajo. */
export const blueWallTex = (rx: number) => make(`bwall${rx}`, 512, 256, (g, w, h) => {
  trapezoid(g, w, h, 64, 'hsl(208,80%,31%)', 'hsl(208,74%,38%)', 'hsl(208,82%,26%)', 'hsl(209,86%,20%)');
  g.fillStyle = 'rgba(10,25,70,.35)'; g.fillRect(0, Math.round(h * 0.5), w, 2); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, Math.round(h * 0.5) + 2, w, 1);
  const gr = g.createLinearGradient(0, h * 0.75, 0, h); gr.addColorStop(0, 'rgba(20,30,50,0)'); gr.addColorStop(1, 'rgba(20,30,50,.18)'); g.fillStyle = gr; g.fillRect(0, h * 0.75, w, h * 0.25);
}, [rx, 1]);
/** Fachada blanca de chapa nervada, con junta de paneles y zócalo apenas más oscuro. */
export const whiteWallTex = (rx: number) => make(`wwall${rx}`, 512, 256, (g, w, h) => {
  trapezoid(g, w, h, 64, '#F7F9FC', '#FFFFFF', '#E9EEF4', '#D5DCE6');
  g.fillStyle = 'rgba(110,125,150,.30)'; g.fillRect(0, Math.round(h * 0.5), w, 2); g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(0, Math.round(h * 0.5) + 2, w, 1);
  const gr = g.createLinearGradient(0, h * 0.8, 0, h); gr.addColorStop(0, 'rgba(90,100,120,0)'); gr.addColorStop(1, 'rgba(90,100,120,.14)'); g.fillStyle = gr; g.fillRect(0, h * 0.8, w, h * 0.2);
}, [rx, 1]);
/** Cajón plástico azul con calados y nervios. */
export const crateTex = () => make('crate', 256, 256, (g, w, h) => {
  g.fillStyle = '#2F63E0'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(0, 0, w, 12); g.fillStyle = 'rgba(5,20,70,.35)'; g.fillRect(0, 12, w, 3); g.fillRect(0, h - 10, w, 10);
  for (let y = 34; y < h - 30; y += 46) for (let x = 18; x < w - 30; x += 46) { g.fillStyle = 'rgba(8,25,85,.6)'; g.beginPath(); g.roundRect(x, y, 30, 22, 6); g.fill(); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x + 2, y + 22, 26, 2); }
  g.fillStyle = 'rgba(255,255,255,.12)'; for (let x = 0; x < w; x += 46) g.fillRect(x + 6, 15, 3, h - 25);
});
/** Contenedor marítimo: chapa nervada del color dado, con marco y barras de cierre. */
export const containerTex = (color: string) => make('cont' + color, 512, 256, (g, w, h) => {
  g.fillStyle = color; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 24) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x, 0, 9, h); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x + 9, 0, 3, h); }
  g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10); g.fillRect(0, 0, 10, h); g.fillRect(w - 10, 0, 10, h);
  blotches(g, w, h, 5, '60,40,20', 0.12, 71);
});
/** Edificio vecino: muro blanco con bandas de ventanas azules. */
export const bldgTex = (cols: number, rows: number) => make(`bldg${cols}x${rows}`, 256, 256, (g, w, h) => {
  g.fillStyle = '#F4F6FB'; g.fillRect(0, 0, w, h);
  const cw = w / cols, rh = h / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { g.fillStyle = (r + c) % 5 === 0 ? '#9DB4EE' : '#7F9BE6'; g.fillRect(c * cw + cw * 0.18, r * rh + rh * 0.28, cw * 0.64, rh * 0.46); }
});
/** Cartel con número de muelle. */
export const numberTex = (n: number) => make('num' + n, 256, 256, (g, w, h) => {
  g.fillStyle = '#FFFFFF'; g.beginPath(); g.roundRect(0, 0, w, h, 44); g.fill();
  g.fillStyle = '#1F4FD8'; g.beginPath(); g.roundRect(10, 10, w - 20, h - 20, 36); g.fill();
  g.fillStyle = '#FFFFFF'; g.font = '800 156px Inter, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), w / 2, h / 2 + 8);
});
/** Lateral de furgón de un transportista (nombre tomado del dato). */
export function carrierTex(name: string) {
  return make('carrier' + name, 2048, 512, (g) => {
    g.setTransform(2, 0, 0, 2, 0, 0);
    trailerBase(g, 1024, 256);
    g.fillStyle = '#E5EAF2'; g.fillRect(0, 222, 1024, 34);
    g.fillStyle = '#1E3A8A'; g.beginPath(); g.moveTo(80, 170); g.lineTo(140, 70); g.lineTo(200, 170); g.closePath(); g.fill();
    g.fillStyle = '#1E293B'; g.font = '800 72px Inter, Arial'; g.textBaseline = 'middle'; g.fillText(name.toUpperCase().slice(0, 18), 240, 124);
    g.setTransform(1, 0, 0, 1, 0, 0);
  });
}
/** Cartel de fachada con el logo oficial ALAS. */
export function signTex() {
  const key = 'sign'; if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement('canvas'); c.width = 2048; c.height = 640; const g = c.getContext('2d')!;
  const t = tune(new THREE.CanvasTexture(c)); cache.set(key, t);
  const paint = () => {
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.fillStyle = '#FFFFFF'; g.beginPath(); g.roundRect(0, 0, 1024, 320, 28); g.fill();
    g.strokeStyle = 'rgba(148,163,184,.6)'; g.lineWidth = 4; g.beginPath(); g.roundRect(2, 2, 1020, 316, 26); g.stroke();
    g.fillStyle = '#1F4FD8'; g.fillRect(0, 290, 1024, 30);
    if (logoImg?.naturalWidth) { const lw = 760, lh = lw * (logoImg.naturalHeight / logoImg.naturalWidth); g.drawImage(logoImg, 132, 145 - lh / 2, lw, lh); }
    g.setTransform(1, 0, 0, 1, 0, 0); t.needsUpdate = true;
  };
  paint(); loadLogo(paint); return t;
}
/** Flecha de circulación pintada en el piso. */
export const arrowTex = () => make('arrow', 256, 512, (g, w, h) => {
  g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.95)';
  g.beginPath(); g.moveTo(w / 2, 16); g.lineTo(w - 20, 192); g.lineTo(w * 0.66, 192); g.lineTo(w * 0.66, h - 16); g.lineTo(w * 0.34, h - 16); g.lineTo(w * 0.34, 192); g.lineTo(20, 192); g.closePath(); g.fill();
});

/* ───────── Arquitectura de los depósitos reales (fotos del usuario) ───────── */
/** Chapa de techo gris claro (como en las fotos): nervios finos, apenas de brillo. */
export const metalRoofTex = (rx: number) => make(`mroof${rx}`, 512, 128, (g, w, h) => {
  trapezoid(g, w, h, 64, '#DDE3EA', '#EEF2F6', '#C7CFD9', '#B3BDC9');
  noise(g, w, h, 900, 0.04, true, 77); blotches(g, w, h, 6, '120,132,150', 0.05, 7);
}, [rx, 1]);
/** Zócalo de ladrillo visto (depósito de estilo clásico). */
export const brickTex = (rx: number) => make(`brick${rx}`, 512, 256, (g, w, h) => {
  g.fillStyle = '#E9E2DA'; g.fillRect(0, 0, w, h); // junta
  const R = rng(311); const bh = 16, bw = 48;
  for (let y = 0, row = 0; y < h; y += bh, row++) for (let x = (row % 2) * -bw / 2; x < w; x += bw) {
    const l = 44 + R() * 8, s = 52 + R() * 10; g.fillStyle = `hsl(${12 + R() * 6},${s}%,${l}%)`; g.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
  }
  noise(g, w, h, 2500, 0.10, false, 312);
}, [rx, 1]);
/** Muro cortina de la oficina: vidrio azul oscuro con parantes y reflejo suave. */
export const curtainTex = (cols: number) => make(`curtain${cols}`, 512, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#3E6A97'); gr.addColorStop(0.55, '#24486F'); gr.addColorStop(1, '#1B3858');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,.10)'; g.beginPath(); g.moveTo(w * 0.1, 0); g.lineTo(w * 0.35, 0); g.lineTo(w * 0.15, h); g.lineTo(-w * 0.1, h); g.fill();
  g.fillStyle = '#CDD6E0'; for (let x = 0; x <= w; x += w / 8) g.fillRect(x - 2, 0, 4, h); g.fillRect(0, h / 2 - 2, w, 4);
}, [cols, 1]);
