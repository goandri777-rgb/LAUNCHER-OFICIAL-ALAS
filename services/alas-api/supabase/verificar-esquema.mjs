#!/usr/bin/env node
// =====================================================================
// verificar-esquema.mjs · compara el esquema Postgres de supabase/ con el
// esquema SQLite (D1) real y prueba defaults, CHECK, triggers y vistas.
//
//   node supabase/verificar-esquema.mjs [--verbose]        (desde services/alas-api)
//   ALAS_NODE_MODULES=<dir> node supabase/verificar-esquema.mjs
//       usa la PGlite instalada en <dir>/node_modules (p. ej. otra versión de Postgres:
//       @electric-sql/pglite 0.2.x = PG 16, 0.3.x = PG 17, 0.6.x = PG 19).
//
// Qué hace:
//  1. Aplica las migraciones de cada módulo (migrations*/) a una SQLite en memoria
//     (node:sqlite) y lee el esquema real: PRAGMA table_info, index_list/index_xinfo,
//     foreign_key_list, CHECK, triggers y vistas.
//  2. Aplica supabase/schema/*.sql y supabase/seed/*.sql DOS veces (re-ejecutables) en
//     PGlite (Postgres real en WASM) y compara por módulo/schema: tablas, columnas (orden,
//     tipo, NOT NULL, DEFAULT, identidad), PK, UNIQUE, índices (nombre, columnas, DESC,
//     WHERE), FKs (acciones), cantidad de CHECK, triggers, vistas, RLS activo.
//  3. Corre los mismos escenarios (INSERT/UPDATE/DELETE/SELECT) en ambos motores y compara
//     resultado (ok/error) y filas: defaults, CHECK, FKs, triggers, vistas, secuencias.
//  4. Compara el contenido final de todas las tablas (seeds + escenarios) entre motores.
//  5. Chequeos propios de Postgres: formato de fecha = Date#toISOString, nro_acuse con
//     RETURNING, nada creado en public, sintaxis posterior a Postgres 15.
// Sale con código 1 si algo no coincide.
// =====================================================================
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { MODULOS, MIGRACIONES, ROOT, archivoEsquema, archivoSeed, importarPaquete } from './pglite.mjs'

const VERBOSE = process.argv.includes('--verbose')
let errores = 0
let chequeos = 0
const err = (donde, msg) => { errores++; console.log(`  ERROR  ${donde}: ${msg}`) }
const ok = (donde, msg) => { chequeos++; if (VERBOSE) console.log(`  ok     ${donde}: ${msg}`) }
const check = (cond, donde, msg) => cond ? ok(donde, msg) : err(donde, msg)

// ───────────────────────────── normalización ─────────────────────────────
const RE_ISO_MS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
const hoyUTC = () => new Date().toISOString().slice(0, 10)
/** Valor comparable entre motores. Marcas de tiempo "de ahora" e ids aleatorios → marcadores. */
function norm(v) {
  if (v === null || v === undefined) return null
  if (typeof v === 'bigint') return v.toString()
  if (typeof v === 'number') return String(v)
  if (typeof v === 'boolean') return v ? '1' : '0'
  if (v instanceof Uint8Array) return 'x' + Buffer.from(v).toString('hex')
  const s = String(v)
  if (RE_ISO_MS.test(s) && Math.abs(Date.parse(s) - Date.now()) < 3600e3) return '<AHORA>'
  if (s === hoyUTC()) return '<HOY>'
  if (/^[0-9a-f]{32}$/.test(s)) return '<HEX>'
  return s
}
const normFila = (r, cols) => (cols ?? Object.keys(r)).map(c => norm(r[c]))
const ordenar = (filas) => filas.map(f => JSON.stringify(f)).sort()
/** Texto SQL comparable: minúsculas, sin espacios/comillas/paréntesis/casts. */
const normSql = (s) => String(s ?? '').toLowerCase()
  .replace(/::[a-z ]+(\[\])?/g, '').replace(/["`\s()]/g, '').replace(/collate"?c"?/g, '')

// ───────────────────────────── SQLite (D1) ─────────────────────────────
function sqliteModulo(modulo) {
  const db = new DatabaseSync(':memory:')
  const dir = path.join(ROOT, MIGRACIONES[modulo])
  for (const f of readdirSync(dir).filter(n => n.endsWith('.sql')).sort()) db.exec(readFileSync(path.join(dir, f), 'utf8'))
  return db
}

function esquemaSqlite(db) {
  const objs = db.prepare(`SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name`).all()
  const tablas = new Map()
  for (const t of objs.filter(o => o.type === 'table' && !/^(d1_|_cf_)/.test(o.name))) {
    const cols = db.prepare(`SELECT cid, name, type, "notnull" AS nn, dflt_value AS dflt, pk FROM pragma_table_info(?) ORDER BY cid`).all(t.name)
    const pk = cols.filter(c => c.pk > 0).sort((a, b) => a.pk - b.pk).map(c => c.name)
    const autoinc = /AUTOINCREMENT/i.test(t.sql)
    const indices = db.prepare(`SELECT name, "unique" AS u, origin, partial FROM pragma_index_list(?)`).all(t.name).map(ix => {
      const cols = db.prepare(`SELECT cid, name, "desc" AS d, coll, key FROM pragma_index_xinfo(?) WHERE key = 1 ORDER BY seqno`).all(ix.name)
        .map(c => {
          let s = c.cid === -2 ? '<expr>' : c.name
          if (c.coll && c.coll.toUpperCase() === 'NOCASE') s = `lower(${s})`
          return s + (c.d ? ' desc' : '')
        })
      const sql = objs.find(o => o.type === 'index' && o.name === ix.name)?.sql ?? ''
      const where = ix.partial ? (/\bWHERE\b([\s\S]*)$/i.exec(sql)?.[1] ?? '') : ''
      const nocase = db.prepare(`SELECT coll FROM pragma_index_xinfo(?) WHERE key = 1`).all(ix.name).some(c => /nocase/i.test(c.coll ?? ''))
      return { name: ix.name, unique: !!ix.u, origin: ix.origin, cols, where, nocase }
    })
    const fks = new Map()
    for (const f of db.prepare(`SELECT id, seq, "table" AS ref, "from" AS c, "to" AS rc, on_update, on_delete FROM pragma_foreign_key_list(?) ORDER BY id, seq`).all(t.name)) {
      const e = fks.get(f.id) ?? { cols: [], ref: f.ref, refcols: [], onDelete: f.on_delete, onUpdate: f.on_update }
      e.cols.push(f.c); e.refcols.push(f.rc); fks.set(f.id, e)
    }
    const checks = (t.sql.match(/\bCHECK\s*\(/gi) ?? []).length
    const checkCols = new Set([...t.sql.matchAll(/(\w+)\s+IN\s*\(\s*0\s*,\s*1\s*\)/gi)].map(m => m[1]))
    tablas.set(t.name, { name: t.name, sql: t.sql, cols, pk, autoinc, indices, fks: [...fks.values()], checks, checkCols })
  }
  const triggers = objs.filter(o => o.type === 'trigger').map(o => ({ name: o.name, tabla: o.tbl_name }))
  const vistas = objs.filter(o => o.type === 'view').map(o => ({
    name: o.name, cols: db.prepare('SELECT name FROM pragma_table_info(?) ORDER BY cid').all(o.name).map(c => c.name),
  }))
  return { tablas, triggers, vistas }
}

// ───────────────────────────── Postgres (PGlite) ─────────────────────────────
async function esquemaPg(pg, schema) {
  const q = async (sql, p = []) => (await pg.query(sql, p)).rows
  const tablas = new Map()
  const rels = await q(`SELECT c.oid, c.relname, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                        WHERE n.nspname = $1 AND c.relkind = 'r' ORDER BY c.relname`, [schema])
  for (const r of rels) {
    const cols = await q(`SELECT a.attnum, a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS nn,
                                 pg_get_expr(d.adbin, d.adrelid) AS dflt, a.attidentity AS ident
                          FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
                          WHERE a.attrelid = $1 AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`, [r.oid])
    const cons = await q(`SELECT conname, contype, pg_get_constraintdef(oid) AS def, confdeltype, confupdtype,
                                 confrelid::regclass::text AS ref,
                                 (SELECT array_agg(a.attname ORDER BY k.o) FROM unnest(conkey) WITH ORDINALITY k(n, o)
                                    JOIN pg_attribute a ON a.attrelid = conrelid AND a.attnum = k.n) AS cols,
                                 (SELECT array_agg(a.attname ORDER BY k.o) FROM unnest(confkey) WITH ORDINALITY k(n, o)
                                    JOIN pg_attribute a ON a.attrelid = confrelid AND a.attnum = k.n) AS refcols
                          FROM pg_constraint WHERE conrelid = $1`, [r.oid])
    const idx = await q(`SELECT i.relname AS name, x.indisunique AS u, x.indisprimary AS p, pg_get_indexdef(x.indexrelid) AS def
                         FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid WHERE x.indrelid = $1`, [r.oid])
    const indices = idx.map(i => {
      const m = /USING \w+ \(([\s\S]*?)\)(?: WHERE ([\s\S]*))?$/.exec(i.def)
      const cols = splitTop(m?.[1] ?? '').map(s => s.trim().replace(/ (ASC)$/i, '').replace(/"/g, '').toLowerCase())
      return { name: i.name, unique: i.u, primary: i.p, cols, where: m?.[2] ?? '' }
    })
    const trg = await q(`SELECT tgname FROM pg_trigger WHERE tgrelid = $1 AND NOT tgisinternal`, [r.oid])
    tablas.set(r.relname, {
      name: r.relname, rls: r.relrowsecurity, cols, indices, triggers: trg.map(t => t.tgname),
      pk: (cons.find(c => c.contype === 'p')?.cols) ?? [],
      fks: cons.filter(c => c.contype === 'f').map(c => ({ cols: c.cols, ref: c.ref, refcols: c.refcols, del: c.confdeltype, upd: c.confupdtype })),
      checks: cons.filter(c => c.contype === 'c').length,
    })
  }
  const vistas = await q(`SELECT viewname FROM pg_views WHERE schemaname = $1 ORDER BY viewname`, [schema])
  for (const v of vistas) {
    v.cols = (await q(`SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position`, [schema, v.viewname])).map(c => c.column_name)
    v.opts = (await q(`SELECT reloptions FROM pg_class WHERE oid = $1::regclass`, [`${schema}.${v.viewname}`]))[0]?.reloptions ?? []
  }
  return { tablas, vistas }
}

function splitTop(s) {
  const out = []; let depth = 0, cur = '', quote = false
  for (const c of s) {
    if (quote) { cur += c; if (c === "'") quote = false; continue }
    if (c === "'") { quote = true; cur += c; continue }
    if (c === '(') depth++
    if (c === ')') depth--
    if (c === ',' && depth === 0) { out.push(cur); cur = ''; continue }
    cur += c
  }
  if (cur.trim()) out.push(cur)
  return out
}

// ───────────────────────────── comparación de esquema ─────────────────────────────
const EXCEPCION_INDICE = { 'core.login_attempts_lookup_idx': ['username', 'created_at'] }
const ACCION = { a: 'NO ACTION', r: 'RESTRICT', c: 'CASCADE', n: 'SET NULL', d: 'SET DEFAULT' }
const NOW_PG = `to_char((now() AT TIME ZONE 'utc'::text), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text)`
const TODAY_PG = `to_char((now() AT TIME ZONE 'utc'::text), 'YYYY-MM-DD'::text)`
const HEX_PG = `replace((gen_random_uuid())::text, '-'::text, ''::text)`

function claseDefaultSqlite(d) {
  if (d === null || d === undefined) return null
  const s = d.replace(/\s+/g, '')
  if (/strftime\('%Y-%m-%dT%H:%M:%fZ','now'\)/i.test(s)) return 'NOW'
  if (/^\(?date\('now'\)\)?$/i.test(s)) return 'TODAY'
  if (/^\(?lower\(hex\(randomblob\(16\)\)\)\)?$/i.test(s)) return 'HEX'
  return 'lit:' + d.replace(/^\((.*)\)$/s, '$1')
}
function claseDefaultPg(d) {
  if (d === null || d === undefined) return null
  if (d === NOW_PG) return 'NOW'
  if (d === TODAY_PG) return 'TODAY'
  if (d === HEX_PG) return 'HEX'
  return 'lit:' + d.replace(/::(text|bigint|integer|smallint|double precision|numeric)$/, '')
}

function compararEsquema(mod, sq, pg) {
  const nombres = (m) => [...m.keys()].sort().join(', ')
  check(nombres(sq.tablas) === nombres(pg.tablas), `${mod}`, `tablas SQLite=[${nombres(sq.tablas)}] Postgres=[${nombres(pg.tablas)}]`)
  for (const [nombre, s] of sq.tablas) {
    const p = pg.tablas.get(nombre)
    const w = `${mod}.${nombre}`
    if (!p) { err(w, 'no existe en Postgres'); continue }
    // columnas
    const cs = s.cols.map(c => c.name).join(','), cp = p.cols.map(c => c.name).join(',')
    check(cs === cp, w, `columnas y orden (SQLite: ${cs} | Postgres: ${cp})`)
    for (const c of s.cols) {
      const pc = p.cols.find(x => x.name === c.name)
      if (!pc) continue
      const ty = c.type.toUpperCase()
      const esPkIdent = s.autoinc && s.pk.length === 1 && s.pk[0] === c.name
      let esperado
      if (esPkIdent) esperado = ['bigint']
      else if (ty === 'INTEGER') esperado = s.checkCols.has(c.name) ? ['smallint', 'bigint', 'integer'] : ['bigint']
      else if (ty === 'REAL') esperado = ['double precision']
      else if (ty === 'TEXT') esperado = ['text']
      else if (ty === 'NUMERIC') esperado = ['numeric']
      else if (ty === 'BLOB') esperado = ['bytea']
      else esperado = ['?' + ty]
      check(esperado.includes(pc.type), `${w}.${c.name}`, `tipo ${ty} → ${pc.type} (esperado ${esperado.join('|')})`)
      if (pc.type === 'smallint') check(s.checkCols.has(c.name), `${w}.${c.name}`, 'smallint solo para flags 0/1 con CHECK')
      check((pc.ident === 'd') === esPkIdent, `${w}.${c.name}`, `identidad (AUTOINCREMENT=${esPkIdent}, attidentity='${pc.ident}')`)
      const nnEsperado = !!c.nn || s.pk.includes(c.name)
      check(pc.nn === nnEsperado, `${w}.${c.name}`, `NOT NULL ${nnEsperado}`)
      const ds = claseDefaultSqlite(c.dflt), dp = claseDefaultPg(pc.dflt)
      check(ds === dp, `${w}.${c.name}`, `DEFAULT SQLite=${ds} Postgres=${dp}`)
    }
    check(s.pk.join(',') === p.pk.join(','), w, `PRIMARY KEY (${s.pk}) vs (${p.pk})`)
    // UNIQUE (constraint o índice único). NOCASE → simple + lower().
    const uniS = []
    for (const ix of s.indices.filter(i => i.unique && i.origin !== 'pk')) {
      if (ix.nocase) {
        uniS.push(ix.cols.map(x => x.replace(/^lower\((.*)\)$/, '$1')).join(',') + '|')
        uniS.push(ix.cols.join(',') + '|' + normSql(ix.where))
      } else uniS.push(ix.cols.join(',') + '|' + normSql(ix.where))
    }
    const uniP = p.indices.filter(i => i.unique && !i.primary).map(i => i.cols.join(',') + '|' + normSql(i.where))
    check(ordenar(uniS).join(';') === ordenar(uniP).join(';'), w, `UNIQUE SQLite=[${uniS.join('; ')}] Postgres=[${uniP.join('; ')}]`)
    // índices con nombre (CREATE INDEX de las migraciones)
    for (const ix of s.indices.filter(i => i.origin === 'c')) {
      const pi = p.indices.find(i => i.name === ix.name)
      if (!pi) { err(w, `falta el índice ${ix.name}`); continue }
      // Excepción documentada (00_core.sql): la API escribe y busca username en minúsculas con =,
      // así que el índice va sobre la columna (uno sobre lower() no lo usaría esa consulta).
      const esperadas = EXCEPCION_INDICE[`${mod}.${ix.name}`] ?? ix.cols
      check(esperadas.join(',') === pi.cols.join(','), `${w}.${ix.name}`, `columnas (${ix.cols}) vs (${pi.cols})`)
      check(ix.unique === pi.unique, `${w}.${ix.name}`, `unique ${ix.unique}`)
      check(normSql(ix.where) === normSql(pi.where), `${w}.${ix.name}`, `WHERE "${ix.where.trim()}" vs "${pi.where}"`)
    }
    const nombresIdxS = new Set(s.indices.filter(i => i.origin === 'c').map(i => i.name))
    for (const pi of p.indices.filter(i => !i.primary && !/_key$/.test(i.name))) {
      check(nombresIdxS.has(pi.name), w, `índice ${pi.name} existe en SQLite`)
    }
    // FKs
    const fkS = s.fks.map(f => `${f.cols}→${f.ref}(${f.refcols}) del=${f.onDelete} upd=${f.onUpdate}`)
    const fkP = p.fks.map(f => `${f.cols}→${f.ref.replace(/^\w+\./, '')}(${f.refcols}) del=${ACCION[f.del]} upd=${ACCION[f.upd]}`)
    check(ordenar(fkS).join(';') === ordenar(fkP).join(';'), w, `FKs SQLite=[${fkS.join('; ')}] Postgres=[${fkP.join('; ')}]`)
    for (const f of p.fks) check(f.ref.startsWith(`${mod}.`), w, `FK ${f.cols} apunta a ${f.ref} (mismo schema)`)
    check(s.checks === p.checks, w, `cantidad de CHECK SQLite=${s.checks} Postgres=${p.checks}`)
    // triggers
    const trS = sq.triggers.filter(t => t.tabla === nombre).map(t => t.name).sort().join(',')
    check(trS === [...p.triggers].sort().join(','), w, `triggers SQLite=[${trS}] Postgres=[${p.triggers}]`)
    check(p.rls === true, w, 'ROW LEVEL SECURITY activo')
  }
  const vs = sq.vistas.map(v => v.name).sort().join(','), vp = pg.vistas.map(v => v.viewname).sort().join(',')
  check(vs === vp, mod, `vistas SQLite=[${vs}] Postgres=[${vp}]`)
  for (const v of sq.vistas) {
    const pv = pg.vistas.find(x => x.viewname === v.name)
    if (!pv) continue
    check(v.cols.join(',') === pv.cols.join(','), `${mod}.${v.name}`, `columnas de la vista`)
    check(pv.opts.some(o => /^security_invoker=(true|on)$/.test(o)), `${mod}.${v.name}`, 'security_invoker')
  }
}

// ───────────────────────────── escenarios (mismo SQL en ambos motores) ─────────────────────────────
// [sql, params, esperado] · esperado: 'ok' | 'err' | 'rows' (compara filas devueltas)
const NOW_PAST = '2000-01-01T00:00:00.000Z'
const ESCENARIOS = {
  core: [
    [`INSERT INTO users (id, username, password_hash) VALUES ('u1', 'admin', 'x')`, [], 'ok'],
    [`INSERT INTO users (id, username, password_hash) VALUES ('u2', 'Admin', 'x')`, [], 'err'],     // NOCASE
    [`INSERT INTO users (id, username, password_hash) VALUES ('u3', 'otro', 'x')`, [], 'ok'],
    [`INSERT INTO users (id, username, password_hash, is_active) VALUES ('u4', 'otro4', 'x', 2)`, [], 'err'],
    [`INSERT INTO users (id, username, password_hash, role) VALUES ('u5', 'otro5', 'x', 'jefe')`, [], 'err'],
    [`INSERT INTO users (id, username, password_hash, role) VALUES ('u6', 'otro6', 'x', 'proveedor-bg')`, [], 'ok'],
    [`INSERT INTO users (id, username, password_hash) VALUES ('u9', 'admin', 'y') ON CONFLICT (username) DO UPDATE SET password_hash = excluded.password_hash`, [], 'ok'],
    [`SELECT * FROM users ORDER BY id`, [], 'rows'],
    [`INSERT INTO modules (id, key, name) VALUES ('m1', 'k1', 'Módulo 1')`, [], 'ok'],
    [`INSERT INTO modules (id, key, name) VALUES ('m2', 'k1', 'dup')`, [], 'err'],
    [`INSERT INTO permissions (user_id, module_id) VALUES ('u3', 'm1')`, [], 'ok'],
    [`INSERT INTO permissions (user_id, module_id) VALUES ('nadie', 'm1')`, [], 'err'],
    [`INSERT INTO access_logs (user_id, module_id, action) VALUES ('u3', 'm1', 'open')`, [], 'ok'],
    [`INSERT INTO access_logs (user_id, module_id, action) VALUES ('u3', 'm1', 'open2')`, [], 'ok'],
    [`INSERT INTO sessions (id, user_id, expires_at) VALUES ('s1', 'u3', '2030-01-01T00:00:00.000Z')`, [], 'ok'],
    [`DELETE FROM users WHERE id = 'u3'`, [], 'ok'],
    [`SELECT (SELECT count(*) FROM permissions) AS p, (SELECT count(*) FROM sessions) AS s`, [], 'rows'],
    [`SELECT id, user_id, module_id, action, created_at FROM access_logs ORDER BY id`, [], 'rows'],
    [`INSERT INTO data_versions (module, tbl) VALUES ('a', 'b') ON CONFLICT (module, tbl) DO UPDATE SET version = data_versions.version + 1`, [], 'ok'],
    [`INSERT INTO data_versions (module, tbl) VALUES ('a', 'b') ON CONFLICT (module, tbl) DO UPDATE SET version = data_versions.version + 1`, [], 'ok'],
    [`SELECT * FROM data_versions`, [], 'rows'],
    [`INSERT INTO login_attempts (username, ip) VALUES ('admin', '1.2.3.4')`, [], 'ok'],
    [`INSERT INTO sidebar_projects (id, name) VALUES ('p1', 'Proyecto')`, [], 'ok'],
  ],
  flete: [
    [`INSERT INTO transportistas (nombre) VALUES ('NUEVO')`, [], 'ok'],                 // id 38 (después del seed)
    [`SELECT id, nombre, activo FROM transportistas WHERE nombre = 'NUEVO'`, [], 'rows'],
    [`INSERT INTO camiones (descripcion) VALUES ('C nuevo')`, [], 'ok'],
    [`SELECT id FROM camiones WHERE descripcion = 'C nuevo'`, [], 'rows'],
    [`INSERT INTO camiones (descripcion, segmento) VALUES ('x', 'marte')`, [], 'err'],
    [`INSERT INTO repartidores (nombre) VALUES ('JESUS ESCOBAR')`, [], 'err'],
    [`INSERT INTO repartidores (nombre) VALUES ('NUEVO REPARTIDOR')`, [], 'ok'],
    [`SELECT nombre, activo FROM repartidores WHERE nombre = 'NUEVO REPARTIDOR'`, [], 'rows'],
    [`DELETE FROM transportistas WHERE id = 1`, [], 'ok'],
    [`SELECT count(*) AS n FROM camiones WHERE transportista_id = 1`, [], 'rows'],
    [`INSERT INTO repartos (fecha, estado) VALUES ('2026-01-01', 'cerrada')`, [], 'err'],
    [`INSERT INTO repartos (fecha) VALUES ('2026-01-01')`, [], 'ok'],
    [`SELECT fecha, km, clientes, estado, created_at FROM repartos`, [], 'rows'],
    [`INSERT INTO fact_reporte (mes) VALUES ('2026-01')`, [], 'ok'],
    [`SELECT * FROM fact_reporte`, [], 'rows'],
  ],
  mp: [
    [`INSERT INTO mp_importaciones (id, file_name, report_day, status) VALUES ('i1', 'a.xlsx', 20000, 'active')`, [], 'ok'],
    [`INSERT INTO mp_importaciones (id, file_name, report_day, status) VALUES ('i2', 'b.xlsx', 20001, 'active')`, [], 'err'],
    [`INSERT INTO mp_importaciones (id, file_name, report_day) VALUES ('i3', 'c.xlsx', 20002)`, [], 'ok'],
    [`INSERT INTO mp_importaciones (id, file_name, report_day) VALUES ('i4', 'd.xlsx', 20003)`, [], 'ok'],
    [`INSERT INTO mp_importaciones (id, file_name, report_day, status) VALUES ('i5', 'e.xlsx', 20003, 'otro')`, [], 'err'],
    [`INSERT INTO mp_importaciones (id, file_name, report_day, warning_count) VALUES ('i6', 'e.xlsx', 20003, -1)`, [], 'err'],
    [`INSERT INTO mp_pedido_items (import_id, source_row, pedido, pendiente, cliente_codigo) VALUES ('i1', 1, 'P1', 1, 'C1')`, [], 'ok'],
    [`INSERT INTO mp_pedido_items (import_id, source_row, pedido, pendiente, cliente_codigo) VALUES ('i1', 2, 'P1', 2, 'C1')`, [], 'err'],
    [`INSERT INTO mp_pedido_items (import_id, source_row, pedido, pendiente, cliente_codigo) VALUES ('i1', 0, 'P1', 1, 'C1')`, [], 'err'],
    [`INSERT INTO mp_pedido_items (import_id, source_row, pedido, pendiente, cliente_codigo) VALUES ('nada', 3, 'P1', 1, 'C1')`, [], 'err'],
    [`INSERT INTO mp_feriados (dia) VALUES ('2026-01-1')`, [], 'err'],
    [`INSERT INTO mp_feriados (dia, descripcion) VALUES ('2026-01-01', 'Año nuevo')`, [], 'ok'],
    [`INSERT INTO mp_decisiones_envio (decision_key, cliente_codigo, decision) VALUES ('k1', 'C1', 'cons')`, [], 'err'],
    [`INSERT INTO mp_decisiones_envio (decision_key, cliente_codigo, decision, carga_bucket) VALUES ('k1', 'C1', 'cons', 'b')`, [], 'ok'],
    [`INSERT INTO mp_metas_mensuales (import_id, anio, mes, grupo_almacen) VALUES ('i1', 1999, 1, 'total')`, [], 'err'],
    [`INSERT INTO mp_metas_mensuales (import_id, anio, mes, grupo_almacen) VALUES ('i1', 2026, 13, 'total')`, [], 'err'],
    [`INSERT INTO mp_metas_mensuales (import_id, anio, mes, grupo_almacen) VALUES ('i1', 2026, 12, 'total')`, [], 'ok'],
    [`INSERT INTO mp_facturacion_diaria (import_id, dia, grupo_almacen, cantidad_docs) VALUES ('i1', 1, 'hierros', -1)`, [], 'err'],
    [`DELETE FROM mp_importaciones WHERE id = 'i1'`, [], 'ok'],
    [`SELECT (SELECT count(*) FROM mp_pedido_items) AS a, (SELECT count(*) FROM mp_metas_mensuales) AS b`, [], 'rows'],
  ],
  otif: [
    [`UPDATE otif_config SET data = 'no es json' WHERE id = 1`, [], 'err'],
    [`UPDATE otif_config SET data = '{"a":[1,2]}' WHERE id = 1`, [], 'ok'],
    [`INSERT INTO otif_config (id, data) VALUES (2, '{}')`, [], 'err'],
    [`INSERT INTO otif_importaciones (archivo) VALUES ('x.xlsx')`, [], 'ok'],
    [`SELECT * FROM otif_importaciones`, [], 'rows'],
    [`INSERT INTO otif_pedidos (doc_vtas, fecha_carga, region_cod) VALUES ('P1', '2026-01-01T10:00:00.000Z', 'A01')`, [], 'ok'],
    [`INSERT INTO otif_pedidos (doc_vtas, fecha_carga, region_cod) VALUES ('P2', '2026-01-02T10:00:00.000Z', 'ZZZ')`, [], 'ok'],
    [`INSERT INTO otif_pedidos (doc_vtas, fecha_carga) VALUES ('P3', '2026-01-03T10:00:00.000Z')`, [], 'ok'],
    [`INSERT INTO otif_entregas (entrega, doc_vtas, almacen, ts_entrega, ult_etapa, ts_factura) VALUES ('E1', 'P1', 'B', '2026-01-05T10:00:00.000Z', 5, '2026-01-04T10:00:00.000Z')`, [], 'ok'],
    [`INSERT INTO otif_entregas (entrega, doc_vtas, almacen, ult_etapa) VALUES ('E2', 'P1', 'A', 6)`, [], 'ok'],
    [`INSERT INTO otif_entregas (entrega, doc_vtas, almacen, ts_entrega) VALUES ('E3', 'P1', 'B', '2026-01-06T10:00:00.000Z')`, [], 'ok'],
    [`INSERT INTO otif_entregas (entrega, doc_vtas, almacen) VALUES ('E4', 'P2', 'b')`, [], 'ok'],
    [`INSERT INTO otif_entregas (entrega, doc_vtas, almacen) VALUES ('E5', 'P2', 'B')`, [], 'ok'],
    [`INSERT INTO otif_entregas (entrega, doc_vtas) VALUES ('E6', 'NOEXISTE')`, [], 'err'],
    [`INSERT INTO otif_lineas (doc_vtas, pos, entrega, material, cant_pedida, cant_facturada, precio) VALUES ('P1', 10, 'E1', 'LA100FA', 2, 2, 1.25)`, [], 'ok'],
    [`INSERT INTO otif_lineas (doc_vtas, pos, material, cant_pedida, precio) VALUES ('P1', 20, 'la200faa', 1, 0.5)`, [], 'ok'],
    [`INSERT INTO otif_lineas (doc_vtas, pos, entrega, material, cant_pedida, cant_facturada, precio, desc_pct) VALUES ('P2', 10, 'E4', 'XLA1FA', 5, 4, 1, 50)`, [], 'ok'],
    [`INSERT INTO otif_lineas (doc_vtas, pos, entrega, material, cant_pedida, precio) VALUES ('P2', 20, 'E5', 'LA9FAB', 3, 0.1)`, [], 'ok'],
    [`SELECT * FROM otif_v_pedidos ORDER BY doc_vtas`, [], 'rows'],
    [`DELETE FROM otif_pedidos WHERE doc_vtas = 'P2'`, [], 'ok'],
    [`SELECT (SELECT count(*) FROM otif_entregas) AS e, (SELECT count(*) FROM otif_lineas) AS l`, [], 'rows'],
  ],
  borrados: [
    [`INSERT INTO items_borrados (doc_vtas, estado) VALUES ('D1', 'perdido')`, [], 'err'],
    [`INSERT INTO items_borrados (doc_vtas, cantidad_pedido) VALUES ('D1', 2.5)`, [], 'ok'],
    [`SELECT * FROM items_borrados`, [], 'rows'],
    [`INSERT INTO stock (material, almacen, cantidad) VALUES ('M1', 'A1', 3)`, [], 'ok'],
    [`INSERT INTO stock (material, almacen, cantidad) VALUES ('M1', 'A1', 4)`, [], 'err'],
    [`INSERT INTO preparadores (codigo, nombre) VALUES ('P1', 'Uno')`, [], 'ok'],
    [`INSERT INTO preparadores (codigo, nombre) VALUES ('P1', 'Dos')`, [], 'err'],
    [`SELECT * FROM preparadores`, [], 'rows'],
    [`INSERT INTO importaciones (periodo) VALUES ('2026-01')`, [], 'ok'],
    [`INSERT INTO productividad (importacion_id, periodo) VALUES (1, '2026-01')`, [], 'ok'],
    [`INSERT INTO productividad (importacion_id, periodo) VALUES (99, '2026-01')`, [], 'err'],
    [`DELETE FROM importaciones WHERE id = 1`, [], 'ok'],
    [`SELECT count(*) AS n FROM productividad`, [], 'rows'],
    [`INSERT INTO premios_primero (periodo, categoria) VALUES ('2026-01', 'JUNIOR')`, [], 'ok'],
    [`INSERT INTO premios_primero (periodo, categoria) VALUES ('2026-01', 'JUNIOR')`, [], 'err'],
  ],
  caja: [
    [`INSERT INTO pedidos (entrega, fecha_actualizacion) VALUES ('E1', '${NOW_PAST}')`, [], 'ok'],
    [`UPDATE pedidos SET estado = 'facturado' WHERE entrega = 'E1'`, [], 'ok'],
    [`SELECT entrega, estado, fecha_actualizacion, fecha_importacion FROM pedidos`, [], 'rows'],          // touch → <AHORA>
    [`UPDATE pedidos SET estado = 'anulado', fecha_actualizacion = '2001-01-01T00:00:00.000Z' WHERE entrega = 'E1'`, [], 'ok'],
    [`SELECT fecha_actualizacion FROM pedidos`, [], 'rows'],                                              // se respeta
    [`UPDATE pedidos SET fecha_actualizacion = NULL WHERE entrega = 'E1'`, [], 'ok'],
    [`SELECT fecha_actualizacion FROM pedidos`, [], 'rows'],                                              // NULL
    [`UPDATE pedidos SET estado = 'pendiente' WHERE entrega = 'E1'`, [], 'ok'],
    [`SELECT fecha_actualizacion FROM pedidos`, [], 'rows'],                                              // NULL IS NULL → <AHORA>
    [`UPDATE pedidos SET estado = 'otro' WHERE entrega = 'E1'`, [], 'err'],
    [`INSERT INTO pedido_items (pedido_entrega, material) VALUES ('E1', 'M1')`, [], 'ok'],
    [`INSERT INTO pedidos_historial (entrega, estado) VALUES ('E1', 'pendiente')`, [], 'ok'],
    [`SELECT * FROM pedido_items`, [], 'rows'],
    [`SELECT * FROM pedidos_historial`, [], 'rows'],
    [`DELETE FROM pedidos WHERE entrega = 'E1'`, [], 'ok'],
    [`SELECT (SELECT count(*) FROM pedido_items) AS a, (SELECT count(*) FROM pedidos_historial) AS b`, [], 'rows'],
    [`INSERT INTO repartidores (nombre, estado) VALUES ('R', 'Suspendido')`, [], 'err'],
    [`INSERT INTO repartidores (nombre) VALUES ('R')`, [], 'ok'],
    [`INSERT INTO auditoria (accion) VALUES ('x')`, [], 'ok'],
    [`SELECT nombre, codigo, estado FROM repartidores`, [], 'rows'],
    [`SELECT * FROM auditoria`, [], 'rows'],
  ],
  facturas: [
    [`INSERT INTO tablero_snapshot (anio, mes, snapshot) VALUES (2026, 1, '{"a":')`, [], 'err'],
    [`INSERT INTO tablero_snapshot (anio, mes, snapshot) VALUES (2026, 13, '{}')`, [], 'err'],
    [`INSERT INTO tablero_snapshot (anio, mes, snapshot) VALUES (2026, 1, '{"a":1}')`, [], 'ok'],
    [`INSERT INTO tablero_snapshot (anio, mes, snapshot) VALUES (2026, 1, '[]')`, [], 'err'],
    [`INSERT INTO feriados (fecha) VALUES ('2026-01-01')`, [], 'ok'],
    [`INSERT INTO feriados (fecha) VALUES ('2026-01-01')`, [], 'err'],
    [`INSERT INTO registro_entregas (entrega) VALUES ('E1')`, [], 'ok'],
    [`INSERT INTO registro_entregas (entrega) VALUES ('E1')`, [], 'err'],
    [`SELECT anio, mes, snapshot, updated_at FROM tablero_snapshot`, [], 'rows'],
    [`SELECT * FROM registro_entregas`, [], 'rows'],
  ],
  calendario: [
    [`INSERT INTO users (id, nombre, rol) VALUES ('u1', 'Uno', 'ADMIN')`, [], 'ok'],
    [`INSERT INTO users (id, nombre, rol) VALUES ('u2', 'Dos', 'NOPE')`, [], 'err'],
    [`INSERT INTO users (id, auth_uid, nombre, rol) VALUES ('u3', 'a1', 'Tres', 'AUDITOR')`, [], 'ok'],
    [`INSERT INTO users (id, auth_uid, nombre, rol) VALUES ('u4', 'a1', 'Cuatro', 'AUDITOR')`, [], 'err'],
    [`INSERT INTO suppliers (nombre) VALUES ('Prov')`, [], 'ok'],
    [`INSERT INTO incidents (id, incident_number, reason, created_by, updated_at) VALUES ('i1', 'INC-1', 'OTRO', 'u1', '${NOW_PAST}')`, [], 'ok'],
    [`INSERT INTO incidents (id, incident_number, reason, created_by) VALUES ('i2', 'INC-1', 'OTRO', 'u1')`, [], 'err'],
    [`INSERT INTO incidents (id, incident_number, reason, created_by, priority) VALUES ('i3', 'INC-3', 'OTRO', 'u1', 'URGENTE')`, [], 'err'],
    [`INSERT INTO incidents (id, incident_number, reason, created_by, description) VALUES ('i4', 'INC-4', 'OTRO', 'u1', ?)`, ['x'.repeat(2001)], 'err'],
    [`INSERT INTO incidents (id, incident_number, reason, created_by) VALUES ('i5', 'INC-5', 'NOEXISTE', 'u1')`, [], 'err'],
    [`INSERT INTO incidents (id, incident_number, reason, created_by, deleted_at) VALUES ('i6', 'INC-6', 'FALTANTE', 'u3', '2026-01-01T00:00:00.000Z')`, [], 'ok'],
    [`UPDATE incidents SET status = 'EN_REVISION' WHERE id = 'i1'`, [], 'ok'],
    [`SELECT id, status, updated_at, created_at, emission_date FROM incidents ORDER BY id`, [], 'rows'],
    [`UPDATE incidents SET status = 'VERIFICADO', updated_at = '2002-01-01T00:00:00.000Z' WHERE id = 'i1'`, [], 'ok'],
    [`SELECT id, updated_at FROM incidents WHERE id = 'i1'`, [], 'rows'],
    [`INSERT INTO incident_items (incident_id, codigo, descripcion, affected_qty) VALUES ('i1', 'C1', 'D1', 2.5)`, [], 'ok'],
    [`INSERT INTO incident_items (incident_id, codigo, descripcion, affected_qty) VALUES ('i1', 'C2', 'D2', 1)`, [], 'ok'],
    [`INSERT INTO incident_evidences (id, incident_id, file_url, file_type, uploaded_by, created_at) VALUES ('ev1', 'i1', 'f.pdf', 'application/pdf', 'u1', '2026-01-01T00:00:00.000Z')`, [], 'ok'],
    [`INSERT INTO incident_evidences (id, incident_id, file_url, file_type, uploaded_by, created_at) VALUES ('ev2', 'i1', 'f2.png', 'IMAGE/png', 'u1', '2026-01-02T00:00:00.000Z')`, [], 'ok'],
    [`INSERT INTO incident_evidences (id, incident_id, file_url, file_type, uploaded_by, created_at) VALUES ('ev3', 'i1', 'f3.jpg', 'image/jpeg', 'u1', '2026-01-03T00:00:00.000Z')`, [], 'ok'],
    [`SELECT * FROM incidents_board ORDER BY id`, [], 'rows'],
    [`INSERT INTO incident_counters (year, last_number) VALUES (2026, 1) ON CONFLICT (year) DO UPDATE SET last_number = incident_counters.last_number + 1`, [], 'ok'],
    [`INSERT INTO incident_counters (year, last_number) VALUES (2026, 1) ON CONFLICT (year) DO UPDATE SET last_number = incident_counters.last_number + 1`, [], 'ok'],
    [`SELECT * FROM incident_counters`, [], 'rows'],
    [`DELETE FROM incidents WHERE id = 'i1'`, [], 'ok'],
    [`SELECT (SELECT count(*) FROM incident_items) AS a, (SELECT count(*) FROM incident_evidences) AS b`, [], 'rows'],
    [`INSERT INTO acuses (fecha_emision) VALUES ('2026-01-01')`, [], 'ok'],
    [`INSERT INTO acuses (fecha_emision, nro_acuse) VALUES ('2026-01-01', 'X-1')`, [], 'ok'],
    [`INSERT INTO acuses (fecha_emision, nro_acuse) VALUES ('2026-01-01', '')`, [], 'ok'],
    [`INSERT INTO acuses (fecha_emision, nro_acuse) VALUES ('2026-01-01', 'X-1')`, [], 'err'],
    [`INSERT INTO acuses (fecha_emision, repartidor_id) VALUES ('2026-01-01', 77)`, [], 'err'],
    [`SELECT id, nro_acuse, estado, activo, created_at FROM acuses ORDER BY id`, [], 'rows'],
    [`INSERT INTO acuse_detalle (acuse_id, cod_mercaderia) VALUES (1, 'M')`, [], 'ok'],
    [`INSERT INTO acuse_log (acuse_id, accion) VALUES (1, 'CREAR')`, [], 'ok'],
    [`DELETE FROM acuses WHERE id = 1`, [], 'ok'],
    [`SELECT (SELECT count(*) FROM acuse_detalle) AS a, (SELECT count(*) FROM acuse_log WHERE acuse_id IS NULL) AS b`, [], 'rows'],
    [`INSERT INTO tareas (titulo, fecha, updated_at) VALUES ('T', '2026-01-01', '${NOW_PAST}')`, [], 'ok'],
    [`UPDATE tareas SET estado = 'Hecho' WHERE id = 1`, [], 'ok'],
    [`SELECT id, estado, updated_at FROM tareas`, [], 'rows'],
    [`INSERT INTO inventarios (fecha, updated_at) VALUES ('2026-01-01', '${NOW_PAST}')`, [], 'ok'],
    [`UPDATE inventarios SET estado = 'hecho', updated_at = '2003-01-01T00:00:00.000Z' WHERE id = 1`, [], 'ok'],
    [`SELECT id, estado, updated_at FROM inventarios`, [], 'rows'],
    [`UPDATE inventarios SET estado = 'otro' WHERE id = 1`, [], 'ok'],
    [`SELECT id, estado, updated_at FROM inventarios`, [], 'rows'],
    [`INSERT INTO inventarios (fecha, diffs) VALUES ('2026-01-01', 3)`, [], 'err'],
    [`INSERT INTO usos_internos (sector) VALUES ('PRODUCCION')`, [], 'ok'],
    [`SELECT id, fecha_emision, estado FROM usos_internos`, [], 'rows'],
    [`INSERT INTO casos_ceco (forma_carga) VALUES ('NUEVO')`, [], 'ok'],                      // id 25 (después del seed)
    [`SELECT id FROM casos_ceco WHERE forma_carga = 'NUEVO'`, [], 'rows'],
    [`INSERT INTO uso_items (uso_id, caso_id, entregado) VALUES (1, 25, 2)`, [], 'err'],
    [`INSERT INTO uso_items (uso_id, caso_id) VALUES (1, 25)`, [], 'ok'],
    [`INSERT INTO uso_items (uso_id, caso_id) VALUES (1, 999)`, [], 'err'],
    [`INSERT INTO clientes (cod_cliente, nombre) VALUES ('C1', 'Cliente')`, [], 'ok'],
    [`INSERT INTO articulos (material, descripcion) VALUES ('M1', 'Artículo')`, [], 'ok'],
  ],
  personal: [
    [`INSERT INTO bg_turno (key, nombre, tarifa) VALUES ('Diurno', 'Diurno X', 1)`, [], 'err'],
    [`INSERT INTO bg_turno (key, nombre, tarifa) VALUES ('a_b', 'Turno AB', 1)`, [], 'err'],
    [`INSERT INTO bg_turno (key, nombre, tarifa) VALUES ('', 'Turno', 1)`, [], 'err'],
    [`INSERT INTO bg_turno (key, nombre, tarifa) VALUES ('ok-1', ' a ', 1)`, [], 'err'],
    [`INSERT INTO bg_turno (key, nombre, tarifa, ingreso) VALUES ('ok-1', 'Turno 1', 1, '7:15')`, [], 'err'],
    [`INSERT INTO bg_turno (key, nombre, tarifa, ingreso) VALUES ('ok-1', 'Turno 1', 1, '07:5x')`, [], 'err'],
    [`INSERT INTO bg_turno (key, nombre, tarifa, salida) VALUES ('ok-1', 'Turno 1', -1, '07:15')`, [], 'err'],
    [`INSERT INTO bg_turno (key, nombre, tarifa, ingreso, salida) VALUES ('ok-1', 'Turno 1', 1, '07:15', '29:59')`, [], 'ok'],
    [`INSERT INTO bg_param (clave, valor) VALUES ('x', 'nope')`, [], 'err'],
    [`INSERT INTO bg_param (clave, valor) VALUES ('x', '{"v":1}')`, [], 'ok'],
    [`INSERT INTO bg_persona (id, nombre, cedula, turno) VALUES ('p1', 'Persona Uno', '12a4', 'ok-1')`, [], 'err'],
    [`INSERT INTO bg_persona (id, nombre, cedula, turno) VALUES ('p1', 'Persona Uno', '123', 'ok-1')`, [], 'err'],
    [`INSERT INTO bg_persona (id, nombre, cedula, turno) VALUES ('p1', 'Pe', '1234', 'ok-1')`, [], 'err'],
    [`INSERT INTO bg_persona (id, nombre, cedula, turno) VALUES ('p1', 'Persona Uno', '1234', 'ok-1')`, [], 'ok'],
    [`INSERT INTO bg_persona (id, nombre, cedula) VALUES ('p2', 'Persona Dos', '1234')`, [], 'err'],
    [`INSERT INTO bg_persona (id, nombre, turno) VALUES ('p3', 'Persona Tres', 'noexiste')`, [], 'err'],
    [`INSERT INTO bg_jornada (fecha, turno, persona_id, enviado_parte) VALUES ('2026-02-30', 'ok-1', 'p1', 'bg')`, [], 'err'],
    [`INSERT INTO bg_jornada (fecha, turno, persona_id, enviado_parte) VALUES ('2026-2-28', 'ok-1', 'p1', 'bg')`, [], 'err'],
    [`INSERT INTO bg_jornada (fecha, turno, persona_id, enviado_parte) VALUES ('2026-02-28T00:00', 'ok-1', 'p1', 'bg')`, [], 'err'],
    [`INSERT INTO bg_jornada (fecha, turno, persona_id, enviado_parte) VALUES ('2026-02-28', 'ok-1', 'p1', 'otro')`, [], 'err'],
    [`INSERT INTO bg_jornada (fecha, turno, persona_id, enviado_parte) VALUES ('2024-02-29', 'ok-1', 'p1', 'bg')`, [], 'ok'],
    [`INSERT INTO bg_jornada (fecha, turno, persona_id, enviado_parte) VALUES ('2026-02-28', 'ok-1', 'p1', 'bg')`, [], 'ok'],
    [`INSERT INTO bg_jornada (fecha, turno, persona_id, enviado_parte) VALUES ('2026-02-28', 'ok-1', 'p1', 'alas')`, [], 'err'],
    [`INSERT INTO bg_jornada (fecha, turno, persona_id, enviado_parte) VALUES ('2026-02-28', 'ok-1', 'p1', 'alas') ON CONFLICT (fecha, turno, persona_id) DO NOTHING`, [], 'ok'],
    [`UPDATE bg_jornada SET conformidad = 'quizas' WHERE fecha = '2024-02-29'`, [], 'err'],
    [`UPDATE bg_turno SET key = 'ok-2' WHERE key = 'ok-1'`, [], 'ok'],
    [`SELECT id, turno FROM bg_persona`, [], 'rows'],
    [`SELECT fecha, turno, persona_id, estado, enviado_at FROM bg_jornada ORDER BY fecha`, [], 'rows'],
    [`DELETE FROM bg_persona WHERE id = 'p1'`, [], 'err'],
    [`INSERT INTO bg_periodo (desde, hasta, liquidacion) VALUES ('2026-01-10', '2026-01-09', '{}')`, [], 'err'],
    [`INSERT INTO bg_periodo (desde, hasta, liquidacion) VALUES ('2026-01-01', '2026-01-31', '{')`, [], 'err'],
    [`INSERT INTO bg_periodo (desde, hasta, liquidacion) VALUES ('2026-01-01', '2026-01-31', '{"t":1}')`, [], 'ok'],
    [`INSERT INTO bg_evento (accion, detalle) VALUES ('x', 'nojson')`, [], 'err'],
    [`INSERT INTO bg_evento (accion) VALUES ('x')`, [], 'ok'],
    [`INSERT INTO modulo_estado (app, data) VALUES ('otra', '{}')`, [], 'err'],
    [`INSERT INTO modulo_estado (app, data, version) VALUES ('fox', '{}', 0)`, [], 'err'],
    [`INSERT INTO modulo_estado (app, data) VALUES ('fox', '{}')`, [], 'ok'],
    [`INSERT INTO modulo_estado (app, data, version) VALUES ('fox', '{"b":2}', 2) ON CONFLICT (app) DO UPDATE SET data = excluded.data, version = excluded.version`, [], 'ok'],
    [`INSERT INTO modulo_estado_historial (app, version, data) VALUES ('fox', 1, '{}')`, [], 'ok'],
    [`SELECT * FROM modulo_estado`, [], 'rows'],
  ],
}

const aPg = (sql) => { let i = 0; return sql.replace(/\?/g, () => `$${++i}`) }

async function correrEscenarios(mod, lite, pg) {
  await pg.exec(`SET search_path TO ${mod}`)
  for (const [n, [sql, params, esperado]] of (ESCENARIOS[mod] ?? []).entries()) {
    const w = `${mod} escenario ${n + 1}`
    let rs, rp, es, ep
    try { rs = lite.prepare(sql); rs.setReadBigInts(true); rs = /^\s*SELECT/i.test(sql) ? rs.all(...params) : (rs.run(...params), null) } catch (e) { es = e }
    try { rp = (await pg.query(aPg(sql), params)).rows } catch (e) { ep = e }
    if (esperado === 'err') {
      check(!!es && !!ep, w, `debe fallar en ambos (SQLite: ${es ? 'falla' : 'ok'}, Postgres: ${ep ? 'falla' : 'ok'}) · ${sql.slice(0, 90)}`)
      continue
    }
    if (es || ep) { err(w, `falló (SQLite: ${es?.message ?? 'ok'} | Postgres: ${ep?.message ?? 'ok'}) · ${sql.slice(0, 90)}`); continue }
    if (esperado === 'rows') {
      const cols = rs.length ? Object.keys(rs[0]) : []
      const a = JSON.stringify(rs.map(r => normFila(r, cols)))
      const b = JSON.stringify(rp.map(r => normFila(r, cols)))
      check(a === b && (rs.length === 0 || Object.keys(rp[0]).join() === cols.join()), w, `filas iguales · ${sql.slice(0, 70)}${a === b ? '' : `\n         SQLite:   ${a}\n         Postgres: ${b}`}`)
    } else ok(w, sql.slice(0, 70))
  }
  await pg.exec('RESET search_path')
}

/** Compara el contenido final de cada tabla (seeds + escenarios). */
async function compararContenido(mod, lite, pg, tablas) {
  for (const t of tablas) {
    const st = lite.prepare(`SELECT * FROM "${t}"`); st.setReadBigInts(true)
    const rs = st.all()
    const rp = (await pg.query(`SELECT * FROM ${mod}."${t}"`)).rows
    // Las columnas IDENTITY se excluyen: en Postgres un INSERT que falla igual consume un valor de la
    // secuencia (SQLite AUTOINCREMENT no), así que los escenarios con errores dejan huecos distintos.
    const ident = new Set((await pg.query(`SELECT attname FROM pg_attribute WHERE attrelid = $1::regclass AND attidentity <> ''`, [`${mod}."${t}"`])).rows.map(r => r.attname))
    const cols = lite.prepare('SELECT name FROM pragma_table_info(?) ORDER BY cid').all(t).map(c => c.name).filter(c => !ident.has(c))
    const a = ordenar(rs.map(r => normFila(r, cols))), b = ordenar(rp.map(r => normFila(r, cols)))
    const igual = a.join('\n') === b.join('\n')
    check(igual, `${mod}.${t}`, `contenido igual (${rs.length} filas SQLite, ${rp.length} Postgres)`)
    if (!igual && VERBOSE) {
      const sa = new Set(a), sb = new Set(b)
      console.log('         solo SQLite:  ', a.filter(x => !sb.has(x)).slice(0, 3).join(' | '))
      console.log('         solo Postgres:', b.filter(x => !sa.has(x)).slice(0, 3).join(' | '))
    }
  }
}

// ───────────────────────────── principal ─────────────────────────────
const mod = await importarPaquete('@electric-sql/pglite')
if (!mod?.PGlite) {
  console.error('Falta @electric-sql/pglite (npm i -D @electric-sql/pglite en services/alas-api, o ALAS_NODE_MODULES=<dir con node_modules>).')
  process.exit(1)
}
const pg = new mod.PGlite()
await pg.waitReady
const version = (await pg.query('SHOW server_version')).rows[0].server_version
console.log(`Postgres ${version} (PGlite) vs SQLite ${new DatabaseSync(':memory:').prepare('SELECT sqlite_version() AS v').get().v} (node:sqlite)`)

// 0. sintaxis: nada que requiera Postgres > 15 (Supabase puede estar en 15 o 17)
const POST15 = [
  [/\bIS\s+(NOT\s+)?JSON\b/i, 'IS JSON (PG16)'], [/\bany_value\s*\(/i, 'any_value (PG16)'], [/\bpg_input_is_valid\s*\(/i, 'pg_input_is_valid (PG16)'],
  [/\bJSON_(TABLE|VALUE|QUERY|EXISTS)\s*\(/i, 'SQL/JSON (PG17)'], [/\bjson_(scalar|serialize)\s*\(/i, 'SQL/JSON (PG16/17)'],
  [/\buuidv7\s*\(/i, 'uuidv7 (PG18)'], [/\bVIRTUAL\b/i, 'columnas VIRTUAL (PG18)'], [/\bNOT\s+ENFORCED\b/i, 'NOT ENFORCED (PG18)'],
  [/\bSYSTEM_USER\b/i, 'SYSTEM_USER (PG16)'], [/\bMERGE\b[\s\S]*\bRETURNING\b/i, 'MERGE … RETURNING (PG17)'],
]
for (const m of MODULOS) {
  for (const f of [archivoEsquema(m), archivoSeed(m)].filter(Boolean)) {
    const sql = readFileSync(f, 'utf8').replace(/--.*$/gm, '')
    for (const [re, que] of POST15) check(!re.test(sql), path.basename(f), `sin ${que}`)
    check(!/\b(strftime|randomblob|AUTOINCREMENT|INSERT\s+OR\s+IGNORE|GLOB|json_extract|datetime\s*\()/i.test(sql), path.basename(f), 'sin sintaxis SQLite')
  }
}

// 1. esquema y seeds, dos veces (re-ejecutables)
for (let vuelta = 1; vuelta <= 2; vuelta++) {
  for (const m of MODULOS) {
    try { await pg.exec(readFileSync(archivoEsquema(m), 'utf8')) } catch (e) { err(`${m} (vuelta ${vuelta})`, `schema: ${e.message}`) }
  }
  for (const m of MODULOS) {
    const f = archivoSeed(m)
    if (f) try { await pg.exec(readFileSync(f, 'utf8')) } catch (e) { err(`${m} (vuelta ${vuelta})`, `seed: ${e.message}`) }
  }
}
const enPublic = (await pg.query(`SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public'`)).rows[0].n
const fnPublic = (await pg.query(`SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'`)).rows[0].n
check(enPublic === 0 && fnPublic === 0, 'public', `nada creado en public (${enPublic} relaciones, ${fnPublic} funciones)`)

// 2..4 por módulo
for (const m of MODULOS) {
  console.log(`== ${m}`)
  const before = errores
  const lite = sqliteModulo(m)
  const sq = esquemaSqlite(lite)
  const pgs = await esquemaPg(pg, m)
  compararEsquema(m, sq, pgs)
  await correrEscenarios(m, lite, pg)
  await compararContenido(m, lite, pg, [...sq.tablas.keys()])
  lite.close()
  console.log(`   ${errores === before ? 'OK' : `${errores - before} error(es)`} · ${sq.tablas.size} tablas, ${sq.vistas.length} vistas, ${sq.triggers.length} triggers`)
}

// 5. chequeos propios de Postgres
console.log('== Postgres')
const ahora = (await pg.query(`SELECT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS a, now() AS b`)).rows[0]
check(ahora.a === new Date(ahora.a).toISOString(), 'default fecha-hora', `formato idéntico a toISOString (${ahora.a})`)
check(ahora.a === new Date(ahora.b).toISOString(), 'default fecha-hora', 'mismo instante que now() en UTC')
await pg.exec(`SET TIME ZONE 'America/Asuncion'`)
const ahoraTz = (await pg.query(`SELECT to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS a, now() AS b`)).rows[0]
check(ahoraTz.a === new Date(ahoraTz.b).toISOString(), 'default fecha-hora', 'sigue en UTC con TimeZone de la sesión = America/Asuncion')
await pg.exec('RESET TIME ZONE')
const hex = (await pg.query(`SELECT replace(gen_random_uuid()::text, '-', '') AS h`)).rows[0].h
check(/^[0-9a-f]{32}$/.test(hex), 'default id', 'hex de 32 caracteres en minúscula (como lower(hex(randomblob(16))))')
const r1 = (await pg.query(`INSERT INTO calendario.acuses (fecha_emision) VALUES ('2026-01-01') RETURNING id, nro_acuse`)).rows[0]
check(r1.nro_acuse === 'AC-' + String(r1.id).padStart(4, '0'), 'trigger acuses', `RETURNING trae nro_acuse (${r1.nro_acuse})`)
const r2 = (await pg.query(`INSERT INTO calendario.acuses (id, fecha_emision) VALUES (123456, '2026-01-01') RETURNING nro_acuse`)).rows[0]
check(r2.nro_acuse === 'AC-123456', 'trigger acuses', `id de más de 4 dígitos sin truncar (${r2.nro_acuse})`)
const r3 = (await pg.query(`UPDATE calendario.acuses SET nro_acuse = NULL WHERE id = 123456 RETURNING nro_acuse`)).rows[0]
check(r3.nro_acuse === null, 'trigger acuses', 'solo en INSERT (como SQLite)')
const pf = (await pg.query(`SELECT personal.es_fecha_iso('2026-12-31') a, personal.es_fecha_iso('2026-13-01') b, personal.es_fecha_iso(NULL) c, personal.json_valid('{"x":"\\u0000"}') d`)).rows[0]
check(pf.a === true && pf.b === false && pf.c === null && pf.d === true, 'funciones CHECK', 'es_fecha_iso / json_valid')

console.log(`\n${errores ? `${errores} ERROR(ES)` : 'TODO OK'} · ${chequeos} chequeos correctos · Postgres ${version}`)
await pg.close()
process.exit(errores ? 1 : 0)
