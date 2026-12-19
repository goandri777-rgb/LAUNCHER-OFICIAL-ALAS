// alas-client.js con varios launchers (data-launcher con lista): qué padre se
// acepta dentro del iframe, a quién se le pide el token y a dónde se vuelve.
// Corre el script real en un contexto vm con un window/document mínimos.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const SOURCE = readFileSync(new URL('../src/client/alas-client.js', import.meta.url), 'utf8')
const TAWNY = 'https://launcher-tawny.vercel.app'
const OFICIAL = 'https://launcher-oficial-alas.vercel.app'
const AMBOS = `${TAWNY},${OFICIAL}`

function storage(initial = {}) {
  const m = new Map(Object.entries(initial))
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    _map: m,
  }
}

// Monta el cliente. inFrame: el window tiene un padre distinto (que registra postMessage).
function load({ launcher = AMBOS, inFrame = true, ancestor = null, referrer = '', stored = {} } = {}) {
  const posted = []
  const replaced = []
  const listeners = { message: [] }
  const timers = []
  const parent = { postMessage: (data, origin) => posted.push({ data, origin }) }
  const verifyCalls = []
  const win = {
    console,
    URL, URLSearchParams, AbortController, Promise, JSON, Date, Math, Array, Object, String, Number, Error,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail } },
    Blob,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length },
    clearTimeout: () => {},
    localStorage: storage(stored),
    sessionStorage: storage(),
    fetch: async (url, init) => {
      const body = JSON.parse(init.body || '{}')
      verifyCalls.push({ url, body })
      const ok = typeof body.token === 'string' && body.token.startsWith('bueno')
      const payload = { userId: 'u1', name: 'Prueba', role: 'operador', permissions: ['flete'], exp: Date.now() + 3600e3 }
      return { status: 200, json: async () => (ok ? { valid: true, payload } : { valid: false }) }
    },
    history: { state: null, replaceState() {} },
    location: {
      search: '', pathname: '/modulos/flete/', hash: '',
      ancestorOrigins: ancestor ? { length: 1, 0: ancestor } : undefined,
      replace: (u) => replaced.push(u),
    },
    addEventListener: (type, fn) => { (listeners[type] = listeners[type] || []).push(fn) },
    removeEventListener: (type, fn) => { listeners[type] = (listeners[type] || []).filter((f) => f !== fn) },
    dispatchEvent: () => true,
    document: {
      currentScript: { src: 'https://alas-api.example/client/alas-client.js', dataset: { module: 'flete', launcher } },
      referrer,
      visibilityState: 'visible',
      body: { appendChild() {} },
      getElementById: () => null,
      createElement: () => ({ style: {}, setAttribute() {} }),
      addEventListener() {},
    },
  }
  win.window = win
  win.parent = inFrame ? parent : win
  win.top = win.parent
  vm.createContext(win)
  vm.runInContext(SOURCE, win, { filename: 'alas-client.js' })
  const tick = () => new Promise((r) => setImmediate(r))
  return {
    win, parent, posted, replaced, timers, verifyCalls,
    send: async (origin, data, source = parent) => {
      for (const fn of [...(listeners.message || [])]) fn({ origin, data, source })
      for (let i = 0; i < 5; i++) await tick()
    },
    // Vence el plazo de espera del token (10 s) y deja correr las promesas.
    expire: async () => {
      for (const t of timers.filter((t) => t.ms === 10000)) t.fn()
      for (let i = 0; i < 5; i++) await tick()
    },
    settle: async () => { for (let i = 0; i < 10; i++) await tick() },
  }
}

test('lista de launchers: pide el token a cada origen permitido y acepta el de tawny', async () => {
  const c = load()
  await c.settle()
  assert.deepEqual(c.posted.map((p) => p.origin).sort(), [OFICIAL, TAWNY].sort())
  assert.ok(c.posted.every((p) => p.data.type === 'alas-module:need-token'))
  await c.send(TAWNY, { type: 'alas-launcher:token', token: 'bueno-1' })
  assert.equal(await c.win.Alas.ready, true)
  assert.equal(c.win.Alas.launcherUrl(), TAWNY)
  assert.equal(c.win.localStorage.getItem('alas.launcher.origin'), TAWNY)
})

test('lista de launchers: también acepta el token desde launcher-oficial-alas', async () => {
  const c = load()
  await c.settle()
  await c.send(OFICIAL, { type: 'alas-launcher:token', token: 'bueno-2' })
  assert.equal(await c.win.Alas.ready, true)
  assert.equal(c.win.Alas.launcherUrl(), OFICIAL)
})

test('padre no listado: su token se ignora y el módulo queda sin sesión', async () => {
  const c = load()
  await c.settle()
  assert.ok(!c.posted.some((p) => p.origin === 'https://otro.example'))
  await c.send('https://otro.example', { type: 'alas-launcher:token', token: 'bueno-3' })
  await c.expire()
  assert.equal(await c.win.Alas.ready, false)
  assert.equal(c.win.AlasAuthClient.isAuthenticated, false)
  assert.ok(!c.verifyCalls.some((v) => v.body.token === 'bueno-3'), 'no debe verificar tokens de un origen no listado')
})

test('mensaje de un origen listado pero que no es el padre: se ignora', async () => {
  const c = load()
  await c.settle()
  await c.send(TAWNY, { type: 'alas-launcher:token', token: 'bueno-4' }, { postMessage() {} })
  await c.expire()
  assert.equal(await c.win.Alas.ready, false)
})

test('con ancestorOrigins conocido: pide el token solo a ese launcher y rechaza al otro', async () => {
  const c = load({ ancestor: OFICIAL })
  await c.settle()
  assert.deepEqual(c.posted.map((p) => p.origin), [OFICIAL])
  await c.send(TAWNY, { type: 'alas-launcher:token', token: 'bueno-5' })
  assert.ok(!c.verifyCalls.some((v) => v.body.token === 'bueno-5'))
  await c.send(OFICIAL, { type: 'alas-launcher:token', token: 'bueno-6' })
  assert.equal(await c.win.Alas.ready, true)
  assert.equal(c.win.Alas.launcherUrl(), OFICIAL)
})

test('aviso de pestaña activa: solo del padre listado', async () => {
  const c = load()
  await c.settle()
  await c.send('https://otro.example', { type: 'alas-launcher:active', active: false })
  assert.equal(c.win.Alas.isActive(), true)
  await c.send(TAWNY, { type: 'alas-launcher:active', active: false })
  assert.equal(c.win.Alas.isActive(), false)
})

test('fuera del iframe sin sesión: vuelve al launcher por defecto (launcher-oficial-alas)', async () => {
  const c = load({ inFrame: false })
  await c.settle()
  assert.equal(await c.win.Alas.ready, false)
  assert.deepEqual(c.replaced, [OFICIAL])
})

test('fuera del iframe sin sesión: vuelve al último launcher usado en el navegador', async () => {
  const c = load({ inFrame: false, stored: { 'alas.launcher.origin': TAWNY } })
  await c.settle()
  assert.deepEqual(c.replaced, [TAWNY])
})

test('fuera del iframe: el referrer listado manda; uno no listado no', async () => {
  const a = load({ inFrame: false, referrer: TAWNY + '/' })
  await a.settle()
  assert.deepEqual(a.replaced, [TAWNY])
  const b = load({ inFrame: false, referrer: 'https://otro.example/' })
  await b.settle()
  assert.deepEqual(b.replaced, [OFICIAL])
})

test('compatibilidad: un solo launcher en data-launcher funciona como antes', async () => {
  const c = load({ launcher: OFICIAL })
  await c.settle()
  assert.deepEqual(c.posted.map((p) => p.origin), [OFICIAL])
  await c.send(TAWNY, { type: 'alas-launcher:token', token: 'bueno-7' })
  await c.send(OFICIAL, { type: 'alas-launcher:token', token: 'bueno-8' })
  assert.equal(await c.win.Alas.ready, true)
  assert.ok(!c.verifyCalls.some((v) => v.body.token === 'bueno-7'))
  const solo = load({ launcher: TAWNY, inFrame: false })
  await solo.settle()
  assert.deepEqual(solo.replaced, [TAWNY], 'si el defecto no está en la lista, el primero de la lista')
})

test('separadores: espacios y comas, sin duplicados ni basura', async () => {
  const c = load({ launcher: ` ${TAWNY}/  ,, ${OFICIAL} no-es-url ${TAWNY} ` })
  await c.settle()
  assert.deepEqual(c.posted.map((p) => p.origin).sort(), [OFICIAL, TAWNY].sort())
})
