import { Component, createRef, type ReactNode } from 'react';
import gsap from 'gsap';
import { VISTA, VISTA_GSAP, quieto } from '@/lib/alasVista';

/** Una parte de la "vista": número (posición en un filtro), texto ordenable
 *  (fecha ISO, mes) o null (sin elegir, p. ej. ver el mes entero). */
export type ParteVista = number | string | null;

type Props = {
  /** Qué se está mirando, en orden de importancia: depósito, sector, mes, día,
   *  estado… Si cambia alguna parte, el contenido hace la transición. */
  partes: ParteVista[];
  children: ReactNode;
  className?: string;
};


/** Dirección del cambio según la primera parte distinta:
 *  1 = adelante (entra desde la derecha), -1 = atrás, 0 = acercar/alejar. */
function direccion(antes: ParteVista[], ahora: ParteVista[]): number | null {
  for (let i = 0; i < Math.max(antes.length, ahora.length); i++) {
    const a = antes[i] ?? null, b = ahora[i] ?? null;
    if (a === b) continue;
    if (a === null || b === null) return 0;
    return a < b ? 1 : -1;
  }
  return null;
}

/**
 * Transición entre "apartados" del calendario. Justo antes de que React
 * cambie el contenido, saca una copia visual del contenido viejo (es una
 * imagen muerta: sin eventos ni ids) y la anima hacia afuera mientras el
 * contenido nuevo entra desde el lado opuesto. Es una clase porque solo
 * getSnapshotBeforeUpdate deja leer el DOM viejo antes del cambio.
 */
export class VistaTransicion extends Component<Props> {
  private ref = createRef<HTMLDivElement>();
  private tl: gsap.core.Timeline | null = null;
  private fantasma: HTMLElement | null = null;

  getSnapshotBeforeUpdate(prev: Props): { copia: HTMLElement; dir: number } | null {
    const dir = direccion(prev.partes, this.props.partes);
    const el = this.ref.current;
    if (dir === null || !el || quieto()) return null;
    this.limpiar();
    const copia = el.cloneNode(true) as HTMLElement;
    copia.querySelectorAll('[id],[data-rowid],[data-iso]').forEach((n) => {
      n.removeAttribute('id'); n.removeAttribute('data-rowid'); n.removeAttribute('data-iso');
    });
    copia.removeAttribute('class');
    copia.setAttribute('aria-hidden', 'true');
    copia.setAttribute('inert', '');
    copia.setAttribute('data-alas-fantasma', '');
    Object.assign(copia.style, {
      position: 'absolute', top: '0', left: '0', width: `${el.offsetWidth}px`,
      pointerEvents: 'none', zIndex: '1', transform: '', opacity: '',
    });
    return { copia, dir };
  }

  componentDidUpdate(_p: Props, _s: unknown, snap: { copia: HTMLElement; dir: number } | null) {
    const el = this.ref.current;
    if (!snap || !el) return;
    const { copia, dir } = snap;
    el.prepend(copia);
    this.fantasma = copia;
    // Tiempos del ALAS Motion Kit (nivel 3: entre filtros), iguales en todos los módulos.
    const lado = dir === 0 ? 0 : dir;
    const px = VISTA.LADO_FILTRO;
    this.tl = gsap.timeline({ onComplete: () => this.limpiar() })
      .to(copia, lado
        ? { x: -lado * px * 0.8, opacity: 0, duration: (VISTA.SALIDA + 60) / 1000, ease: VISTA_GSAP.sale }
        : { scale: 0.97, opacity: 0, duration: (VISTA.SALIDA + 60) / 1000, ease: VISTA_GSAP.sale }, 0)
      .fromTo(Array.from(el.children).filter((c) => c !== copia), lado
        ? { x: lado * px, opacity: 0 }
        : { y: VISTA.SUBE + 6, scale: 0.985, opacity: 0 }, {
        x: 0, y: 0, scale: 1, opacity: 1, duration: VISTA.ENTRADA / 1000, ease: VISTA_GSAP.entra, clearProps: 'transform,opacity',
      }, 0.06);
  }

  componentWillUnmount() { this.limpiar(); }

  private limpiar() {
    const tl = this.tl, fantasma = this.fantasma;
    this.tl = null; this.fantasma = null;
    tl?.progress(1).kill();
    fantasma?.remove();
  }

  render() {
    return (
      <div ref={this.ref} className={`relative overflow-x-clip ${this.props.className ?? ''}`}>
        {this.props.children}
      </div>
    );
  }
}
