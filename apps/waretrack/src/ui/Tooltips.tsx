import { useEffect, useRef } from 'react';
import { gsap, reduced } from './motion';

/** Tooltips con el estilo de Waretrack (pedido del usuario, 10 dic 2026: "los tooltips también, que combinen").
 *  Uno solo para toda la app: toma el atributo `title` de cualquier elemento al pasar el mouse, lo guarda en
 *  `data-tip` (así el navegador no muestra el suyo) y lo dibuja como una pastilla blanca con borde fino, arriba del
 *  elemento (abajo si no hay lugar). No agrega tooltips nuevos: solo cambia cómo se ven los que ya existen. */
export function Tooltips() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current; if (!el) return;
    let cur: HTMLElement | null = null; let timer = 0; let shown = false;
    const textOf = (t: HTMLElement) => { const tt = t.getAttribute('title'); if (tt) { t.setAttribute('data-tip', tt); t.removeAttribute('title'); } return t.getAttribute('data-tip') ?? ''; };
    const hide = () => { window.clearTimeout(timer); cur = null; if (!shown) return; shown = false;
      if (reduced()) gsap.set(el, { autoAlpha: 0 }); else gsap.to(el, { autoAlpha: 0, y: 3, duration: 0.12, ease: 'power2.in', overwrite: true }); };
    const place = (t: HTMLElement) => {
      const r = t.getBoundingClientRect(); const w = el.offsetWidth, h = el.offsetHeight, m = 8;
      const above = r.top - h - m > 4; const top = above ? r.top - h - m : r.bottom + m;
      const left = Math.min(Math.max(6, r.left + r.width / 2 - w / 2), window.innerWidth - w - 6);
      el.style.left = `${left}px`; el.style.top = `${top}px`; el.dataset.side = above ? 'top' : 'bottom';
      const arrow = el.querySelector<HTMLElement>('[data-arrow]'); if (arrow) arrow.style.left = `${Math.min(Math.max(10, r.left + r.width / 2 - left), w - 10)}px`;
      return above;
    };
    const show = (t: HTMLElement) => {
      const txt = textOf(t); if (!txt || !document.contains(t)) return;
      // título + detalle (12 dic 2026): la primera línea va marcada, el resto más suave; una sola línea queda como antes
      const [head, ...rest] = txt.split('\n'); const tEl = el.querySelector('[data-text]') as HTMLElement; const dEl = el.querySelector('[data-detail]') as HTMLElement;
      tEl.textContent = head; dEl.textContent = rest.join('\n'); dEl.style.display = rest.length ? '' : 'none'; tEl.style.fontWeight = rest.length ? '' : '500';
      const above = place(t); const was = shown; shown = true;
      if (reduced()) gsap.set(el, { autoAlpha: 1, y: 0, scale: 1 });
      else if (was) gsap.set(el, { autoAlpha: 1, y: 0, scale: 1 });
      else gsap.fromTo(el, { autoAlpha: 0, y: above ? 4 : -4, scale: 0.96 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.2, ease: 'back.out(2)', overwrite: true });
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const t = (e.target as Element | null)?.closest?.<HTMLElement>('[title],[data-tip]'); if (!t || t === el) return;
      if (t === cur) return; textOf(t); window.clearTimeout(timer); cur = t;
      timer = window.setTimeout(() => cur === t && show(t), shown ? 0 : 280);
    };
    const out = (e: PointerEvent) => { if (!cur) return; const to = e.relatedTarget as Node | null; if (to && cur.contains(to)) return; hide(); };
    document.addEventListener('pointerover', over, true); document.addEventListener('pointerout', out, true);
    document.addEventListener('pointerdown', hide, true); window.addEventListener('scroll', hide, true); window.addEventListener('blur', hide);
    return () => { document.removeEventListener('pointerover', over, true); document.removeEventListener('pointerout', out, true);
      document.removeEventListener('pointerdown', hide, true); window.removeEventListener('scroll', hide, true); window.removeEventListener('blur', hide); };
  }, []);
  return <div ref={box} role="tooltip" className="group pointer-events-none invisible fixed left-0 top-0 z-[9999] max-w-[300px] rounded-[10px] bg-white px-3 py-1.5 text-[11.5px] font-medium leading-snug text-brand-800 opacity-0 ring-1 ring-ink-200 shadow-[0_10px_28px_-12px_rgba(6,47,68,.4)]">
    <span data-text className="block font-semibold text-brand-800" />
    <span data-detail className="mt-0.5 block whitespace-pre-line text-[11px] font-normal text-ink-500" />
    <span data-arrow className="absolute h-2 w-2 -translate-x-1/2 rotate-45 bg-white ring-1 ring-ink-200 [clip-path:polygon(100%_0,100%_100%,0_100%)] group-data-[side=bottom]:-top-1 group-data-[side=bottom]:[clip-path:polygon(0_0,100%_0,0_100%)] group-data-[side=top]:-bottom-1" />
  </div>;
}
