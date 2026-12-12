/* Texturas procedurales (canvas) — sin descargas externas. Se crean una sola vez y se reutilizan.
 * Pavimento, hormigón, techo de chapa, madera de pallets, cartón y la gráfica ALAS de los remolques.
 *
 * Dirección de arte (5 dic 2026): estilo maqueta / diorama low-poly. Colores planos y limpios, nervios de chapa
 * suaves en dos tonos, sin ruido, manchas, vetas, nudos, clavos, remaches ni códigos de barras.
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
/* Familias (F0 rendimiento, 10 dic 2026): las texturas que se repiten (muros, techos, pisos, ladrillo) son el mismo
 * dibujo con otra repetición. Cada una lleva userData.fam; al fusionar, <Batch> pasa la repetición a las UV y usa la
 * versión de repetición 1 (unitTex), así todas las piezas de una familia quedan en una sola malla. */
const fams = new Map<string, () => THREE.Texture>();
/** Misma textura de la familia, con repetición 1 (la repetición va en las UV de la geometría fusionada). */
export const unitTex = (fam: string) => fams.get(fam)?.() ?? null;
function make(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat?: [number, number], srgb = true, fam?: string) {
  if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; draw(g, w, h);
  const t = tune(new THREE.CanvasTexture(c), srgb);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat);
    const f = fam ?? key.replace(/[\d.x-]+$/, ''); t.userData.fam = f;
    if (!fams.has(f)) fams.set(f, () => make(f + '@1', w, h, draw, [1, 1], srgb, f)); }
  cache.set(key, t); return t;
}
/** Calzada: base blanca; el color lo pone el material (C.road), así la rotonda sin textura coincide. */
export const asphaltTex = (rx: number, ry: number) => make(`asphalt${rx}x${ry}`, 256, 256, (g, w, h) => {
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, h);
}, [rx, ry]);
/** Pavimento del patio: gris muy claro, liso, con juntas de losa finas y suaves. */
export const concreteTex = (rx: number, ry: number) => make(`concrete${rx}x${ry}`, 256, 256, (g, w, h) => {
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(150,162,185,.28)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h);
}, [rx, ry]);
/** Piso interior: liso y claro, con juntas apenas marcadas. */
export const floorTex = (rx: number, ry: number) => make(`floor${rx}x${ry}`, 256, 256, (g, w, h) => {
  g.fillStyle = '#EDF0F5'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(150,162,185,.22)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h);
}, [rx, ry]);
/** Chapa nervada estilizada: dos tonos con un filo claro (sin brillo ni ruido). */
function ribs(g: CanvasRenderingContext2D, w: number, h: number, p: number, a: string, b: string, edge: string) {
  for (let x0 = 0; x0 < w; x0 += p) { g.fillStyle = a; g.fillRect(x0, 0, Math.round(p * 0.62), h); g.fillStyle = b; g.fillRect(x0 + Math.round(p * 0.62), 0, p - Math.round(p * 0.62), h); g.fillStyle = edge; g.fillRect(x0, 0, 2, h); }
}

/** Portón seccional simple: paneles horizontales en dos tonos y una franja de ventanas. */
export const doorTex = () => make('door', 128, 256, (g, w, h) => {
  const n = 5, ph = h / n;
  for (let i = 0; i < n; i++) { const y = Math.round(i * ph); g.fillStyle = i % 2 ? '#DCE3EE' : '#E6EBF3'; g.fillRect(0, y, w, Math.ceil(ph)); g.fillStyle = 'rgba(120,135,160,.35)'; g.fillRect(0, y, w, 2); }
  const wy = Math.round(ph * 1.3); for (let k = 0; k < 4; k++) { g.fillStyle = '#7F95BD'; g.fillRect(Math.round(w * 0.08 + k * w * 0.225), wy, Math.round(w * 0.17), Math.round(ph * 0.4)); }
});
/** Madera de pallet estilizada: tablas marrón cálido en dos tonos, con la separación marcada (sin vetas ni clavos). */
export const woodTex = () => make('wood', 256, 128, (g, w, h) => {
  const boards = 4, bh = h / boards;
  for (let b = 0; b < boards; b++) { const y = Math.round(b * bh); g.fillStyle = b % 2 ? '#D7A86E' : '#DDB078'; g.fillRect(0, y, w, Math.ceil(bh)); g.fillStyle = 'rgba(120,78,40,.35)'; g.fillRect(0, y, w, 2); }
});
/** Caja de cartón estilizada: color liso, cinta clara al medio y una etiqueta blanca simple.
 *  El color de cada instancia la tiñe (estado del inventario), por eso la base es clara. */
export const cartonTex = () => make('carton', 256, 256, (g, w, h) => {
  g.fillStyle = '#F2E2C6'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(w / 2 - 16, 0, 32, h);
  g.fillStyle = 'rgba(255,255,255,.92)'; g.fillRect(28, 150, 70, 46);
  g.fillStyle = 'rgba(150,110,65,.28)'; g.fillRect(0, 0, w, 4); g.fillRect(0, h - 4, w, 4); g.fillRect(0, 0, 4, h); g.fillRect(w - 4, 0, 4, h);
});
/** Mancha muy suave y amplia para sombras de contacto (estilo maqueta: sin borde). */
export const blobTex = () => make('blob', 128, 128, (g, w, h) => {
  const r = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(25,40,80,.42)'); r.addColorStop(0.5, 'rgba(25,40,80,.2)'); r.addColorStop(1, 'rgba(25,40,80,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, h);
}, undefined, false);
/** Lado del remolque con la gráfica oficial ALAS (logo-alas.png) sobre blanco y franja azul. */
let logoImg: HTMLImageElement | null = null; const logoWaiters: (() => void)[] = [];
function loadLogo(cb: () => void) {
  if (logoImg?.complete && logoImg.naturalWidth) return cb();
  logoWaiters.push(cb); if (logoImg) return;
  logoImg = new Image(); logoImg.src = '/logo-alas.png'; logoImg.onload = () => logoWaiters.splice(0).forEach(f => f());
}
/** Paneles del furgón: blanco liso. */
function trailerBase(g: CanvasRenderingContext2D, W: number, H: number) {
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W, H); // liso, sin juntas ni remaches (estilo maqueta)
}
export function trailerTex(brand: 'alas' | 'third') {
  const key = 'trailer-' + brand; if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement('canvas'); c.width = 2048; c.height = 512; const g = c.getContext('2d')!;
  const t = tune(new THREE.CanvasTexture(c)); cache.set(key, t);
  const paint = () => {
    g.setTransform(2, 0, 0, 2, 0, 0); // se dibuja en coordenadas 1024×256 al doble de resolución
    trailerBase(g, 1024, 256);
    if (brand === 'alas') {
      // banda inferior de color con un corte en diagonal (estilo juego, como la referencia)
      g.fillStyle = '#17729E'; g.beginPath(); g.moveTo(0, 168); g.lineTo(560, 168); g.lineTo(640, 196); g.lineTo(1024, 196); g.lineTo(1024, 256); g.lineTo(0, 256); g.closePath(); g.fill();
      g.fillStyle = '#3A8DB5'; g.beginPath(); g.moveTo(560, 168); g.lineTo(600, 168); g.lineTo(680, 196); g.lineTo(640, 196); g.closePath(); g.fill();
      if (logoImg?.naturalWidth) { const lw = 560, lh = lw * (logoImg.naturalHeight / logoImg.naturalWidth); g.drawImage(logoImg, 70, 104 - lh / 2, lw, lh); }
      g.fillStyle = '#334155'; g.font = '600 30px Inter, Arial'; g.fillText('Logística · Distribución', 690, 118);
    } else { g.fillStyle = '#16A3A0'; g.fillRect(0, 186, 1024, 70); g.fillStyle = '#475569'; g.font = '700 54px Inter, Arial'; g.fillText('TRANSPORTE TERCERIZADO', 90, 130); }
    g.setTransform(1, 0, 0, 1, 0, 0); t.needsUpdate = true;
  };
  paint(); if (brand === 'alas') loadLogo(paint);
  return t;
}

/** Tanque de agua de Central (foto del usuario, 4 dic 2026): columna blanca con "ALAS" en vertical y tanque
 *  con el triángulo del logo. El contenido va centrado en el canvas; el modelo gira el cilindro para que mire a cámara. */
export function towerColumnTex() {
  return make('towerCol', 512, 1024, (g, w, h) => {
    g.fillStyle = '#F7F9FB'; g.fillRect(0, 0, w, h);
    g.save(); g.translate(w / 2, h * 0.56); g.rotate(-Math.PI / 2);
    g.fillStyle = '#0D5B83'; g.font = '800 150px Inter, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ALAS', 0, 0);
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

/** Cartel del showroom: logo oficial ALAS a la izquierda y "SHOWROOM" a la derecha, sobre placa blanca (así se lee que
 *  ese sector del galpón es el showroom). */
export function showroomSignTex() {
  const key = 'showSign'; if (cache.has(key)) return cache.get(key)!;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const g = c.getContext('2d')!;
  const t = tune(new THREE.CanvasTexture(c)); cache.set(key, t);
  const paint = () => {
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, 1024, 128);
    if (logoImg?.naturalWidth) { const lh = 84, lw = lh * (logoImg.naturalWidth / logoImg.naturalHeight); g.drawImage(logoImg, 300 - lw, 64 - lh / 2, lw, lh); }
    g.fillStyle = '#CBD5E1'; g.fillRect(338, 26, 4, 76);
    g.fillStyle = '#0D5B83'; g.font = '800 74px Inter, "Segoe UI", Arial, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left';
    if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '6px';
    g.fillText('SHOWROOM', 380, 68);
    t.needsUpdate = true;
  };
  paint(); loadLogo(paint); return t;
}

/* ── v2: estilo "maqueta" limpio ───────────────────────────────────────────── */
/** Chapa nervada azul intenso para muros laterales y traseros (estilo maqueta). */
export const blueWallTex = (rx: number) => make(`bwall${rx}`, 256, 128, (g, w, h) => {
  ribs(g, w, h, 128, '#17729E', '#17729E', 'rgba(255,255,255,.16)');
}, [rx, 1]);
/** Fachada blanca con nervios muy suaves. */
export const whiteWallTex = (rx: number) => make(`wwall${rx}`, 256, 128, (g, w, h) => {
  ribs(g, w, h, 128, '#FDFBF7', '#F4F1EB', 'rgba(255,255,255,.9)');
}, [rx, 1]);
/** Cajón plástico azul simple, con dos calados. */
export const crateTex = () => make('crate', 128, 128, (g, w, h) => {
  g.fillStyle = '#17729E'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(15,35,110,.45)'; for (const x of [22, 72]) g.fillRect(x, 50, 34, 22);
  g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(0, 0, w, 8);
});
export const containerTex = (color: string) => make('cont' + color, 128, 64, (g, w, h) => { g.fillStyle = color; g.fillRect(0, 0, w, h); });

/** Cartel con número de muelle. */
export const numberTex = (n: number) => make('num' + n, 256, 256, (g, w, h) => {
  g.fillStyle = '#FFFFFF'; g.beginPath(); g.roundRect(0, 0, w, h, 44); g.fill();
  g.fillStyle = '#0D5B83'; g.beginPath(); g.roundRect(10, 10, w - 20, h - 20, 36); g.fill();
  g.fillStyle = '#FFFFFF'; g.font = '800 156px Inter, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), w / 2, h / 2 + 8);
});
/** Lateral de furgón de un transportista (nombre tomado del dato). */
export function carrierTex(name: string) {
  return make('carrier' + name, 2048, 512, (g) => {
    g.setTransform(2, 0, 0, 2, 0, 0);
    trailerBase(g, 1024, 256);
    g.fillStyle = '#16A3A0'; g.beginPath(); g.moveTo(0, 176); g.lineTo(520, 176); g.lineTo(600, 204); g.lineTo(1024, 204); g.lineTo(1024, 256); g.lineTo(0, 256); g.closePath(); g.fill();
    g.fillStyle = '#1E3A8A'; g.beginPath(); g.moveTo(80, 170); g.lineTo(140, 70); g.lineTo(200, 170); g.closePath(); g.fill();
    g.fillStyle = '#1E293B'; g.font = '800 72px Inter, Arial'; g.textBaseline = 'middle'; g.fillText(name.toUpperCase().slice(0, 18), 240, 124);
    g.setTransform(1, 0, 0, 1, 0, 0);
  });
}

/** Flecha de circulación pintada en el piso. */
export const arrowTex = () => make('arrow', 256, 512, (g, w, h) => {
  g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.95)';
  g.beginPath(); g.moveTo(w / 2, 16); g.lineTo(w - 20, 192); g.lineTo(w * 0.66, 192); g.lineTo(w * 0.66, h - 16); g.lineTo(w * 0.34, h - 16); g.lineTo(w * 0.34, 192); g.lineTo(20, 192); g.closePath(); g.fill();
});

/* ───────── Arquitectura de los depósitos reales (fotos del usuario) ───────── */
/** Techo de chapa azul intenso, nervios suaves en dos tonos (estilo maqueta). */
export const metalRoofTex = (rx: number) => make(`mroof${rx}`, 256, 64, (g, w, h) => {
  ribs(g, w, h, 128, '#9AA3AE', '#9AA3AE', 'rgba(255,255,255,.18)');
}, [rx, 1]);

/** Ladrillo visto (muralla): hiladas en traba, tono terracota plano con juntas claras; 1 repetición ≈ 3 de largo. */
export const brickTex = (rx: number) => make(`brick${rx}`, 256, 128, (g, w, h) => {
  g.fillStyle = "#EADBCB"; g.fillRect(0, 0, w, h);
  const rows = 8, bw = 64, rh = h / rows, tones = ["#C8734C", "#BF6944", "#CF7B53", "#C26E48"];
  for (let r = 0; r < rows; r++) for (let x = -bw; x < w + bw; x += bw) {
    const ox = r % 2 ? bw / 2 : 0; g.fillStyle = tones[(r * 3 + Math.round(x / bw)) % tones.length];
    g.fillRect(Math.round(x + ox + 2), Math.round(r * rh + 2), bw - 4, Math.round(rh - 4));
  }
}, [rx, 1]);
/** Piso de estudio (9 dic 2026, estilo diorama). 12 dic: el degradé tenía un centro brillante que, sobre el piso gris
 *  vacío, se leía como un círculo raro al girar la cámara. Ahora el interior es PLANO (un solo tono) y solo se difumina
 *  cerca del borde para fundirse con el fondo/niebla, sin mancha central. */
export const studioFloorTex = () => make('studioFloor', 512, 512, (g, w, h) => {
  const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  r.addColorStop(0, '#EFF2F7'); r.addColorStop(0.68, '#EFF2F7'); r.addColorStop(1, STUDIO_EDGE);
  g.fillStyle = r; g.fillRect(0, 0, w, h);
});
export const STUDIO_EDGE = '#E7ECF5';
