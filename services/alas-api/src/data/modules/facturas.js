// Control de Facturas · Tablero de Facturación Diaria · D1 alas-facturas
// - tablero_snapshot: el snapshot procesado del Excel SAP (1 fila por mes). Solo admin/supervisor publican.
// - feriados: compartidos; solo admin/supervisor los cargan o quitan.
// - registro_entregas: escaneo de entregas; cualquier usuario del módulo registra.
//   Quién registró lo pone el servidor desde el token (no se confía en el cliente).
import { jsonText } from '../../lib/db/dialect.js'

const ADMIN_ROLES = ['admin', 'supervisor']

// Series del snapshot con el total de cada mes (claves fijas del tablero).
const SERIES = { t: 'v2026', f: 'v2026_fer', h: 'v2026_hie' }

function parseArr(v) {
  if (Array.isArray(v)) return v
  if (typeof v !== 'string') return []
  try {
    const a = JSON.parse(v)
    return Array.isArray(a) ? a : []
  } catch {
    return []
  }
}

export default {
  binding: 'DB_FACTURAS',
  tables: {
    tablero_snapshot: {
      json: ['snapshot'], ts: ['updated_at'], writeRoles: ADMIN_ROLES,
      force: (access) => ({ updated_by: access.user.full_name || access.user.username }),
    },
    feriados: { ts: ['created_at'], writeRoles: ADMIN_ROLES },
    registro_entregas: {
      ts: ['created_at'],
      live: true,
      force: (access) => ({
        registrado_por: access.user.full_name || access.user.username,
        registrado_por_id: access.user.id == null ? null : String(access.user.id),
      }),
    },
  },
  rpc: {
    // Totales por mes leídos de cada snapshot sin bajar el JSON entero (~400 KB c/u).
    // Devuelve [{ anio, mes, t: [12], f: [12], h: [12] }] como el select viejo con ->.
    // jsonText: json_extract (SQLite) o #>> (Postgres) devuelven el array como texto JSON
    // (parseArr acepta también un array ya parseado).
    month_totals: async ({ db }) => {
      const { results } = await db.prepare(
        `SELECT anio, mes,
                ${jsonText(db, 'snapshot', SERIES.t)} AS t,
                ${jsonText(db, 'snapshot', SERIES.f)} AS f,
                ${jsonText(db, 'snapshot', SERIES.h)} AS h
           FROM tablero_snapshot
          ORDER BY anio, mes`,
      ).all()
      return results.map(r => ({ anio: r.anio, mes: r.mes, t: parseArr(r.t), f: parseArr(r.f), h: parseArr(r.h) }))
    },
  },
}
