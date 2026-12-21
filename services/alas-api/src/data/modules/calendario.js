// Incidencias de Recepción · Acuses · Calendario de tareas · Inventario
// (claves del launcher "inventario" y "calendario": misma app) · D1 alas-calendario
//
// Incidencias: el cliente solo LEE; toda escritura pasa por las RPC (validan
// permiso con users/role_permissions, escriben historial y auditoría).
// Acuses, tareas e inventario: lectura/escritura directa como en Supabase,
// salvo clientes/artículos (alta por RPC) y el guardado completo de un acuse.
import { rpc } from './calendario-rpc.js'

const who = (access) => String(access.user.full_name || access.user.username || 'Usuario ALAS').trim()
const byUser = (...cols) => (access) => Object.fromEntries(cols.map(c => [c, who(access)]))

export default {
  binding: 'DB_CALENDARIO',
  filesGroup: 'calendario',
  buckets: {
    evidencias: { maxBytes: 10 * 1024 * 1024, types: /^(image\/|application\/pdf$)/ },
  },
  tables: {
    /* ── Incidencias (solo lectura) ── */
    incident_reasons: { readOnly: true, pk: 'code', bool: ['active'] },
    incident_statuses: { readOnly: true, pk: 'code' },
    roles: { readOnly: true, pk: 'code' },
    permissions: { readOnly: true, pk: 'code' },
    role_permissions: { readOnly: true, pk: 'role_code,permission_code' },
    users: { readOnly: true, bool: ['activo'], ts: ['created_at'] },
    suppliers: { readOnly: true, bool: ['activo'], ts: ['created_at'] },
    products: { readOnly: true, bool: ['activo'], ts: ['created_at'] },
    warehouses: { readOnly: true, bool: ['activo'] },
    incidents: {
      readOnly: true,
      ts: ['emission_date', 'created_at', 'updated_at', 'verified_at', 'resolved_at', 'closed_at', 'deleted_at'],
      relations: {
        suppliers: { table: 'suppliers', local: 'supplier_id', foreign: 'id' },
        'users!incidents_created_by_fkey': { table: 'users', local: 'created_by', foreign: 'id' },
        'users!incidents_assigned_to_fkey': { table: 'users', local: 'assigned_to', foreign: 'id' },
        'users!incidents_deleted_by_fkey': { table: 'users', local: 'deleted_by', foreign: 'id' },
      },
    },
    incidents_board: {
      view: true,
      ts: ['emission_date', 'created_at', 'updated_at', 'verified_at', 'resolved_at', 'closed_at', 'deleted_at'],
    },
    incident_items: { readOnly: true, ts: ['created_at'], order: 'created_at, id' },
    incident_status_history: {
      readOnly: true, ts: ['created_at'],
      relations: { users: { table: 'users', local: 'user_id', foreign: 'id' } },
    },
    incident_comments: {
      readOnly: true, ts: ['created_at'],
      relations: { users: { table: 'users', local: 'user_id', foreign: 'id' } },
    },
    incident_evidences: {
      readOnly: true, ts: ['created_at'],
      relations: {
        'users!incident_evidences_uploaded_by_fkey': { table: 'users', local: 'uploaded_by', foreign: 'id' },
        users: { table: 'users', local: 'uploaded_by', foreign: 'id' },
      },
    },
    incident_assignments: { readOnly: true, ts: ['created_at'] },
    incident_resolutions: { readOnly: true, ts: ['created_at'] },
    audit_logs: { readOnly: true, pk: 'audit_id', ts: ['created_at'], json: ['old_value', 'new_value', 'metadata'] },

    /* ── Acuses ── */
    clientes: { readOnly: true, pk: 'cod_cliente' },   // alta: rpc crear_cliente_acuse
    articulos: { readOnly: true, pk: 'material' },     // alta: rpc crear_articulo_acuse
    repartidores: { bool: ['activo'] },
    acuses: {
      bool: ['activo'], ts: ['created_at'],
      force: byUser('usuario'),
      relations: { acuse_detalle: { table: 'acuse_detalle', local: 'id', foreign: 'acuse_id', many: true } },
    },
    acuse_detalle: { order: 'id' },
    acuse_historial: { ts: ['created_at'], force: byUser('usuario') },
    acuse_log: {
      ts: ['created_at'],
      force: byUser('usuario'),
      relations: { acuses: { table: 'acuses', local: 'acuse_id', foreign: 'id' } },
    },

    /* ── Calendario de tareas ── */
    // rowScope: cada usuario ve y toca solo las tareas de sus almacenes habilitados
    // (panel admin → Permisos → Calendario de tareas). Sin restricción: todos.
    tareas: { live: true, ts: ['created_at', 'updated_at'], force: byUser('usuario'), rowScope: { col: 'deposito', scope: 'calendario-almacenes' } },

    /* ── Inventario · usos internos ── */
    mercaderias: { pk: 'codigo', bool: ['activo'], ts: ['created_at'] },
    casos_ceco: { bool: ['activo'] },
    usos_internos: {
      ts: ['created_at', 'autorizado_at'],
      force: byUser('created_by'),
      relations: { uso_items: { table: 'uso_items', local: 'id', foreign: 'uso_id', many: true } },
    },
    uso_items: { bool: ['entregado'], ts: ['cargado_at', 'baja_at', 'entregado_at', 'created_at'], order: 'id' },
    uso_auditoria: { ts: ['created_at'], force: byUser('usuario') },

    /* ── Inventario · calendario de conteos ── */
    inventarios: { bool: ['diffs'], ts: ['created_at', 'updated_at'], force: byUser('usuario') },
    inventario_items: { order: 'id' },
  },
  rpc,
}
