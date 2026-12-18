// Módulo Personal · API propia en /m/personal/* (base D1 alas-personal, binding DB_PERSONAL).
// Reemplaza la Edge Function de Supabase `modulos-datos` (apps/personal).
//
// El router ya validó el token del módulo y que el usuario tenga 'personal' o
// 'estibadores-bg'. Acá se decide qué apps abre y de qué parte es (alas | bg),
// y se vuelve a exigir en CADA pedido.
//
//   GET|POST /me                             → { ok, user:{name, role}, apps[], parte }
//   POST     /load  { app }                  → { ok, data, version, updated_by, updated_at }   (sin datos: data null, version 0)
//   POST     /save  { app, data, version }   → { ok, version, updated_by, updated_at }
//                                              409 { ok:false, conflict:true, version, data, updated_by, updated_at }
//   POST     /bg    { op, args }             → { ok, data }   (regla de negocio: 400 { ok:false, error })
import { bgApi, Falla } from './personal/bg.js'
import { upsertSql } from '../lib/db/dialect.js'
import { isUniqueViolation, uniqueViolationTarget } from '../lib/db/errors.js'

// Apps cuyo estado es un JSON entero (load/save). Estibadores BG usa tablas propias (/bg).
const BLOB_APPS = ['fox', 'vacaciones', 'horarios']
const TITULOS = { fox: 'Estibadores FOX', vacaciones: 'Vacaciones', horarios: 'Horarios Fábrica' }
// D1 admite filas de hasta 2 MB: el JSON de cada app tiene que entrar en una fila.
const MAX_DATA_BYTES = 1_900_000
const MAX_SAVE_BODY = 6 * 1024 * 1024
const MAX_BG_BODY = 200_000
const HISTORIAL = 200
const HISTORIAL_BYTES = 40 * 1024 * 1024 // 40 MB por app; siempre quedan al menos 5 versiones
const ROL_BG = 'proveedor-bg'

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
})
const fail = (status, error, extra = {}) => json({ ok: false, error, ...extra }, status)

// Qué apps abre cada usuario según su rol y los módulos que tiene en el launcher.
export function acceso(user, usable) {
  const role = String(user?.role ?? '').toLowerCase()
  const keys = (usable || []).map(u => u.key)
  if (role === ROL_BG) return keys.includes('estibadores-bg') ? { apps: ['bg'], parte: 'bg' } : null
  if (role === 'admin' || role === 'administrador') return { apps: ['vacaciones', 'fox', 'bg', 'horarios'], parte: 'alas' }
  if (keys.includes('personal')) return { apps: ['vacaciones', 'fox', 'bg'], parte: 'alas' }
  return null
}

const quien = (user) => String(user?.full_name || user?.username || '').trim() || 'Usuario'

async function readBody(request, max) {
  const len = Number(request.headers.get('Content-Length') || 0)
  if (len > max) throw new Falla('Pedido demasiado grande', 413)
  const text = await request.text()
  if (text.length > max) throw new Falla('Pedido demasiado grande', 413)
  let body
  try { body = JSON.parse(text || '{}') } catch { throw new Falla('JSON inválido') }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Falla('JSON inválido')
  return body
}

function blobApp(body, acc) {
  const app = String(body.app ?? '')
  if (!BLOB_APPS.includes(app)) throw new Falla('App inválida')
  if (!acc.apps.includes(app)) throw new Falla('Sin permiso para esta sección', 403)
  return app
}

async function load(db, app) {
  const r = await db.prepare('SELECT data, version, updated_by, updated_at FROM modulo_estado WHERE app = ?').bind(app).first()
  if (!r) return json({ ok: true, data: null, version: 0 })
  return json({ ok: true, data: JSON.parse(r.data), version: r.version, updated_by: r.updated_by, updated_at: r.updated_at })
}

// Guardado con control de versión (como modulo_guardar): si otra persona guardó antes,
// devuelve conflicto en vez de pisar sus cambios. Guarda la versión anterior en el historial.
async function save(db, app, body, who) {
  if (body.data === null || typeof body.data !== 'object') throw new Falla('Datos inválidos')
  const version = Number(body.version ?? 0)
  if (!Number.isSafeInteger(version) || version < 0) throw new Falla('Versión inválida')
  const text = JSON.stringify(body.data)
  const bytes = new TextEncoder().encode(text).length
  if (bytes > MAX_DATA_BYTES) {
    throw new Falla(`Los datos de ${TITULOS[app]} pesan ${(bytes / 1e6).toFixed(1)} MB y la base admite hasta 1,9 MB. Avisá a IT.`, 413)
  }
  const at = new Date().toISOString()
  let ok
  if (version === 0) {
    // Si ya existe la fila (otro guardó primero) no inserta nada: changes = 0 → conflicto.
    const r = await db.prepare(upsertSql(db, 'modulo_estado', ['app', 'data', 'version', 'updated_at', 'updated_by'], ['app'], []))
      .bind(app, text, 1, at, who).run()
    ok = r.meta.changes === 1
  } else {
    const r = await db.batch([
      db.prepare(
        `INSERT INTO modulo_estado_historial (app, version, data, saved_at, saved_by)
         SELECT app, version, data, ?, updated_by FROM modulo_estado WHERE app = ? AND version = ?`).bind(at, app, version),
      db.prepare(
        `UPDATE modulo_estado SET data = ?, version = version + 1, updated_at = ?, updated_by = ?
          WHERE app = ? AND version = ?`).bind(text, at, who, app, version),
      db.prepare(
        // Se guardan las últimas HISTORIAL versiones, sin pasar de HISTORIAL_BYTES por app
        // (la base D1 gratis tiene 500 MB en total).
        `DELETE FROM modulo_estado_historial WHERE id IN (
           SELECT id FROM (
             SELECT id, row_number() OVER w AS n, sum(length(data)) OVER w AS acc
               FROM modulo_estado_historial WHERE app = ?
             WINDOW w AS (ORDER BY id DESC ROWS UNBOUNDED PRECEDING)) AS h
            WHERE n > ${HISTORIAL} OR (n > 5 AND acc > ${HISTORIAL_BYTES}))`).bind(app),
    ])
    ok = r[1].meta.changes === 1
  }
  if (ok) return json({ ok: true, version: version + 1, updated_by: who, updated_at: at })
  const cur = await db.prepare('SELECT data, version, updated_by, updated_at FROM modulo_estado WHERE app = ?').bind(app).first()
  return json({
    ok: false, conflict: true, error: 'Otra persona guardó cambios antes',
    version: cur?.version ?? 0, data: cur ? JSON.parse(cur.data) : null,
    updated_by: cur?.updated_by ?? null, updated_at: cur?.updated_at ?? null,
  }, 409)
}

export async function handle(request, env, access, subpath) {
  const db = env.DB_PERSONAL
  const route = String(subpath || '').replace(/\/+$/, '') || '/'
  const method = request.method
  try {
    if (!db) return fail(500, 'Falta la base del Módulo Personal (DB_PERSONAL)')
    const acc = acceso(access.user, access.usable)
    if (!acc) return fail(403, 'Tu usuario no tiene habilitado ningún apartado de este módulo')
    const who = quien(access.user)

    if (route === '/me' && (method === 'GET' || method === 'POST')) {
      return json({ ok: true, user: { name: who, role: access.user?.role ?? '' }, apps: acc.apps, parte: acc.parte })
    }
    if (method !== 'POST') return fail(405, 'Método no permitido')

    if (route === '/load') {
      const body = await readBody(request, 4096)
      return await load(db, blobApp(body, acc))
    }
    if (route === '/save') {
      const body = await readBody(request, MAX_SAVE_BODY)
      return await save(db, blobApp(body, acc), body, who)
    }
    if (route === '/bg') {
      if (!acc.apps.includes('bg')) return fail(403, 'Sin permiso para Estibadores BG')
      const body = await readBody(request, MAX_BG_BODY)
      const args = body.args ?? {}
      if (typeof args !== 'object' || Array.isArray(args)) return fail(400, 'Dato inválido')
      const data = await bgApi(db, { parte: acc.parte, usuario: who }, String(body.op ?? ''), args)
      return json({ ok: true, data })
    }
    return fail(404, 'Ruta no encontrada')
  } catch (err) {
    if (err instanceof Falla) return fail(err.status, err.message)
    const msg = String(err?.message || err)
    const code = String(err?.code ?? '') // SQLSTATE de Postgres (lo conserva el adaptador)
    // check() de bg.js: algo cambió entre la validación y la escritura (el batch se deshizo).
    // SQLite: "malformed JSON"; Postgres: "invalid input syntax for type json".
    if (/malformed JSON|invalid input syntax for type jsonb?\b/i.test(msg)) {
      return fail(409, 'Los datos cambiaron mientras tanto. Recargá e intentá de nuevo.')
    }
    // bg_persona solo tiene una clave única además de la PK: la cédula ("bg_persona.cedula";
    // en Postgres, si no se conocen las columnas, el nombre de la restricción).
    if (isUniqueViolation(err)) {
      return fail(400, /cedula/i.test(String(uniqueViolationTarget(err) || '')) ? 'Ya existe una persona con esa C.I.' : 'Dato duplicado')
    }
    // (El adaptador de Postgres antepone el mismo texto que SQLite a 23502/23503/23514.)
    if (/(CHECK|NOT NULL|FOREIGN KEY) constraint failed/.test(msg)) return fail(400, 'Dato inválido')
    // Postgres, clase 22: el valor no entra en el tipo de la columna (sintaxis, rango, fecha).
    // 22001 = texto demasiado largo para la columna; 54000 = límite del motor.
    if (code === '22001' || code === '54000') return fail(413, 'Los datos superan el máximo que admite la base. Avisá a IT.')
    if (/^22/.test(code)) return fail(400, 'Dato inválido')
    if (/too big|SQLITE_TOOBIG/i.test(msg)) return fail(413, 'Los datos superan el máximo que admite la base. Avisá a IT.')
    console.error('[personal]', method, route, err?.stack || err)
    return fail(500, 'Error del servidor. Intentá de nuevo.')
  }
}
