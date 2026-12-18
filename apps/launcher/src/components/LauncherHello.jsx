import { useLayoutEffect, useRef } from 'react'
import gsap from 'gsap'
import { SplitText } from 'gsap/SplitText'

gsap.registerPlugin(SplitText)

/*
 * Saludo de la portada: "Buenas tardes, <nombre>" y el rol debajo.
 * Al revelarse la portada, cada palabra sube desde atrás de su propia máscara
 * (SplitText, una sola vez). Al terminar se deshace el split y el DOM vuelve a
 * ser el que renderizó React. Solo transform/opacity: corre liviano.
 */
export default function LauncherHello({ saludo, nombre, roleLabel, revealReady }) {
  const titleRef = useRef(null)
  const dotRef = useRef(null)
  const played = useRef(false)

  useLayoutEffect(() => {
    const title = titleRef.current
    if (!title || played.current || !revealReady) return undefined
    played.current = true
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined

    const split = SplitText.create(title, { type: 'words', mask: 'words', wordsClass: 'hello-word' })
    const tl = gsap.timeline({ onComplete: () => split.revert() })
    tl.from(split.words, {
      yPercent: 110,
      duration: 0.95,
      ease: 'expo.out',
      stagger: 0.08,
      delay: 0.42,
    })
    if (dotRef.current) {
      tl.from(dotRef.current, { scale: 0, duration: 0.5, ease: 'back.out(2)' }, 0.95)
    }
    return () => {
      tl.kill()
      split.revert()
    }
  }, [revealReady])

  return (
    <div className="launcher-hello launcher-reveal" style={{ '--reveal-y': '6px', '--reveal-delay': '400ms' }}>
      <h1 ref={titleRef} className="launcher-hello-title">
        <span>{saludo},</span> <b>{nombre}</b>
      </h1>
      <small className="launcher-hello-role"><i ref={dotRef} aria-hidden />{roleLabel}</small>
    </div>
  )
}
