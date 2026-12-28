// Versión del cursor y del sonido (/client/version.json) y scripts del cliente que se revisan en
// cada carga (ETag + 304): así el launcher instalado se entera de un cursor nuevo y, al recargar,
// lo trae de verdad (28 dic 2026). No necesita base: llama directo al worker.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker from '../src/index.js'

const API = 'https://alas-api.example'
const get = (path, headers = {}) => worker.fetch(new Request(API + path, { headers: { Origin: 'https://launcher.example', ...headers } }), {}, {})

test('version.json da una huella del cursor y otra del sonido, sin caché y con CORS abierto', async () => {
  const r = await get('/client/version.json')
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('cache-control'), 'no-store')
  assert.ok(r.headers.get('access-control-allow-origin'))
  const v = await r.json()
  assert.match(v.cursor, /^[0-9a-z]{4,}$/)
  assert.match(v.sound, /^[0-9a-z]{4,}$/)
  assert.notEqual(v.cursor, v.sound)
  assert.deepEqual(await (await get('/client/version.json')).json(), v, 'la misma publicación da la misma huella')
})

for (const [file, key] of [['alas-cursor.js', 'cursor'], ['alas-sound.js', 'sound'], ['alas-client.js', null]]) {
  test(`${file}: se revisa en cada carga y responde 304 si no cambió`, async () => {
    const r = await get('/client/' + file)
    assert.equal(r.status, 200)
    assert.equal(r.headers.get('cache-control'), 'no-cache')
    const etag = r.headers.get('etag')
    assert.match(etag, /^"[0-9a-z]+"$/)
    assert.ok((await r.text()).length > 1000)
    if (key) assert.equal(etag, `"${(await (await get('/client/version.json')).json())[key]}"`, 'el ETag es la huella de version.json')
    const igual = await get('/client/' + file, { 'If-None-Match': etag })
    assert.equal(igual.status, 304)
    assert.equal(await igual.text(), '')
    assert.equal((await get('/client/' + file, { 'If-None-Match': 'W/' + etag })).status, 304, 'ETag débil (comprimido)')
    assert.equal((await get('/client/' + file, { 'If-None-Match': '"otra"' })).status, 200)
  })
}
