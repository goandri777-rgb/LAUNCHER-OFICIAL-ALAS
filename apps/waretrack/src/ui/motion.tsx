/* Sistema de movimiento (GSAP) de WARETRACK ALAS.
 *
 * Reglas (para que sea fluido y no castigue al 3D):
 *  - Solo se animan transform y opacity (autoAlpha). Nada de width/height/top/left: no fuerzan relayout.
 *  - Al terminar se limpian SOLO las propiedades animadas (CLEAR). Nunca clearProps:'all': borra estilos
 *    propios del elemento y reactiva animaciones CSS (bug visto en CajaVenta).
 *  - Todo va dentro de useGSAP (contexto con limpieza automática al desmontar / cambiar dependencias).
 *  - Los contadores escriben el texto directo en el DOM: cero estados de React por cuadro.
 *  - Si el sistema pide "reducir movimiento", se muestra el estado final sin animar.
 *  - Duraciones cortas (0,25–0,6 s) y eases suaves: la app es de trabajo, no una presentación. */
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { useEffect, useRef, type ReactNode, type CSSProperties } from 'react';

import { freeze } from '../scene/freeze';

gsap.registerPlugin(useGSAP);
// si un cuadro se traba (armar una vista, abrir una tabla) las animaciones siguen desde donde estaban en lugar de saltar
// el tiempo perdido: con más de 100 ms de atraso cuentan solo 33 ms (11 dic 2026, transiciones fluidas)
gsap.ticker.lagSmoothing(100, 33);
gsap.defaults({ ease: 'power3.out', duration: 0.5 });

export { gsap, useGSAP };
export const EASE = { out: 'power3.out', inOut: 'power3.inOut', pop: 'back.out(1.7)', soft: 'power2.out', fly: 'power2.inOut' } as const;
export const CLEAR = 'opacity,visibility,transform';

const mq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
export const reduced = () => !!mq?.matches;

/** Cascada de entrada con Web Animations (12 dic 2026, pedido "60 FPS estables en todos los apartados").
 *  Corre en el compositor y no lee estilos. Con GSAP cada tween escalonado leía el estilo de su elemento al arrancar y
 *  forzaba a recalcular la página entera en cada cuadro: 30-90 ms por cuadro con la tabla de Stock (medido con Long
 *  Animation Frames). Solo opacidad y desplazamiento; el valor final es el propio del elemento (fotograma final implícito). */
export function cascade(els: ArrayLike<Element>, o: { x?: number; y?: number; from?: number; dur?: number; step?: number; total?: number; delay?: number; max?: number; ease?: string } = {}) {
  if (reduced() || typeof Element === 'undefined' || !Element.prototype.animate) return;
  const list = Array.from(els).slice(0, o.max ?? 40); const n = list.length; if (!n) return;
  const step = o.total != null ? o.total / Math.max(1, n - 1) : (o.step ?? 0.03);
  const k: Keyframe[] = [{ offset: 0, opacity: o.from ?? 0, transform: `translate(${o.x ?? 0}px, ${o.y ?? 8}px)` }];
  list.forEach((el, i) => el.animate(k, { duration: (o.dur ?? 0.36) * 1000, delay: ((o.delay ?? 0) + i * step) * 1000, easing: o.ease ?? 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }));
}

/** Entrada y salida de las tablas grandes sobre el mapa (Web Animations, 12 dic 2026). Con GSAP la escala cambiaba desde
 *  el hilo principal y Chrome volvía a rasterizar la tarjeta entera en cada cuadro (cuadros de 50-150 ms sin JavaScript en
 *  una GT 710). Así la anima el compositor sobre una sola rasterización. Usa las propiedades translate y scale, que se
 *  suman al transform de la clase (-translate-x-1/2) sin pisarlo. */
export function sheetIn(veil: HTMLElement, card: HTMLElement) {
  veil.style.visibility = 'visible'; card.style.visibility = 'visible';
  if (reduced() || !card.animate) return;
  card.style.transformOrigin = '50% 30%';
  // primero se pinta casi transparente, con el mapa ya quieto: ese trabajo (texto, tarjetas) trababa la animación. Recién cuando los
  // cuadros vuelven a ser parejos arranca el fundido, que así corre entero en la placa
  const hold = [veil, card].map(e => e.animate([{ opacity: 0.004, translate: '0 0.5px', scale: '0.9995' }, { opacity: 0.004, translate: '0 0.5px', scale: '0.9995' }], { duration: 1e5 })); // con la misma mezcla que el fundido: la primera vez la placa la prepara acá (~150 ms) y no en plena salida
  settled(() => { whole(card, hold); hold.forEach(a => a.cancel()); if (!card.isConnected) return;
    veil.animate([{ offset: 0, opacity: 0 }], { duration: 380, easing: 'cubic-bezier(.33,1,.68,1)', fill: 'backwards' });
    card.animate([{ offset: 0, opacity: 0, translate: '0 40px', scale: '0.955' }], { duration: 560, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
  }, () => whole(card, hold));
}
/** La tabla entra de una pieza: lo que se anima adentro (tarjetas, días, filas) ya aparece en su lugar. Una capa en vez de treinta. */
function whole(card: HTMLElement, keep: Animation[]) { for (const a of card.getAnimations({ subtree: true })) if (!keep.includes(a) && Number.isFinite(a.effect?.getComputedTiming().endTime as number)) a.finish(); }
/** Ensayo durante la pantalla de carga: la primera tabla que se funde sobre el mapa hace que la placa prepare esa mezcla, las esquinas, las
 *  sombras y las letras (hasta ~450 ms trabados). Se hace una vez con una hoja de muestra casi transparente, que se retira sola. */
let warm = false;
export function warmSheet() {
  if (warm || typeof document === 'undefined' || reduced() || !Element.prototype.animate) return; warm = true;
  const abc = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ abcdefghijklmnñopqrstuvwxyz áéíóú 0123456789 ·,.%/', d = document.createElement('div'); d.setAttribute('aria-hidden', 'true');
  d.className = 'pointer-events-none fixed inset-0 z-[9999] overflow-hidden'; d.style.opacity = '0.004';
  d.innerHTML = `<div class="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_45%,rgba(6,47,68,.14),rgba(6,47,68,.42))]"></div><div class="absolute inset-0 flex flex-col overflow-hidden bg-white"><div class="border-b border-ink-100 bg-gradient-to-b from-[#F6F9FC] to-white px-5 py-3.5 text-[28px] font-light text-brand-700/85">${abc}</div><div class="wt-fade m-4 flex flex-wrap gap-3" data-fl data-fr>${[['11px', 800], ['12px', 400], ['12.5px', 700], ['13px', 800], ['15px', 700], ['19px', 300]].map(([s, w]) => `<div class="relative overflow-hidden rounded-2xl bg-white p-4 text-brand-800 shadow-[0_10px_28px_-20px_rgba(13,91,131,.55)] ring-1 ring-ink-200" style="font-size:${s};font-weight:${w}"><span class="mr-2 inline-block h-12 w-12 rounded-xl bg-gradient-to-br from-[#1A86C8] to-brand-600 shadow-[0_8px_18px_-8px_rgba(20,120,184,.8)]"></span>${abc}<span class="rounded-full bg-amber-50 px-3 py-1 text-amber-800 ring-1 ring-amber-200">${abc}</span></div>`).join('')}${[1.75, 2, 2.4].map((w, i) => `<svg width="${16 + i * 5}" height="${16 + i * 5}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3M3 7l9-4 9 4v10l-9 4-9-4zM12 22V12"/><rect x="3" y="4" width="18" height="18" rx="2"/></svg>`).join('')}<div class="wt-sello rounded-lg border-2 border-dashed border-emerald-600 px-3 py-1 font-extrabold text-emerald-700">${abc}</div><i class="h-2 w-2 rounded-full bg-emerald-600"></i></div></div>`;
  document.body.append(d); for (const c of d.children) c.animate([{ opacity: 0.99, translate: '0 0.5px', scale: '0.9995' }, { opacity: 0.98, translate: '0 1px', scale: '0.999' }], { duration: 400 }); setTimeout(() => d.remove(), 350);
}
/** Corre `f` cuando la pantalla ya va pareja: dos cuadros seguidos a tiempo (o a los `max` ms). Congela el mapa después del primero. */
function settled(f: () => void, each: () => void, max = 420) {
  const t0 = performance.now(); let l = t0, ok = 0, n = 0;
  const step = (t: number) => { const d = t - l; l = t; each(); if (++n === 2) freeze(true); ok = n > 2 && d < 21 ? ok + 1 : 0; if (ok >= 2 || t - t0 > max) f(); else requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
export function sheetOut(veil: HTMLElement, card: HTMLElement, then: () => void, veilMs = 260) {
  if (reduced() || !card.animate) { then(); return; }
  card.animate([{ opacity: 0, translate: '0 26px', scale: '0.965' }], { duration: 230, easing: 'cubic-bezier(.4,0,.8,.4)', fill: 'forwards' });
  veil.animate([{ opacity: 0 }], { duration: veilMs, easing: 'cubic-bezier(.33,1,.68,1)', fill: 'forwards' }).onfinish = then;
}

/** Barras que crecen desde la izquierda (Web Animations, mismo motivo que cascade). */
export function grow(els: ArrayLike<Element>, o: { dur?: number; delay?: number; step?: number } = {}) {
  if (reduced() || typeof Element === 'undefined' || !Element.prototype.animate) return;
  Array.from(els).forEach((el, i) => { (el as HTMLElement).style.transformOrigin = '0% 50%';
    el.animate([{ offset: 0, transform: 'scaleX(0)' }], { duration: (o.dur ?? 0.7) * 1000, delay: ((o.delay ?? 0) + i * (o.step ?? 0)) * 1000, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }); });
}

/** Entrada escalonada de los bloques marcados con data-anim dentro de `scope` (tarjetas, KPI, encabezados)
 *  y de las primeras filas de las tablas. Se usa al cambiar de sección. */
export function revealBlocks(scope: Element) {
  const blocks = scope.querySelectorAll('[data-anim]');
  cascade(blocks, { y: 18, dur: 0.55, total: Math.min(0.5, Math.min(40, blocks.length) * 0.05), max: 40 });
  cascade(scope.querySelectorAll('tbody > tr'), { y: 6, dur: 0.35, step: 0.018, delay: 0.18, max: 24 });
}

/** Micro-interacciones de toda la app, con un solo listener por evento (delegación):
 *  - todo botón se "hunde" al presionarlo y vuelve con un rebote corto;
 *  - los elementos con [data-lift] (tarjetas clicables) se elevan al pasar el mouse.
 *  Durante el tween se apaga la transición CSS de transform del elemento (si no, CSS y GSAP pelean y se siente pesado). */
export function installMicro() {
  if (typeof window === 'undefined' || reduced()) return () => {};
  const NOTR = 'color, background-color, border-color, box-shadow, opacity';
  const hold = (el: HTMLElement) => { el.style.transitionProperty = NOTR; };
  const done = 'transform,transitionProperty';
  let pressed: HTMLElement | null = null;
  const down = (e: PointerEvent) => {
    const b = (e.target as Element).closest<HTMLElement>('button:not(:disabled), [data-press]');
    if (!b || b.closest('canvas') || b.hasAttribute('data-nopress')) return;
    pressed = b; hold(b); gsap.to(b, { scale: 0.95, duration: 0.12, ease: 'power2.out', overwrite: 'auto' });
  };
  const up = () => { const b = pressed; if (!b) return; pressed = null; gsap.to(b, { scale: 1, duration: 0.5, ease: 'elastic.out(1, 0.55)', overwrite: 'auto', clearProps: done }); };
  const over = (e: PointerEvent) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-lift]'); if (!el || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) return;
    hold(el); gsap.to(el, { y: -3, duration: 0.3, ease: EASE.out, overwrite: 'auto' });
  };
  const out = (e: PointerEvent) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-lift]'); if (!el || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) return;
    gsap.to(el, { y: 0, duration: 0.35, ease: EASE.out, overwrite: 'auto', clearProps: done });
  };
  addEventListener('pointerdown', down, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
  addEventListener('pointerover', over); addEventListener('pointerout', out);
  return () => { removeEventListener('pointerdown', down, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); removeEventListener('pointerover', over); removeEventListener('pointerout', out); };
}

/** Al cambiar un filtro (depósito, período, categoría) las filas visibles se refrescan con una ola corta. */
export function refreshRows(scope: Element) {
  if (reduced()) return;
  cascade(scope.querySelectorAll('tbody > tr'), { from: 0.15, x: -8, y: 0, dur: 0.38, step: 0.016, max: 18 });
}

/** Contenedor que anima su contenido cada vez que cambia `k` (panel del inspector, pestañas). */
export function Enter({ k, children, className, from = 'up', stagger = true, style }: { k: string | number; children: ReactNode; className?: string; from?: 'up' | 'right' | 'left'; stagger?: boolean; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const off = from === 'right' ? { x: 18, y: 0 } : from === 'left' ? { x: -18, y: 0 } : { y: 10 };
    const kids = stagger ? Array.from(el.children).flatMap(c => (c.children.length > 1 ? Array.from(c.children) : [c])) : [el];
    cascade(kids, { ...off, dur: 0.42, step: 0.035, max: 18 });
  }, [k]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} className={className} style={style}>{children}</div>;
}

/** Píxeles enteros en transformaciones: el texto no se re-muestrea a mitad de la animación. */
const PX = gsap.utils.unitize((n: number) => Math.round(n));
/** Menú desplegable / popover: aparece desde arriba con un leve escalado.
 *  crisp (carteles del mapa 3D): sin escalado y moviéndose de a píxel entero, así el texto se ve nítido también
 *  mientras entra (el escalado convierte el cartel en una imagen y se ve borroso un instante). */
export function Pop({ children, className, origin = 'top left', items = true, crisp = false }: { children: ReactNode; className?: string; origin?: string; items?: boolean; crisp?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const el = ref.current; if (!el || reduced()) return;
    const tl = gsap.timeline(); const sharp = crisp ? { force3D: false, modifiers: { y: PX } } : {};
    tl.from(el, { autoAlpha: 0, y: crisp ? -6 : -8, ...(crisp ? {} : { scale: 0.96, transformOrigin: origin }), duration: 0.26, ease: EASE.out, clearProps: CLEAR, ...sharp });
    if (items && el.children.length > 1) tl.from(Array.from(el.children).slice(0, 12), { autoAlpha: 0, y: -4, duration: 0.22, stagger: 0.02, clearProps: CLEAR, ...sharp }, 0.05);
  }, { scope: ref });
  return <div ref={ref} className={className}>{children}</div>;
}

/** Panel lateral (ficha de producto): el fondo se oscurece y el panel entra desde la derecha; luego sus bloques. */
export function SlideIn({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  useGSAP(() => {
    const el = ref.current; if (!el || reduced()) return;
    const tl = gsap.timeline();
    if (el.parentElement) tl.from(el.parentElement, { backgroundColor: 'rgba(15,23,42,0)', duration: 0.3, ease: 'none', clearProps: 'backgroundColor' }, 0);
    tl.from(el, { xPercent: 100, duration: 0.5, ease: EASE.out, clearProps: CLEAR }, 0)
      .from(Array.from(el.children).slice(0, 10), { autoAlpha: 0, y: 12, duration: 0.4, stagger: 0.05, clearProps: CLEAR }, 0.18);
  }, { scope: ref });
  return <aside ref={ref} className={className}>{children}</aside>;
}

/** Número animado: cuenta desde el valor anterior. Escribe en el DOM directamente. */
export function Count({ v, fmt }: { v: number; fmt: (n: number) => string }) {
  // shown = lo que se ve en pantalla (no "el último valor pedido"): así el doble montaje de StrictMode
  // o un cambio a mitad de la cuenta siguen desde donde quedó el número
  const ref = useRef<HTMLSpanElement>(null); const shown = useRef(0); const final = fmt(v);
  // React no pinta el texto (el span no tiene hijos): lo escribe GSAP antes del primer cuadro (layout effect)
  useGSAP(() => {
    const el = ref.current; if (!el) return;
    const from = shown.current;
    if (reduced() || from === v) { el.textContent = final; shown.current = v; return; }
    const o = { n: from }; el.textContent = fmt(from);
    gsap.to(o, { n: v, duration: from === 0 ? 0.9 : 0.6, ease: EASE.out, onUpdate: () => { shown.current = o.n; el.textContent = fmt(o.n); }, onComplete: () => { shown.current = v; el.textContent = final; } });
  }, { dependencies: [v, final] });
  return <span ref={ref} className="tabular-nums" />;
}

/* Texto con un número adentro ("21.027 u.", "₲ 4,9 mil M", "1,84×"): anima solo la parte numérica
 * y respeta el formato es-PY (punto de miles, coma decimal). Si no hay número, lo muestra tal cual. */
const NUM = /-?\d{1,3}(?:\.\d{3})+(?:,\d+)?|-?\d+(?:,\d+)?/;
function parseNum(s: string) {
  const m = s.match(NUM); if (!m || m.index === undefined) return null;
  const raw = m[0]; const dec = raw.includes(',') ? raw.split(',')[1].length : 0;
  return { pre: s.slice(0, m.index), post: s.slice(m.index + raw.length), n: Number(raw.replace(/\./g, '').replace(',', '.')), dec };
}
const fmtCache = new Map<number, Intl.NumberFormat>();
const fmtDec = (dec: number) => { let f = fmtCache.get(dec); if (!f) { f = new Intl.NumberFormat('es-PY', { minimumFractionDigits: dec, maximumFractionDigits: dec }); fmtCache.set(dec, f); } return f; };
export function CountText({ text }: { text: string }) {
  const p = parseNum(text);
  if (!p) return <>{text}</>;
  return <Count v={p.n} fmt={n => (n === p.n ? text : p.pre + fmtDec(p.dec).format(n) + p.post)} />;
}

/** Barra de avance con transform (scaleX), sin animar width. */
export function Meter({ frac, className = 'bg-brand-500' }: { frac: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null); const f = Math.max(0, Math.min(1, frac));
  useGSAP(() => {
    const el = ref.current; if (!el) return;
    if (reduced()) { gsap.set(el, { scaleX: f }); return; }
    gsap.to(el, { scaleX: f, duration: 0.7, ease: EASE.out, overwrite: true });
  }, { dependencies: [f] });
  return <span ref={ref} className={`wt-meter block h-full origin-left rounded-full ${className}`} style={{ transform: 'scaleX(0)' }} />;
}

/** Píldora deslizante: un fondo que viaja hasta el botón activo ([data-active="true"]) del contenedor.
 *  El contenedor debe ser `relative` y contener un elemento [data-pill] posicionado en absoluto. */
export function useSlidePill(active: unknown) {
  const ref = useRef<HTMLElement>(null); const placed = useRef(false);
  useGSAP(() => {
    const box = ref.current; if (!box) return;
    const pill = box.querySelector<HTMLElement>('[data-pill]'); const on = box.querySelector<HTMLElement>('[data-active="true"]');
    if (!pill) return;
    if (!on) { gsap.to(pill, { autoAlpha: 0, duration: 0.2 }); return; }
    /* al montarse no se mide acá (12 dic 2026): leer offsetLeft en este punto obligaba a calcular el diseño de toda la hoja
       recién creada (~50 ms al abrir la tabla de un depósito). La ubica el ResizeObserver de abajo, que corre con el
       diseño ya hecho, antes de pintar */
    if (!placed.current && typeof ResizeObserver !== 'undefined') { placed.current = true; return; }
    const to = { x: on.offsetLeft, y: on.offsetTop, width: on.offsetWidth, height: on.offsetHeight, autoAlpha: 1 };
    // primera vez (o si un desmontaje la dejó oculta): se ubica sin viajar desde la esquina
    if (!placed.current || reduced() || getComputedStyle(pill).visibility === 'hidden') { gsap.set(pill, to); placed.current = true; return; }
    gsap.to(pill, { ...to, duration: 0.42, ease: EASE.inOut, overwrite: true });
  }, { scope: ref, dependencies: [active] });
  // si cambia el tamaño (carga de fuentes, ventana) se recoloca sin animar
  useEffect(() => {
    const box = ref.current; if (!box || typeof ResizeObserver === 'undefined') return;
    let live = true; const put = () => {
      const pill = box.querySelector<HTMLElement>('[data-pill]'); const on = box.querySelector<HTMLElement>('[data-active="true"]');
      if (pill && on && !gsap.isTweening(pill)) gsap.set(pill, { x: on.offsetLeft, y: on.offsetTop, width: on.offsetWidth, height: on.offsetHeight, autoAlpha: 1 });
    };
    // las letras al cargar corren los botones sin cambiar el tamaño de la caja: se vuelve a ubicar
    const ro = new ResizeObserver(put); ro.observe(box); void document.fonts?.ready.then(() => { if (live) put(); });
    return () => { live = false; ro.disconnect(); };
  }, []);
  return ref;
}

/** Pequeño "salto" de un elemento cuando cambia un valor (paso actual del seguimiento, campana). */
export function useBump<T extends HTMLElement>(value: unknown, kind: 'pop' | 'shake' = 'pop') {
  const ref = useRef<T>(null); const prev = useRef<unknown>(value); // al montar no salta
  useGSAP(() => {
    const el = ref.current; if (!el || Object.is(prev.current, value)) return;
    prev.current = value;
    if (reduced()) return;
    if (kind === 'shake') gsap.fromTo(el, { rotation: 0 }, { keyframes: { rotation: [0, -16, 13, -9, 6, 0] }, duration: 0.7, ease: 'none', transformOrigin: '50% 10%', clearProps: 'transform' });
    else gsap.fromTo(el, { scale: 0.7 }, { scale: 1, duration: 0.5, ease: 'back.out(3)', clearProps: 'transform' });
  }, { dependencies: [value] });
  return ref;
}
