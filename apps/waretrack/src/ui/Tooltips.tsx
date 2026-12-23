import { useEffect, useRef } from 'react';
import { gsap, reduced } from './motion';

/** Tooltips de Waretrack (rediseño minimalista del 23 dic 2026, pedido del usuario): una etiqueta azul ALAS profundo, sin
 *  íconos ni bordes, que se distingue de los paneles blancos. Uno solo para toda la app: toma el atributo `title` al pasar el
 *  mouse (o al llegar con el teclado) y lo guarda en `data-tip`, así el navegador no muestra el suyo.
 *   - primera línea del `title` = título; las demás = detalle, más suave;
 *   - `data-key` = tecla que hace lo mismo.
 *  De un botón al de al lado se desliza en lugar de saltar. Solo transform y opacidad; termina en píxeles enteros. */
export function Tooltips() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current; if (!el) return; const q = (s: string) => el.querySelector<HTMLElement>(s)!;
    const card = q('[data-card]'), tEl = q('[data-text]'), dEl = q('[data-detail]'), kEl = q('[data-kbd]'), arrow = q('[data-arrow]');
    let cur: HTMLElement | null = null, timer = 0, shown = false, gone = 0;
    const textOf = (t: HTMLElement) => { const tt = t.getAttribute('title'); if (tt) { t.setAttribute('data-tip', tt); t.removeAttribute('title'); } return t.getAttribute('data-tip') ?? ''; };
    const hide = () => { window.clearTimeout(timer); cur = null; if (!shown) return; shown = false; gone = performance.now(); gsap.killTweensOf([el, card]);
      if (reduced()) gsap.set(el, { autoAlpha: 0 }); else gsap.to(el, { autoAlpha: 0, duration: 0.13, ease: 'power2.in' }); };
    const fill = (t: HTMLElement, txt: string) => {
      const [head, ...rest] = txt.split('\n'); const key = t.getAttribute('data-key') ?? '';
      tEl.textContent = head; dEl.textContent = rest.join('\n'); dEl.style.display = rest.length ? '' : 'none'; kEl.textContent = key; kEl.style.display = key ? '' : 'none';
    };
    const show = (t: HTMLElement) => {
      const txt = textOf(t); if (!txt || !document.contains(t)) return; fill(t, txt);
      const r = t.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, m = 9, mid = r.left + r.width / 2;
      const above = r.top - h - m > 4, y = Math.round(above ? r.top - h - m : r.bottom + m), x = Math.round(Math.min(Math.max(8, mid - w / 2), window.innerWidth - w - 8));
      el.dataset.side = above ? 'top' : 'bottom'; arrow.style.left = `${Math.min(Math.max(14, mid - x), w - 14)}px`;
      const was = shown; shown = true; gsap.killTweensOf([el, card]);
      if (reduced()) { gsap.set(el, { x, y, autoAlpha: 1 }); return; }
      if (was) { gsap.set(card, { y: 0, scale: 1 }); gsap.to(el, { x, y, autoAlpha: 1, duration: 0.26, ease: 'power3.out' }); return; } // viaja al vecino
      gsap.set(el, { x, y }); gsap.to(el, { autoAlpha: 1, duration: 0.16, ease: 'power2.out' }); card.style.transformOrigin = `${arrow.style.left} ${above ? '100%' : '0%'}`;
      gsap.fromTo(card, { y: above ? 7 : -7, scale: 0.94 }, { y: 0, scale: 1, duration: 0.34, ease: 'back.out(1.8)', clearProps: 'transform' });
    };
    const aim = (t: HTMLElement) => { if (t === cur) return; textOf(t); window.clearTimeout(timer); cur = t; timer = window.setTimeout(() => cur === t && show(t), shown || performance.now() - gone < 250 ? 0 : 260); };
    const find = (n: EventTarget | null) => (n as Element | null)?.closest?.<HTMLElement>('[title],[data-tip]') ?? null;
    const over = (e: PointerEvent) => { if (e.pointerType === 'touch') return; const t = find(e.target); if (t) aim(t); };
    const out = (e: PointerEvent) => { if (!cur) return; const to = e.relatedTarget as Node | null; if (to && cur.contains(to)) return;
      if (find(to)) { cur = null; window.clearTimeout(timer); return; } hide(); }; // al vecino con tooltip: no se apaga, se desliza
    const focus = (e: FocusEvent) => { const t = find(e.target); if (t && (e.target as Element).matches(':focus-visible')) aim(t); };
    const D = document, W = window;
    D.addEventListener('pointerover', over, true); D.addEventListener('pointerout', out, true); D.addEventListener('pointerdown', hide, true); D.addEventListener('focusin', focus); D.addEventListener('focusout', hide); D.addEventListener('keydown', hide, true);
    D.addEventListener('wheel', hide, { capture: true, passive: true }); W.addEventListener('scroll', hide, true); W.addEventListener('blur', hide);
    return () => { window.clearTimeout(timer); gsap.killTweensOf([el, card]);
      D.removeEventListener('pointerover', over, true); D.removeEventListener('pointerout', out, true); D.removeEventListener('pointerdown', hide, true); D.removeEventListener('focusin', focus); D.removeEventListener('focusout', hide); D.removeEventListener('keydown', hide, true);
      D.removeEventListener('wheel', hide, { capture: true }); W.removeEventListener('scroll', hide, true); W.removeEventListener('blur', hide); };
  }, []);
  return <div ref={box} role="tooltip" className="group pointer-events-none invisible fixed left-0 top-0 z-[9999] w-max max-w-[280px] opacity-0">
    <div data-card className="wt-tip relative rounded-[9px] px-3 py-2">
      <span className="flex items-baseline gap-3"><span data-text className="text-[12px] font-medium leading-tight text-white" /><kbd data-kbd className="wt-kbd ml-auto shrink-0" /></span>
      <span data-detail className="mt-1 block whitespace-pre-line text-[11px] leading-[1.4] text-white/60" />
      <span data-arrow className="absolute h-2 w-2 -translate-x-1/2 rotate-45 rounded-[1.5px] bg-[#0A2F43] group-data-[side=bottom]:-top-[3px] group-data-[side=top]:-bottom-[3px]" />
    </div>
  </div>;
}
