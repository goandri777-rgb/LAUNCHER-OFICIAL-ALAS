// Tests del adaptador Postgres (API de D1) sobre PGlite real (sin servidor) y del
// driver pg.Pool con un pool falso.
//   node --test test/postgres-adapter.test.mjs
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import {
  translateSql, splitStatements, toParam, wrapPgError, keyColumnsFromDetail,
  createPostgresDatabase, pgPoolConfig,
} from '../src/lib/db/postgres.js'
import { openPglite, createPgliteDatabase } from '../src/lib/db/pglite.js'
import { isUniqueViolation, uniqueViolationTarget } from '../src/lib/db/errors.js'
import { withDatabases, releaseDatabases, closeAllPools, DB_SCHEMAS } from '../src/lib/db/index.js'
import { upsertSql, insertIgnoreSql, isPostgres, jsonText, jsonEachSql, likeCi } from '../src/lib/db/dialect.js'

// Schema mínimo de prueba: dos schemas con una tabla del mismo nombre.
const SETUP = `
CREATE SCHEMA core;
CREATE SCHEMA caja;
CREATE TABLE core.items (
  id bigserial PRIMARY KEY,
  nombre text NOT NULL,
  email text UNIQUE,
  cant integer,
  precio numeric(12,2),
  activo boolean DEFAULT true,
  datos jsonb,
  archivo bytea,
  fecha date,
  creado timestamp,
  creado_tz timestamptz
);
CREATE TABLE core.pares (a text, b text, v integer, PRIMARY KEY (a, b));
CREATE TABLE core.conf (clave text PRIMARY KEY, valor text, CONSTRAINT valor_corto CHECK (length(valor) < 10));
CREATE TABLE caja.items (id integer PRIMARY KEY, nombre text NOT NULL);
INSERT INTO caja.items (id, nombre) VALUES (1, 'de caja');
`

const handle = openPglite({ schemaDir: null, seedDir: null, setupSql: SETUP })
const core = createPgliteDatabase({ schema: 'core', handle: await handle })
const caja = createPgliteDatabase({ schema: 'caja', handle: await handle })

after(async () => {
  await (await handle).close()
  await closeAllPools()
})

// ── traducción ──────────────────────────────────────────────────────────────

test('traducción: ? → $n fuera de literales, identificadores y comentarios', () => {
  const sql = `SELECT '?', 'it''s ?', E'\\'?', "col?", ? -- coment ?
  /* bloque ? /* anidado ? */ sigue ? */ , $$ ? $$, $tag$ ? $tag$, ? ;`
  const { text, params } = translateSql(sql)
  assert.equal(params, 2)
  assert.equal(text, `SELECT '?', 'it''s ?', E'\\'?', "col?", $1 -- coment ?
  /* bloque ? /* anidado ? */ sigue ? */ , $$ ? $$, $tag$ ? $tag$, $2 ;`)
})

test('traducción: en literal normal la \\ no escapa (standard_conforming_strings)', () => {
  assert.deepEqual(translateSql(`SELECT 'C:\\', ?`), { text: `SELECT 'C:\\', $1`, params: 1 })
})

test('traducción: ?NNN reusa el parámetro; ? sigue al mayor visto (SQLite)', () => {
  assert.deepEqual(translateSql('SELECT ?2, ?1, ?2, ?'), { text: 'SELECT $2, $1, $2, $3', params: 3 })
  assert.deepEqual(translateSql('a = ?1 OR b = ?1'), { text: 'a = $1 OR b = $1', params: 1 })
  assert.throws(() => translateSql('SELECT ?0'), /parámetro inválido/)
})

test('traducción: backticks → comillas dobles (también con " adentro); $1 y :: intactos', () => {
  assert.equal(translateSql('SELECT `order`, `a"b`, `x``y` FROM `t` WHERE c = ?::int').text,
    'SELECT "order", "a""b", "x`y" FROM "t" WHERE c = $1::int')
  assert.equal(translateSql("SELECT '`no`', \"`tampoco`\"").text, "SELECT '`no`', \"`tampoco`\"")
  assert.equal(translateSql('SELECT d #>> ?').text, 'SELECT d #>> $1')
})

test('splitStatements: respeta literales, $$ y comentarios', () => {
  assert.deepEqual(splitStatements(`CREATE TABLE a (x text DEFAULT ';'); -- ; no
    DO $$ BEGIN PERFORM 1; END $$; /* ; */ ;  ;`), [
    `CREATE TABLE a (x text DEFAULT ';')`,
    `-- ; no\n    DO $$ BEGIN PERFORM 1; END $$`,
  ])
})

test('bind: tipos aceptados y rechazados como en D1', () => {
  assert.equal(toParam(true), 1)
  assert.equal(toParam(false), 0)
  assert.equal(toParam(null), null)
  assert.equal(toParam(12.5), 12.5)
  assert.equal(toParam(9007199254740993n), '9007199254740993')
  assert.ok(Buffer.isBuffer(toParam(new Uint8Array([1, 2]))))
  assert.deepEqual([...toParam(new Uint8Array([7, 8]).buffer)], [7, 8])
  for (const bad of [undefined, {}, [1], new Date(), NaN, Infinity]) {
    assert.throws(() => core.prepare('SELECT ?').bind(bad), /D1_TYPE_ERROR/)
  }
})

test('dialect.js reconoce el adaptador', () => {
  assert.equal(core.dialect, 'postgres')
  assert.ok(isPostgres(core))
  assert.match(jsonText(core, 'datos', 'a.b'), /#>> '\{a,b\}'/)
  assert.match(jsonEachSql(core), /jsonb_array_elements_text/)
  assert.equal(likeCi(core, 'nombre'), 'nombre ILIKE ?')
})

// ── PGlite: API D1 ──────────────────────────────────────────────────────────

test('run: INSERT con y sin RETURNING, changes y last_row_id', async () => {
  const r1 = await core.prepare('INSERT INTO items (nombre, email, cant) VALUES (?, ?, ?)').bind('uno', 'uno@x', 1).run()
  assert.equal(r1.success, true)
  assert.equal(r1.meta.changes, 1)
  assert.equal(r1.meta.last_row_id, null)
  assert.deepEqual(r1.results, [])
  const r2 = await core.prepare('INSERT INTO items (nombre, email, cant) VALUES (?, ?, ?) RETURNING id, nombre').bind('dos', 'dos@x', 2).run()
  assert.equal(r2.meta.changes, 1)
  assert.equal(typeof r2.meta.last_row_id, 'number')
  assert.deepEqual(r2.results, [{ id: r2.meta.last_row_id, nombre: 'dos' }])
  const r3 = await core.prepare("UPDATE items SET cant = cant + 10 WHERE nombre IN ('uno', 'dos')").run()
  assert.equal(r3.meta.changes, 2)
  assert.equal(r3.meta.rows_written, 2)
  const r4 = await core.prepare('DELETE FROM items WHERE nombre = ?').bind('no-existe').run()
  assert.equal(r4.meta.changes, 0)
})

test('tipos devueltos: int8/numeric como number, fechas y JSON como texto, bool 1/0, bytea', async () => {
  await core.prepare(`INSERT INTO items (nombre, precio, activo, datos, archivo, fecha, creado, creado_tz)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind('tipos', 1234.5, false, '{"a":{"b":7}}', new Uint8Array([0, 255]), '2026-12-18', '2026-12-18 10:20:30', '2026-12-18T10:20:30.000Z').run()
  const row = await core.prepare(`SELECT id, precio, activo, datos, archivo, fecha, creado, creado_tz,
      ${jsonText(core, 'datos', 'a.b')} AS ab,
      (SELECT COUNT(*) FROM items) AS n, (SELECT SUM(cant) FROM items) AS suma,
      9007199254740993::int8 AS grande, 2.5::float8 AS f
    FROM items WHERE nombre = ?`).bind('tipos').first()
  assert.equal(typeof row.id, 'number')
  assert.equal(row.precio, 1234.5)
  assert.equal(row.activo, 0)
  assert.equal(row.datos, '{"a": {"b": 7}}')
  assert.equal(row.ab, '7')
  assert.deepEqual([...row.archivo], [0, 255])
  assert.equal(row.fecha, '2026-12-18')
  assert.equal(row.creado, '2026-12-18 10:20:30')
  assert.equal(typeof row.creado_tz, 'string')
  assert.equal(typeof row.n, 'number')
  assert.equal(typeof row.suma, 'number')
  assert.equal(row.grande, '9007199254740993')
  assert.equal(row.f, 2.5)
  // booleano JS bindeado como 1/0 sobre columna boolean
  const act = await core.prepare('SELECT COUNT(*) AS n FROM items WHERE activo = ?').bind(true).first('n')
  assert.equal(typeof act, 'number')
})

test('first/all/raw', async () => {
  assert.equal(await core.prepare('SELECT nombre FROM items WHERE id = -1').first(), null)
  assert.equal(await core.prepare('SELECT 5 AS n').first('n'), 5)
  await assert.rejects(core.prepare('SELECT 5 AS n').first('x'), /D1_COLUMN_NOTFOUND/)
  const all = await core.prepare('SELECT nombre FROM items WHERE nombre IN (?, ?) ORDER BY nombre').bind('dos', 'uno').all()
  assert.deepEqual(all.results, [{ nombre: 'dos' }, { nombre: 'uno' }])
  assert.equal(all.meta.rows_read, 2)
  assert.equal(all.meta.changes, 0)
  assert.deepEqual(await core.prepare('SELECT 1 AS a, ? AS b').bind('x').raw(), [[1, 'x']])
  assert.deepEqual(await core.prepare('SELECT 1 AS a, 2 AS a').raw({ columnNames: true }), [['a', 'a'], [1, 2]])
  assert.deepEqual(await core.prepare("UPDATE items SET cant = cant WHERE nombre = 'uno'").raw(), [])
})

test('cantidad de parámetros incorrecta y statement inmutable', async () => {
  const base = core.prepare('SELECT ?::int AS n')
  const bound = base.bind(3)
  assert.notEqual(base, bound)
  assert.ok(Object.isFrozen(bound))
  assert.equal(await bound.first('n'), 3)
  await assert.rejects(base.all(), /Wrong number of parameter bindings/)
  await assert.rejects(core.prepare('SELECT ?::int').bind(1, 2).all(), /Wrong number of parameter bindings/)
  assert.equal(await core.prepare('SELECT ?2::int - ?1::int AS d').bind(1, 10).first('d'), 9)
})

test('batch: commit de todo o rollback de todo', async () => {
  const ok = await core.batch([
    core.prepare('INSERT INTO pares (a, b, v) VALUES (?, ?, ?)').bind('x', '1', 1),
    core.prepare('INSERT INTO pares (a, b, v) VALUES (?, ?, ?) RETURNING v').bind('x', '2', 2),
    core.prepare("SELECT COUNT(*) AS n FROM pares WHERE a = 'x'"),
  ])
  assert.equal(ok.length, 3)
  assert.equal(ok[0].meta.changes, 1)
  assert.deepEqual(ok[1].results, [{ v: 2 }])
  assert.deepEqual(ok[2].results, [{ n: 2 }])
  await assert.rejects(core.batch([
    core.prepare('INSERT INTO pares (a, b, v) VALUES (?, ?, ?)').bind('y', '1', 1),
    core.prepare('INSERT INTO pares (a, b, v) VALUES (?, ?, ?)').bind('x', '1', 9),  // duplicado
  ]), err => isUniqueViolation(err))
  assert.equal(await core.prepare("SELECT COUNT(*) AS n FROM pares WHERE a = 'y'").first('n'), 0)
  assert.deepEqual(await core.batch([]), [])
  await assert.rejects(core.batch([caja.prepare('SELECT 1')]), /schema caja/)
  // error de bind antes de abrir la transacción
  await assert.rejects(core.batch([core.prepare('SELECT ?')]), /Wrong number/)
  // la conexión sigue sana después del rollback
  assert.equal(await core.prepare('SELECT 1 AS n').first('n'), 1)
})

test('ON CONFLICT: upsertSql e insertIgnoreSql de dialect.js', async () => {
  const up = upsertSql(core, 'pares', ['a', 'b', 'v'], ['a', 'b'])
  await core.prepare(up).bind('u', '1', 1).run()
  const r = await core.prepare(up).bind('u', '1', 5).run()
  assert.equal(r.meta.changes, 1)
  assert.equal(await core.prepare("SELECT v FROM pares WHERE a = 'u'").first('v'), 5)
  const ign = insertIgnoreSql(core, 'pares', ['a', 'b', 'v'])
  const r2 = await core.prepare(ign).bind('u', '1', 99).run()
  assert.equal(r2.meta.changes, 0)
  assert.equal(await core.prepare("SELECT v FROM pares WHERE a = 'u'").first('v'), 5)
})

test('duplicados: isUniqueViolation / uniqueViolationTarget sin filtrar el valor', async () => {
  const secreto = 'secreto-42@correo.test'
  await core.prepare('INSERT INTO items (nombre, email) VALUES (?, ?)').bind('a', secreto).run()
  const err = await core.prepare('INSERT INTO items (nombre, email) VALUES (?, ?)').bind('b', secreto).run().catch(e => e)
  assert.ok(err instanceof Error)
  assert.equal(err.code, '23505')
  assert.ok(isUniqueViolation(err))
  assert.equal(uniqueViolationTarget(err), 'items.email')
  assert.match(err.message, /^UNIQUE constraint failed: items\.email/)
  assert.ok(!JSON.stringify({ m: err.message, s: err.stack, ...err }).includes('secreto-42'), 'el valor duplicado no debe aparecer')
  assert.equal(err.detail, undefined)
  // clave compuesta
  const e2 = await core.prepare("INSERT INTO pares (a, b, v) VALUES ('x', '1', 0)").run().catch(e => e)
  assert.equal(uniqueViolationTarget(e2), 'pares.a, pares.b')
  // error crudo de Postgres (sin pasar por el adaptador)
  const raw = Object.assign(new Error('duplicate key value violates unique constraint "items_email_key"'),
    { code: '23505', table: 'items', constraint: 'items_email_key', detail: `Key (email)=(${secreto}) already exists.` })
  assert.ok(isUniqueViolation(raw))
  assert.equal(uniqueViolationTarget(raw), 'items.email')
  assert.deepEqual(keyColumnsFromDetail('Key (lower(email::text))=(x)=(y) already exists.'), ['lower(email::text)'])
  // SQLite sigue igual
  const sqlite = new Error('D1_ERROR: UNIQUE constraint failed: usuarios.email: SQLITE_CONSTRAINT')
  assert.ok(isUniqueViolation(sqlite))
  assert.equal(uniqueViolationTarget(sqlite), 'usuarios.email')
  assert.equal(isUniqueViolation(new Error('otra cosa')), false)
})

test('otros errores: prefijos estilo SQLite, code SQLSTATE, sin SQL ni detalle', async () => {
  const nn = await core.prepare('INSERT INTO items (nombre) VALUES (?)').bind(null).run().catch(e => e)
  assert.equal(nn.code, '23502')
  assert.match(nn.message, /^NOT NULL constraint failed: items\.nombre/)
  const ck = await core.prepare('INSERT INTO conf (clave, valor) VALUES (?, ?)').bind('k', 'valor-muy-largo-privado').run().catch(e => e)
  assert.equal(ck.code, '23514')
  assert.match(ck.message, /^CHECK constraint failed: valor_corto/)
  assert.ok(!ck.message.includes('valor-muy-largo-privado'))
  const sx = await core.prepare('SELEC 1').all().catch(e => e)
  assert.equal(sx.code, '42601')
  assert.equal(sx.alasDialect, 'postgres')
  assert.equal(wrapPgError(sx), sx)
})

test('search_path por schema: misma tabla en core y caja', async () => {
  const deCaja = await caja.prepare('SELECT nombre FROM items').all()
  assert.deepEqual(deCaja.results, [{ nombre: 'de caja' }])
  const n = await core.prepare("SELECT COUNT(*) AS n FROM items WHERE nombre = 'de caja'").first('n')
  assert.equal(n, 0)
  // alternando en paralelo (PGlite serializa con candado)
  const res = await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? caja : core)
    .prepare("SELECT current_schema() AS s").first('s')))
  assert.deepEqual(res, Array.from({ length: 10 }, (_, i) => (i % 2 ? 'caja' : 'core')))
})

test('exec: script multi-sentencia en el schema del binding', async () => {
  const r = await caja.exec(`CREATE TABLE extra (id int PRIMARY KEY, t text DEFAULT ';');
    INSERT INTO extra (id) VALUES (1); -- comentario ;
    INSERT INTO extra (id) VALUES (2);`)
  assert.equal(r.count, 3)
  assert.equal(await caja.prepare('SELECT COUNT(*) AS n FROM caja.extra').first('n'), 2)
  assert.equal(await core.prepare("SELECT to_regclass('core.extra') IS NULL AS no").first('no'), 1)
  assert.equal((await core.exec('  -- nada\n')).count, 0)
})

// ── driver pg.Pool (pool falso, sin servidor) ──────────────────────────────

function fakePool(handler = () => ({ rows: [], fields: [], rowCount: 0, command: 'SELECT' })) {
  const log = []
  const released = []
  let n = 0
  const pool = {
    log, released,
    async connect() {
      const id = ++n
      return {
        id,
        async query(q) {
          const text = typeof q === 'string' ? q : q.text
          log.push(`${id}: ${text}`)
          return handler(text, q)
        },
        release(err) { released.push(err ? 'destroy' : 'ok') },
      }
    },
  }
  return pool
}

test('pg driver modo sesión: SET search_path una vez por conexión', async () => {
  const pool = fakePool()
  const db = createPostgresDatabase({ pool, schema: 'flete', mode: 'session' })
  await db.prepare('SELECT ?').bind(1).all()
  assert.deepEqual(pool.log, ['1: SET search_path TO "flete", public', '1: SELECT $1'])
  await db.batch([db.prepare('SELECT 1'), db.prepare('SELECT 2')])
  assert.deepEqual(pool.log.slice(2), ['2: SET search_path TO "flete", public', '2: BEGIN', '2: SELECT 1', '2: SELECT 2', '2: COMMIT'])
})

test('pg driver modo transacción: SET LOCAL dentro de BEGIN…COMMIT; rollback y re-lanza', async () => {
  const pool = fakePool((text) => {
    if (text === 'BOOM') throw Object.assign(new Error('falla'), { code: '22012' })
    return { rows: [{ id: 7 }], fields: [{ name: 'id' }], rowCount: 1, command: 'INSERT' }
  })
  const db = createPostgresDatabase({ pool, schema: 'caja', mode: 'transaction' })
  const r = await db.prepare('INSERT INTO t VALUES (1) RETURNING id').run()
  assert.equal(r.meta.last_row_id, 7)
  assert.deepEqual(pool.log, ['1: BEGIN; SET LOCAL search_path TO "caja", public', '1: INSERT INTO t VALUES (1) RETURNING id', '1: COMMIT'])
  const err = await db.batch([db.prepare('SELECT 1'), db.prepare('BOOM')]).catch(e => e)
  assert.equal(err.code, '22012')
  assert.equal(pool.log.at(-1), '2: ROLLBACK')
  assert.deepEqual(pool.released, ['ok', 'ok'])
})

test('pgPoolConfig: modo por puerto, ssl, sin la URL en errores', () => {
  const url = 'postgresql://postgres.abc:Cl%40ve-Secreta@aws-0-sa-east-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true'
  const c = pgPoolConfig({ connectionString: url })
  assert.equal(c.mode, 'transaction')
  assert.equal(c.pool.max, 3)
  assert.equal(c.pool.idleTimeoutMillis, 10_000)
  assert.deepEqual(c.pool.ssl, { rejectUnauthorized: false })
  assert.ok(!/sslmode|pgbouncer/.test(c.pool.connectionString))
  assert.equal(pgPoolConfig({ connectionString: url.replace(':6543', ':5432') }).mode, 'session')
  assert.equal(pgPoolConfig({ connectionString: url, mode: 'session' }).mode, 'session')
  assert.equal(pgPoolConfig({ connectionString: 'postgres://u:p@localhost/db?sslmode=disable' }).pool.ssl, false)
  assert.equal(pgPoolConfig({ connectionString: url, ca: '-----BEGIN CERTIFICATE-----\\nX' }).pool.ssl.rejectUnauthorized, true)
  const bad = (() => { try { pgPoolConfig({ connectionString: 'no es url Cl@ve-Secreta' }) } catch (e) { return e } })()
  assert.ok(bad && !bad.message.includes('Secreta'))
  assert.throws(() => pgPoolConfig({ connectionString: url, mode: 'x' }), /DATABASE_POOL_MODE/)
})

// ── withDatabases ──────────────────────────────────────────────────────────

test('withDatabases: D1 intacto, postgres y pglite con su schema', async () => {
  const d1 = { DB: { d1: true } }
  assert.equal(withDatabases(d1), d1)
  assert.equal(withDatabases({ ...d1, DB_ENGINE: 'sqlite' }).DB, d1.DB)
  assert.throws(() => withDatabases({ DB_ENGINE: 'postgres' }), /DATABASE_URL/)
  const env = { DB_ENGINE: 'postgres', DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/postgres', FILES: 'kv' }
  const a = withDatabases(env)
  assert.equal(a.FILES, 'kv')
  for (const [binding, schema] of Object.entries(DB_SCHEMAS)) {
    assert.equal(a[binding].dialect, 'postgres')
    assert.equal(a[binding].schema, schema)
  }
  assert.equal(a.DB.schema, 'core')
  assert.equal(a.DB_PERSONAL.schema, 'personal')
  assert.equal(withDatabases(env).DB, a.DB, 'bindings reutilizados entre requests')
  await releaseDatabases(a)
  const p = withDatabases({ DB_ENGINE: 'pglite' })
  assert.equal(p.DB_CAJA.schema, 'caja')
  assert.equal(p.DB_CAJA.dialect, 'postgres')
})
