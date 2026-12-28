import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { vieneDelLauncher } from '../../lib/panelAdmin'

// Coreografía de entrada del Panel de administración (GSAP).
// El fondo aparece sobre el mismo celeste en el que terminó la salida del launcher.
// Después baja el encabezado, suben las pestañas y los filtros, y entran los costados.
// Las tarjetas entran en cascada cuando llegan los datos.
// GSAP escribe los estilos por su cuenta: no usa WAAPI, así no aparece el hueco de
// Framer Motion 11 que hacía parpadear el panel (ver sinWaapi).

const sinMovimiento = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const LIMPIAR = 'opacity,visibility,transform'

// Entrada del armazón del panel: corre una vez, al montarse.
export function useEntradaPanel(raizRef) {
  useLayoutEffect(() => {
    const raiz = raizRef.current
    if (!raiz || sinMovimiento()) return undefined
    const ctx = gsap.context(() => {
      const q = gsap.utils.selector(raiz)
      const tl = gsap.timeline({ defaults: { ease: 'power3.out', clearProps: LIMPIAR } })
      if (vieneDelLauncher()) {
        // Desde la portada: el celeste y las ondas ya están en su lugar. Solo
        // falta la foto, que aparece cuando la imagen está lista para pintarse
        // (si no, se vería de golpe a mitad del fundido).
        const foto = q('.admin-backdrop-photo')[0]
        const img = foto?.querySelector('img')
        if (foto && img) {
          // Capa propia mientras aparece: no se repinta con su filtro en cada cuadro.
          gsap.set(foto, { autoAlpha: 0, willChange: 'opacity' })
          const mostrar = () => ctx.add(() => gsap.to(foto, { autoAlpha: 1, duration: 0.5, ease: 'power1.out', clearProps: `${LIMPIAR},willChange` }))
          ;(img.decode ? img.decode() : Promise.resolve()).then(mostrar, mostrar)
        }
      } else {
        tl.fromTo(q('.admin-backdrop'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4, ease: 'power1.out' }, 0)
      }
      tl.fromTo(q('.admin-header'), { autoAlpha: 0, y: -14 }, { autoAlpha: 1, y: 0, duration: 0.55 }, 0.04)
        .fromTo(q('[data-entra="arriba"]'), { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.55, stagger: 0.07 }, 0.1)
        .fromTo(q('[data-entra="lado"]'), { autoAlpha: 0, x: 20 }, { autoAlpha: 1, x: 0, duration: 0.6, stagger: 0.08 }, 0.16)
    }, raiz)
    return () => ctx.revert()
  }, [raizRef])
}

// Movimiento de cada grupo de tarjetas y cuándo arranca la primera tanda.
const GRUPOS = {
  usuarios:  { x: 0,   y: 18, scale: 0.97, delay: 0.2 },
  modulos:   { x: 0,   y: 12, scale: 0.95, delay: 0.28 },
  actividad: { x: -10, y: 0,  scale: 1,    delay: 0.34 },
}

// power3.out de GSAP, punto por punto, para Web Animations: mismo movimiento.
// Los navegadores sin linear() usan la curva equivalente más cercana.
const CURVA_CASCADA = (() => {
  const puntos = Array.from({ length: 33 }, (_, i) => +(1 - (1 - i / 32) ** 4).toFixed(4))
  const exacta = `linear(${puntos.join(', ')})`
  return typeof CSS !== 'undefined' && CSS.supports?.('animation-timing-function', exacta)
    ? exacta
    : 'cubic-bezier(0.25, 1, 0.5, 1)'
})()

// Cascada de tarjetas: en cada render busca las que se agregaron y las hace entrar.
// La primera tanda de cada grupo (los datos recién llegados) entra más lenta y
// escalonada. Las siguientes, por ejemplo al filtrar o crear un usuario, entran rápido.
// Corre con Web Animations: con GSAP, medir y escribir tarjeta por tarjeta obligaba
// a recalcular la página en cada una y trababa la entrada. Solo se animan las
// tarjetas a la vista; las de más abajo ya están en su lugar.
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
    // Todas las medidas juntas, antes de animar nada: un solo cálculo de página.
    const alto = window.innerHeight
    const aLaVista = new Set(nuevos.filter((el) => {
      const r = el.getBoundingClientRect()
      return r.bottom > -40 && r.top < alto + 40
    }))
    Object.entries(porGrupo).forEach(([grupo, els]) => {
      const g = GRUPOS[grupo] || GRUPOS.usuarios
      const primera = !gruposVistos.current.has(grupo)
      gruposVistos.current.add(grupo)
      // Si los datos tardaron, no se suma espera: entran apenas llegan.
      const espera = primera ? Math.max(0, g.delay - (performance.now() - montado.current) / 1000) : 0
      const total = Math.min(0.45, els.length * 0.04)
      const turno = (i) => (primera ? (els.length > 1 ? (total * i) / (els.length - 1) : 0) : Math.min(i, 6) * 0.035)
      const desde = `translate(${g.x}px, ${primera ? g.y : g.y * 0.6}px) scale(${primera ? g.scale : 1})`
      els.forEach((el, i) => {
        if (!aLaVista.has(el) || typeof el.animate !== 'function') return
        el.animate(
          [{ opacity: 0, transform: desde }, { opacity: 1, transform: 'translate(0px, 0px) scale(1)' }],
          { duration: primera ? 500 : 320, delay: (espera + turno(i)) * 1000, easing: CURVA_CASCADA, fill: 'backwards' },
        )
      })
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
