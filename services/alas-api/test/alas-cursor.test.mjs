// Cursor ALAS (src/client/alas-cursor.js) y su carga desde alas-client.js: solo en PC con mouse y
// nunca con data-cursor="off". Corre los scripts reales en un contexto vm con window/document mínimos.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const CLIENT = readFileSync(new URL('../src/client/alas-client.js', import.meta.url), 'utf8')
const CURSOR = readFileSync(new URL('../src/client/alas-cursor.js', import.meta.url), 'utf8')
const API = 'https://alas-api.example'

function storage() { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) } }

function env({ fine = true, dataset = {} } = {}) {
  const appended = [], listeners = {}, clases = new Set(), attrs = {}, imagenes = []
  const el = (tag) => ({ tagName: tag.toUpperCase(), style: {}, dataset: {}, setAttribute() {}, hasAttribute: () => false,
    getContext: () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true } }) })
  const doc = {
    currentScript: { src: API + '/client/alas-client.js', dataset: { module: 'flete', launcher: 'https://launcher.example', ...dataset }, hasAttribute: () => false },
    referrer: '', visibilityState: 'visible', documentElement: { classList: { add: (c) => clases.add(c), remove: (c) => clases.delete(c) }, setAttribute: (k, v) => { attrs[k] = v }, removeAttribute: (k) => { delete attrs[k] } },
    head: { appendChild: (n) => appended.push(n) }, body: { appendChild: (n) => appended.push(n) },
    getElementById: () => null, createElement: el, addEventListener() {}, elementFromPoint: () => null,
  }
  const win = {
    console, URL, URLSearchParams, AbortController, Promise, JSON, Date, Math, Array, Object, String, Number, Error, Map, Set, Proxy,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail } },
    Blob, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 1, performance: { now: () => 0 },
    localStorage: storage(), sessionStorage: storage(),
    fetch: async () => ({ status: 200, json: async () => ({ valid: false }) }),
    history: { state: null, replaceState() {} },
    location: { search: '', pathname: '/modulos/flete/', hash: '', replace() {} },
    addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn) }, removeEventListener() {}, dispatchEvent: () => true,
    matchMedia: (q) => ({ matches: /pointer: fine/.test(q) ? fine : false, addEventListener() {}, removeEventListener() {} }),
    Image: class { constructor() { imagenes.push(this) } },
    document: doc,
  }
  win.window = win; win.parent = win; win.top = win
  vm.createContext(win)
  return { win, doc, appended, listeners, clases, attrs, imagenes }
}

test('alas-client pide el cursor en una PC con mouse', () => {
  const { win, appended } = env()
  vm.runInContext(CLIENT, win)
  const s = appended.find(n => n.tagName === 'SCRIPT' && String(n.src).endsWith('/client/alas-cursor.js'))
  assert.ok(s, 'agrega el <script> del cursor')
  assert.equal(s.src, API + '/client/alas-cursor.js')
})

test('no lo pide en pantallas táctiles ni con data-cursor="off"', () => {
  for (const opts of [{ fine: false }, { dataset: { cursor: 'off' } }]) {
    const { win, appended } = env(opts)
    vm.runInContext(CLIENT, win)
    // Solo el cursor: alas-client también pide el sonido (alas-sound.test.mjs).
    assert.equal(appended.filter(n => n.tagName === 'SCRIPT' && String(n.src).endsWith('/client/alas-cursor.js')).length, 0, JSON.stringify(opts))
  }
})

test('el cursor arranca solo en PC con mouse y expone su API', () => {
  const pc = env()
  pc.doc.currentScript = null
  vm.runInContext(CURSOR, pc.win)
  const A = pc.win.AlasCursor
  assert.ok(A && A.active, 'arrancó')
  assert.ok(!pc.clases.has('ac'), 'espera a que carguen las imágenes')
  pc.imagenes.forEach(i => i.onload()); assert.ok(pc.clases.has('ac'), 'se pone con las imágenes listas')
  assert.ok(pc.imagenes.length >= 12 && pc.imagenes.every(i => /^data:image\/png;base64,.{100}/.test(i.src)), 'trae sus figuras')
  for (const f of ['start', 'stop', 'loading', 'hint']) assert.equal(typeof A[f], 'function', f)
  assert.equal(A.loading(true), A); assert.equal(A.hint('link'), A); assert.equal(A.hint(null), A)
  A.hint('grab'); assert.equal(pc.attrs['data-ac'], 'grab'); A.hint(null); assert.equal(pc.attrs['data-ac'], undefined)
  A.stop(); assert.equal(A.active, false); assert.ok(!pc.clases.has('ac'))

  const tactil = env({ fine: false })
  tactil.doc.currentScript = null
  vm.runInContext(CURSOR, tactil.win)
  assert.equal(tactil.win.AlasCursor.active, false, 'en táctil no se activa')
})

test('es siempre el cursor del sistema: nunca se esconde ni persigue al mouse', () => {
  const pc = env()
  pc.doc.currentScript = null
  vm.runInContext(CURSOR, pc.win)
  const css = pc.appended.filter(n => n.tagName === 'STYLE').map(n => n.textContent).join('')
  assert.ok(css.includes('cursor:url('), 'usa imágenes')
  assert.ok(!/cursor:\s*none/.test(css), 'sin cursor:none (se congelaba con la página ocupada)')
  for (const ev of ['pointermove', 'mousemove', 'pointerover', 'scroll']) assert.equal(pc.listeners[ev], undefined, ev)
})
