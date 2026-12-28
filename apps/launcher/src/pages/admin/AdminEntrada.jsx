import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { vieneDelLauncher } from '../../lib/panelAdmin'

// Coreografía de entrada del Panel de administración.
// El fondo aparece sobre el mismo celeste en el que terminó la salida del launcher.
// Después baja el encabezado, suben las pestañas y los filtros, y entran los costados.
// Las tarjetas entran en cascada cuando llegan los datos.
// Con animaciones CSS (28 dic 2026, "se traba al inicio"): GSAP lee el estilo de cada
// elemento antes de moverlo, y justo después de dibujar 24 tarjetas eso obligaba al
// navegador a recalcular toda la página varias veces en el mismo cuadro (~140 ms de
// pantalla congelada en una PC común). Acá solo se escriben clases y variables: el
// navegador anima por su cuenta, sin lecturas. Mismos movimientos y tiempos que antes.

const sinMovimiento = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)' // como power3.out
/** Hace entrar un elemento desde (x, y, escala) con una animación CSS (index.css, .admin-entra) y, al
 *  terminar, le saca la clase y las variables: queda limpio para los hover y la salida (GSAP). */
function entrar(el, { x = 0, y = 0, s = 1, dur = 0.5, delay = 0, fundido = false }) {
  const st = el.style
  st.setProperty('--ex', x + 'px'); st.setProperty('--ey', y + 'px'); st.setProperty('--es', String(s))
  st.setProperty('--ed', dur + 's'); st.setProperty('--ew', delay + 's'); st.setProperty('--ee', EASE_OUT)
  const cls = fundido ? 'admin-funde' : 'admin-entra'
  el.classList.add(cls)
  const fin = (e) => {
    if (e.target !== el) return // también llegan las de adentro (burbujean)
    el.removeEventListener('animationend', fin); el.removeEventListener('animationcancel', fin)
    el.classList.remove(cls); ['--ex', '--ey', '--es', '--ed', '--ew', '--ee'].forEach((v) => st.removeProperty(v))
  }
  el.addEventListener('animationend', fin); el.addEventListener('animationcancel', fin)
  return () => fin({ target: el })
}

// Entrada del armazón del panel: corre una vez, al montarse.
export function useEntradaPanel(raizRef) {
  useLayoutEffect(() => {
    const raiz = raizRef.current
    if (!raiz || sinMovimiento()) return undefined
    const q = (sel) => [...raiz.querySelectorAll(sel)]
    const fines = []
    let vivo = true
    if (vieneDelLauncher()) {
      // Desde la portada: el celeste y las ondas ya están en su lugar. Solo
      // falta la foto, que aparece cuando la imagen está lista para pintarse
      // (si no, se vería de golpe a mitad del fundido).
      const foto = q('.admin-backdrop-photo')[0]
      const img = foto?.querySelector('img')
      if (foto && img) {
        foto.style.opacity = '0'
        const mostrar = () => { if (!vivo) return; foto.style.opacity = ''; fines.push(entrar(foto, { dur: 0.5, fundido: true })) }
        ;(img.decode ? img.decode() : Promise.resolve()).then(mostrar, mostrar)
        fines.push(() => { foto.style.opacity = '' })
      }
    } else {
      q('.admin-backdrop').forEach((el) => fines.push(entrar(el, { dur: 0.4, fundido: true })))
    }
    q('.admin-header').forEach((el) => fines.push(entrar(el, { y: -14, dur: 0.55, delay: 0.04 })))
    q('[data-entra="arriba"]').forEach((el, i) => fines.push(entrar(el, { y: 14, dur: 0.55, delay: 0.1 + i * 0.07 })))
    q('[data-entra="lado"]').forEach((el, i) => fines.push(entrar(el, { x: 20, dur: 0.6, delay: 0.16 + i * 0.08 })))
    return () => { vivo = false; fines.forEach((f) => f()) }
  }, [raizRef])
}

// Movimiento de cada grupo de tarjetas y cuándo arranca la primera tanda.
const GRUPOS = {
  usuarios:  { x: 0,   y: 18, scale: 0.97, delay: 0.2 },
  modulos:   { x: 0,   y: 12, scale: 0.95, delay: 0.28 },
  actividad: { x: -10, y: 0,  scale: 1,    delay: 0.34 },
}

// Cascada de tarjetas: en cada render busca las que se agregaron y las hace entrar.
// La primera tanda de cada grupo (los datos recién llegados) entra más lenta y
// escalonada. Las siguientes, por ejemplo al filtrar o crear un usuario, entran rápido.
export function useCascada(raizRef) {
  const vistos = useRef(new WeakSet())
  const gruposVistos = useRef(new Set())
  const montado = useRef(0)
  useLayoutEffect(() => {
    if (!montado.current) montado.current = performance.now()
    const raiz = raizRef.current
    if (!raiz) return
    const nuevos = [...raiz.querySelectorAll('[data-cascada]')].filter((el) => !vistos.current.has(el))
    if (!nuevos.length) return
    nuevos.forEach((el) => vistos.current.add(el))
    if (sinMovimiento()) return
    const porGrupo = {}
    nuevos.forEach((el) => { (porGrupo[el.dataset.cascada] ||= []).push(el) })
    Object.entries(porGrupo).forEach(([grupo, els]) => {
      const g = GRUPOS[grupo] || GRUPOS.usuarios
      const primera = !gruposVistos.current.has(grupo)
      gruposVistos.current.add(grupo)
      // Si los datos tardaron, no se suma espera: entran apenas llegan.
      const base = primera ? Math.max(0, g.delay - (performance.now() - montado.current) / 1000) : 0
      const paso = primera ? (els.length > 1 ? Math.min(0.45, els.length * 0.04) / (els.length - 1) : 0) : 0.035
      els.forEach((el, i) => entrar(el, {
        x: g.x, y: primera ? g.y : g.y * 0.6, s: primera ? g.scale : 1,
        dur: primera ? 0.5 : 0.32,
        delay: base + (primera ? i : Math.min(i, 6)) * paso,
      }))
    })
  })
}

// Número que cuenta hasta su valor (por ejemplo de 0 a 12 cuando llegan los usuarios).
// React sigue siendo dueño del texto: GSAP solo mueve el valor del estado.
export function Numero({ value, desde }) {
  const inicial = desde ?? value
  const [mostrado, setMostrado] = useState(inicial)
  const actual = useRef(inicial)
  useEffect(() => {
    if (sinMovimiento()) { actual.current = value; setMostrado(value); return undefined }
    const o = { n: actual.current }
    const tw = gsap.to(o, {
      n: value, duration: 0.8, ease: 'power2.out',
      onUpdate: () => { actual.current = o.n; setMostrado(Math.round(o.n)) },
    })
    return () => tw.kill()
  }, [value])
  return mostrado
}
