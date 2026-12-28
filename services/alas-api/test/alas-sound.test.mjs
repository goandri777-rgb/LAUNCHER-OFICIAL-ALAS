// Sonido ALAS (src/client/alas-sound.js) y su carga desde alas-client.js: arranca encendido, se apaga
// con la casilla de Ajustes (aviso 'alas-launcher:prefs' del launcher) y nunca suena sobre el mapa
// (<canvas>) ni dentro de data-sound="off". Corre los scripts reales en un contexto vm mínimo.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const CLIENT = readFileSync(new URL('../src/client/alas-client.js', import.meta.url), 'utf8')
const SOUND = readFileSync(new URL('../src/client/alas-sound.js', import.meta.url), 'utf8')
const API = 'https://alas-api.example'
const LAUNCHER = 'https://launcher.example'

function storage(init = {}) {
  const m = new Map(Object.entries(init))
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}

// Cuenta los tonos: cada sonido crea al menos un oscilador.
class FakeAudio {
  constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; FakeAudio.tones = FakeAudio.tones || 0 }
  resume() {}
  createGain() { return { gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (n) => n } }
  createBiquadFilter() { return { type: '', frequency: { value: 0 }, Q: { value: 0 }, connect: (n) => n } }
  createOscillator() {
    FakeAudio.tones++
    return { type: '', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (n) => n, start() {}, stop() {} }
  }
}

function env({ fine = true, dataset = {}, saved = {}, framed = false } = {}) {
  const appended = [], winListeners = {}, docListeners = {}
  const el = (tag) => ({ tagName: tag.toUpperCase(), style: {}, dataset: {}, setAttribute() {}, hasAttribute: () => false,
    getContext: () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true } }) })
  const doc = {
    currentScript: { src: API + '/client/alas-client.js', dataset: { module: 'flete', launcher: LAUNCHER, ...dataset }, hasAttribute: () => false },
    referrer: framed ? LAUNCHER + '/' : '', visibilityState: 'visible', documentElement: { classList: { add() {}, remove() {} }, attrs: {}, setAttribute(k, v) { this.attrs[k] = String(v) }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null }, removeAttribute(k) { delete this.attrs[k] } },
    head: { appendChild: (n) => appended.push(n) }, body: { appendChild: (n) => appended.push(n) },
    getElementById: () => null, createElement: el, elementFromPoint: () => null,
    addEventListener: (t, fn) => { (docListeners[t] = docListeners[t] || []).push(fn) },
  }
  const win = {
    console, URL, URLSearchParams, AbortController, Promise, JSON, Date, Math, Array, Object, String, Number, Error, Map, Set, Proxy,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail } },
    Blob, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 1, performance: { now: () => 100000 },
    localStorage: storage(saved), sessionStorage: storage(),
    fetch: async () => ({ status: 200, json: async () => ({ valid: false }) }),
    history: { state: null, replaceState() {} },
    location: { search: '', pathname: '/modulos/flete/', hash: '', replace() {} },
    addEventListener: (t, fn) => { (winListeners[t] = winListeners[t] || []).push(fn) }, removeEventListener() {},
    dispatchEvent: (ev) => { (win.__events = win.__events || []).push(ev.type); return true },
    matchMedia: (q) => ({ matches: /pointer: fine/.test(q) ? fine : false, addEventListener() {}, removeEventListener() {} }),
    Path2D: class {}, getComputedStyle: () => ({ color: 'rgb(0, 0, 0)' }), devicePixelRatio: 1,
    AudioContext: FakeAudio,
    document: doc,
  }
  win.window = win
  const parent = framed ? { postMessage() {} } : win
  win.parent = parent; win.top = parent
  vm.createContext(win)
  return { win, doc, appended, winListeners, docListeners, parent }
}

const soundScripts = (appended) => appended.filter(n => n.tagName === 'SCRIPT' && String(n.src).endsWith('/client/alas-sound.js'))

// Un botón falso: closest/matches alcanzan para soundFor().
function target({ tag = 'BUTTON', silenced = false, disabled = false } = {}) {
  return {
    tagName: tag, disabled, getAttribute: () => null,
    closest: (sel) => (sel === '[data-sound="off"]' ? (silenced ? {} : null) : /fieldset/.test(sel) ? null : (tag === 'CANVAS' ? null : target({ tag, silenced, disabled }))),
    matches: () => false,
  }
}
const press = (e, t) => e.docListeners.pointerdown.forEach(fn => fn({ button: 0, isPrimary: true, target: t }))

test('alas-client pide el sonido en PC y en celular; no con data-sound="off"', () => {
  assert.equal(soundScripts(env().appended).length, 0) // todavía no corrió
  for (const opts of [{}, { fine: false }]) {
    const e = env(opts); vm.runInContext(CLIENT, e.win)
    assert.equal(soundScripts(e.appended).length, 1, JSON.stringify(opts))
  }
  const off = env({ dataset: { sound: 'off' } }); vm.runInContext(CLIENT, off.win)
  assert.equal(soundScripts(off.appended).length, 0)
})

test('arranca encendido, suena al apretar y no sobre el mapa ni en data-sound="off"', () => {
  const e = env(); e.doc.currentScript = null
  vm.runInContext(SOUND, e.win)
  const S = e.win.AlasSound
  assert.equal(S.enabled(), true)
  FakeAudio.tones = 0
  press(e, target())
  assert.ok(FakeAudio.tones > 0, 'suena con un botón')
  const n = FakeAudio.tones
  e.win.performance.now = () => 200000
  press(e, target({ tag: 'CANVAS' }))
  press(e, target({ silenced: true }))
  press(e, target({ disabled: true }))
  assert.equal(FakeAudio.tones, n, 'mapa, silenciado y deshabilitado no suenan')
})

test('la casilla Sonido lo apaga, se recuerda y vuelve a prender', () => {
  const e = env(); e.doc.currentScript = null
  vm.runInContext(SOUND, e.win)
  const S = e.win.AlasSound
  S.setEnabled(false)
  assert.equal(S.enabled(), false)
  assert.equal(e.win.localStorage.getItem('alas.sound'), 'off')
  FakeAudio.tones = 0
  press(e, target())
  assert.equal(S.play('ok'), false)
  assert.equal(FakeAudio.tones, 0, 'apagado no suena')
  S.setEnabled(true)
  assert.equal(e.win.localStorage.getItem('alas.sound'), 'on')
  assert.equal(S.play('ok'), true)

  const guardado = env({ saved: { 'alas.sound': 'off' } }); guardado.doc.currentScript = null
  vm.runInContext(SOUND, guardado.win)
  assert.equal(guardado.win.AlasSound.enabled(), false, 'la próxima carga sigue apagado')
})

test('el aviso del launcher (alas-launcher:prefs) se aplica solo si viene del launcher', () => {
  const e = env({ framed: true })
  vm.runInContext(CLIENT, e.win)
  e.doc.currentScript = null
  vm.runInContext(SOUND, e.win)
  const send = (origin, source, data) => e.winListeners.message.forEach(fn => fn({ origin, source, data }))
  send('https://otro.example', e.parent, { type: 'alas-launcher:prefs', sound: false })
  send(LAUNCHER, {}, { type: 'alas-launcher:prefs', sound: false })
  assert.equal(e.win.AlasSound.enabled(), true, 'ni otro dominio ni otra ventana')
  send(LAUNCHER, e.parent, { type: 'alas-launcher:prefs', sound: false })
  assert.equal(e.win.AlasSound.enabled(), false)
  assert.equal(e.win.localStorage.getItem('alas.sound'), 'off')
  send(LAUNCHER, e.parent, { type: 'alas-launcher:prefs', sound: true })
  assert.equal(e.win.AlasSound.enabled(), true)
})

test('Modo noche: el aviso del launcher pinta data-alas-theme y se recuerda', () => {
  const e = env({ framed: true })
  vm.runInContext(CLIENT, e.win)
  const html = e.doc.documentElement
  const send = (data) => e.winListeners.message.forEach(fn => fn({ origin: LAUNCHER, source: e.parent, data }))
  assert.equal(e.win.Alas.theme(), 'day')
  send({ type: 'alas-launcher:prefs', night: true })
  assert.equal(html.getAttribute('data-alas-theme'), 'night')
  assert.equal(e.win.Alas.theme(), 'night')
  assert.equal(e.win.localStorage.getItem('alas.night'), 'on')
  assert.ok(e.win.__events.includes('alas:theme'), 'avisa con el evento alas:theme')
  send({ type: 'alas-launcher:prefs', night: false })
  assert.equal(html.getAttribute('data-alas-theme'), null)

  const guardado = env({ saved: { 'alas.night': 'on' } })
  vm.runInContext(CLIENT, guardado.win)
  assert.equal(guardado.doc.documentElement.getAttribute('data-alas-theme'), 'night', 'la próxima carga arranca de noche')
})

// Con OfflineAudioContext y Audio, el sonido se arma una vez y sale por audio común: el primer
// clic no abre la placa de sonido (new AudioContext congelaba la página 150 a 500 ms).
function armed(playResult) {
  const e = env({})
  const st = { live: 0, rendered: 0, played: 0 }
  class Offline extends FakeAudio {
    constructor(ch, n) { super(); this.n = n }
    startRendering() { st.rendered++; return Promise.resolve({ getChannelData: () => new Float32Array(this.n) }) }
  }
  e.win.OfflineAudioContext = Offline
  e.win.Float32Array = Float32Array
  e.win.AudioContext = class extends FakeAudio { constructor() { super(); st.live++ } }
  e.win.Audio = class { play() { st.played++; return playResult() } }
  e.win.URL = Object.assign(function () {}, { createObjectURL: () => 'blob:x' })
  vm.runInContext(SOUND, e.win)
  return { ...e, st }
}
const settle = () => new Promise(r => setImmediate(r))

test('el sonido armado no abre la placa de sonido y se arma una sola vez', async () => {
  const e = armed(() => Promise.resolve())
  let t = 1000
  e.win.Date = { now: () => (t += 100) }
  press(e, target()); await settle()
  press(e, target()); await settle()
  assert.deepEqual(e.st, { live: 0, rendered: 1, played: 2 })
})

test('si el módulo no acepta el audio armado, suena con Web Audio como antes', async () => {
  const e = armed(() => Promise.reject(Object.assign(new Error('x'), { name: 'NotSupportedError' })))
  press(e, target()); await settle()
  assert.equal(e.st.live, 1)
})

test('si el navegador todavía no deja sonar, no insiste por otro camino', async () => {
  const e = armed(() => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })))
  press(e, target()); await settle()
  assert.equal(e.st.live, 0)
})
