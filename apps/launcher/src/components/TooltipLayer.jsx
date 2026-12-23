import { useEffect } from 'react'

/*
 * Tooltip único del Launcher.
 *
 * Cualquier elemento con data-tip="Texto" lo muestra (data-tip-sub agrega una
 * segunda línea tenue; data-tip-placement elige top | bottom | left | right).
 * data-tip-tone le da el color de la acción, como en Caja Venta:
 *   neutral (por defecto, sobrio) · brand (abrir/crear) · success (activar,
 *   confirmar) · danger (eliminar, bloquear) · warning (pausar, advertir).
 * Píldora con flecha que apunta al elemento y entrada con un rebote corto.
 * Se monta una vez: escucha eventos delegados, posiciona con transform y anima
 * con WAAPI (compositor). En reposo no corre nada.
 *
 * - Primera aparición con demora; si ya hay uno visible (o se cerró hace muy
 *   poco) el siguiente aparece al instante y se desliza hasta su lugar.
 * - Se oculta al hacer clic, al arrastrar, con scroll, Escape o al salir de la ventana.
 * - Con teclado aparece al enfocar (solo :focus-visible).
 * - data-tip-overflow: solo aparece si el texto está cortado con puntos suspensivos.
 */

const SHOW_DELAY = 420
const WARM_WINDOW = 360
const HIDE_GRACE = 70
const GAP = 10
const MARGIN = 8
const GLIDE_MAX = 420
const EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)'
const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)'

const OFFSETS = { top: [0, 6], bottom: [0, -6], left: [6, 0], right: [-6, 0] }
const TONES = new Set(['neutral', 'brand', 'success', 'danger', 'warning'])
const ARROW_PAD = 14
const ORIGINS = { top: '50% 100%', bottom: '50% 0%', left: '100% 50%', right: '0% 50%' }

export default function TooltipLayer() {
  useEffect(() => {
    const root = document.createElement('div')
    root.className = 'alas-tip'
    root.id = 'alas-tip'
    root.setAttribute('role', 'tooltip')
    root.innerHTML = '<div class="alas-tip__box"><span class="alas-tip__arrow" aria-hidden="true"></span><div class="alas-tip__title"></div><div class="alas-tip__sub"></div></div>'
    document.body.appendChild(root)
    const box = root.firstChild
    const titleEl = box.children[1]
    const subEl = box.children[2]
    const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)')

    let anchor = null          // elemento cuyo tooltip está visible (o por mostrarse)
    let visible = false
    let showTimer = 0
    let hideTimer = 0
    let lastHidden = -Infinity
    let boxAnim = null
    let glideAnim = null
    let pos = { x: 0, y: 0, side: 'top' }
    let suppressed = null      // tras un clic, no reaparece hasta salir de ese elemento
    let described = null       // elemento que hoy apunta al tooltip con aria-describedby

    const describe = (el) => {
      if (described === el) return
      described?.removeAttribute('aria-describedby')
      described = el
      el?.setAttribute('aria-describedby', 'alas-tip')
    }

    const clearTimers = () => {
      clearTimeout(showTimer)
      clearTimeout(hideTimer)
      showTimer = 0
      hideTimer = 0
    }

    const fill = (el) => {
      const sub = el.getAttribute('data-tip-sub') || ''
      const tone = el.getAttribute('data-tip-tone')
      titleEl.textContent = el.getAttribute('data-tip') || ''
      subEl.textContent = sub
      root.dataset.tone = TONES.has(tone) ? tone : 'neutral'
      root.toggleAttribute('data-multiline', Boolean(sub))
    }

    const measure = (el) => {
      const r = el.getBoundingClientRect()
      if (!r.width && !r.height) return null
      const w = root.offsetWidth
      const h = root.offsetHeight
      const vw = document.documentElement.clientWidth
      const vh = document.documentElement.clientHeight
      let side = el.getAttribute('data-tip-placement') || 'top'
      if (side === 'top' && r.top - GAP - h < MARGIN) side = 'bottom'
      else if (side === 'bottom' && r.bottom + GAP + h > vh - MARGIN) side = 'top'
      else if (side === 'left' && r.left - GAP - w < MARGIN) side = 'right'
      else if (side === 'right' && r.right + GAP + w > vw - MARGIN) side = 'left'
      let x
      let y
      if (side === 'top' || side === 'bottom') {
        x = r.left + r.width / 2 - w / 2
        y = side === 'top' ? r.top - GAP - h : r.bottom + GAP
      } else {
        x = side === 'left' ? r.left - GAP - w : r.right + GAP
        y = r.top + r.height / 2 - h / 2
      }
      x = Math.round(Math.min(Math.max(x, MARGIN), vw - w - MARGIN))
      y = Math.round(Math.min(Math.max(y, MARGIN), vh - h - MARGIN))
      // La flecha apunta al centro del elemento aunque la caja se haya corrido
      // para no salirse de la pantalla.
      const arrow = side === 'top' || side === 'bottom'
        ? Math.min(Math.max(r.left + r.width / 2 - x, ARROW_PAD), w - ARROW_PAD)
        : Math.min(Math.max(r.top + r.height / 2 - y, ARROW_PAD * 0.7), h - ARROW_PAD * 0.7)
      return { x, y, side, arrow: Math.round(arrow) }
    }

    const setPos = (p) => {
      root.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`
      root.dataset.side = p.side
      root.style.setProperty('--alas-tip-arrow', `${p.arrow}px`)
      box.style.transformOrigin = p.side === 'top' || p.side === 'bottom'
        ? `${p.arrow}px ${p.side === 'top' ? '100%' : '0%'}`
        : ORIGINS[p.side]
      pos = p
    }

    const show = (el) => {
      clearTimers()
      if (!el.isConnected || !el.getAttribute('data-tip')) return
      const wasVisible = visible
      const from = pos
      fill(el)
      root.style.visibility = 'visible'
      const next = measure(el)
      if (!next) { hide(true); return }
      anchor = el
      visible = true
      describe(el)
      const reduce = reduceQuery.matches

      glideAnim?.cancel()
      glideAnim = null
      setPos(next)

      const near = Math.hypot(next.x - from.x, next.y - from.y) < GLIDE_MAX && from.side === next.side
      if (wasVisible && near && !reduce) {
        // Ya había uno abierto: se desliza al nuevo lugar en vez de reaparecer.
        boxAnim?.cancel()
        boxAnim = null
        box.style.opacity = '1'
        glideAnim = root.animate(
          [
            { transform: `translate3d(${from.x}px, ${from.y}px, 0)` },
            { transform: `translate3d(${next.x}px, ${next.y}px, 0)` },
          ],
          { duration: 220, easing: EASE_OUT },
        )
        return
      }

      const [dx, dy] = OFFSETS[next.side]
      const warm = wasVisible || performance.now() - lastHidden < WARM_WINDOW
      boxAnim?.cancel()
      box.style.opacity = '1'
      boxAnim = box.animate(
        reduce
          ? [{ opacity: 0 }, { opacity: 1 }]
          : warm
            ? [
                { opacity: 0, transform: `translate3d(${dx * 0.5}px, ${dy * 0.5}px, 0) scale(0.97)` },
                { opacity: 1, transform: 'none' },
              ]
            // Primera aparición: rebote corto (como Caja Venta), sin exagerar.
            : [
                { opacity: 0, transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.86)`, easing: EASE_OUT },
                { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1.04)', offset: 0.6, easing: 'ease-in-out' },
                { opacity: 1, transform: 'none' },
              ],
        { duration: reduce ? 90 : warm ? 140 : 300, easing: warm ? EASE_OUT : 'linear' },
      )
    }

    const hide = (instant = false) => {
      clearTimers()
      describe(null)
      anchor = null
      if (!visible) return
      visible = false
      lastHidden = performance.now()
      glideAnim?.cancel()
      glideAnim = null
      boxAnim?.cancel()
      if (instant || reduceQuery.matches) {
        box.style.opacity = '0'
        root.style.visibility = 'hidden'
        boxAnim = null
        return
      }
      const [dx, dy] = OFFSETS[pos.side]
      box.style.opacity = '0'
      boxAnim = box.animate(
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: `translate3d(${dx * 0.6}px, ${dy * 0.6}px, 0) scale(0.98)` },
        ],
        { duration: 110, easing: EASE_IN },
      )
      const anim = boxAnim
      anim.onfinish = () => {
        if (boxAnim === anim && !visible) root.style.visibility = 'hidden'
      }
    }

    const request = (el) => {
      clearTimeout(hideTimer)
      hideTimer = 0
      if (el === anchor && (visible || showTimer)) return
      clearTimeout(showTimer)
      anchor = el
      const warm = visible || performance.now() - lastHidden < WARM_WINDOW
      if (warm) show(el)
      else showTimer = setTimeout(() => show(el), SHOW_DELAY)
    }

    const release = () => {
      clearTimeout(showTimer)
      showTimer = 0
      if (!visible) { anchor = null; return }
      if (!hideTimer) hideTimer = setTimeout(() => hide(), HIDE_GRACE)
    }

    const tipOf = (target) => (target instanceof Element ? target.closest('[data-tip]') : null)
    const wants = (el) => Boolean(el?.getAttribute('data-tip')) &&
      !(el.hasAttribute('data-tip-overflow') && el.scrollWidth <= el.clientWidth)

    const onPointerOver = (event) => {
      if (event.pointerType === 'touch') return
      if (document.body.classList.contains('launcher-workspace-reordering')) return
      const el = tipOf(event.target)
      if (suppressed) {
        if (el === suppressed) return
        suppressed = null
      }
      if (wants(el)) request(el)
      else release()
    }

    const onPointerOut = (event) => {
      // Salir de la ventana o entrar a un iframe (módulo): relatedTarget es null.
      if (!event.relatedTarget) { suppressed = null; release() }
    }

    const onPointerDown = (event) => {
      suppressed = tipOf(event.target)
      hide(true)
    }

    const onFocusIn = (event) => {
      const el = tipOf(event.target)
      if (!el || el !== event.target) return
      let keyboard = false
      try { keyboard = el.matches(':focus-visible') } catch { keyboard = false }
      if (keyboard) request(el)
    }

    const onFocusOut = (event) => {
      if (event.target === anchor) hide()
    }

    const onKeyDown = (event) => {
      if (event.key === 'Escape' && visible) hide()
    }

    const onDismiss = () => hide(true)

    document.addEventListener('pointerover', onPointerOver, true)
    document.addEventListener('pointerout', onPointerOut, true)
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('focusin', onFocusIn, true)
    document.addEventListener('focusout', onFocusOut, true)
    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('scroll', onDismiss, true)
    document.addEventListener('wheel', onDismiss, { capture: true, passive: true })
    window.addEventListener('resize', onDismiss)
    window.addEventListener('blur', onDismiss)

    return () => {
      clearTimers()
      boxAnim?.cancel()
      glideAnim?.cancel()
      document.removeEventListener('pointerover', onPointerOver, true)
      document.removeEventListener('pointerout', onPointerOut, true)
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('focusin', onFocusIn, true)
      document.removeEventListener('focusout', onFocusOut, true)
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('scroll', onDismiss, true)
      document.removeEventListener('wheel', onDismiss, { capture: true })
      window.removeEventListener('resize', onDismiss)
      window.removeEventListener('blur', onDismiss)
      describe(null)
      root.remove()
    }
  }, [])

  return null
}
