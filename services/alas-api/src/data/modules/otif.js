// Reporte de pedidos en tiempo y forma (OTIF) · módulo del launcher
// "productividad-picking" · D1 alas-otif (migrations-otif/).
//
// Todos leen. Solo admin y supervisor escriben: suben el Excel de SAP
// (importaciones, pedidos, entregas, líneas, materiales, regiones) y editan
// los parámetros (otif_config). Antes esto se controlaba solo en la pantalla.
//
// Las fechas-hora van en `ts`: el importador manda '...-03:00' y la pantalla
// filtra con '...Z'; la API guarda y compara todo como ISO UTC.
const ADMIN_ROLES = ['admin', 'supervisor']

const TS_ENTREGA = [
  'ts_creacion', 'ts_preparacion', 'ts_control', 'ts_empaque', 'ts_factura',
  'ts_transporte', 'ts_manifiesto', 'ts_entrega', 'ts_ult_etapa', 'actualizado_en',
]

export default {
  binding: 'DB_OTIF',
  tables: {
    otif_importaciones: {
      ts: ['cargado_en'],
      writeRoles: ADMIN_ROLES,
      force: (access) => ({ cargado_por: access.user.full_name || access.user.username }),
    },
    otif_regiones: { pk: 'region_cod', writeRoles: ADMIN_ROLES },
    otif_pedidos: {
      pk: 'doc_vtas',
      ts: ['fecha_carga', 'actualizado_en'],
      writeRoles: ADMIN_ROLES,
    },
    otif_entregas: { pk: 'entrega', ts: TS_ENTREGA, writeRoles: ADMIN_ROLES },
    otif_materiales: { pk: 'material', writeRoles: ADMIN_ROLES },
    otif_lineas: { pk: 'doc_vtas,pos', writeRoles: ADMIN_ROLES },
    otif_config: {
      json: ['data'],
      ts: ['actualizado_en'],
      writeRoles: ADMIN_ROLES,
      defaults: (access) => ({ actualizado_por: access.user.full_name || access.user.username }),
    },
    // Una fila por pedido con los agregados de líneas y entregas (solo lectura).
    // Incluye los meses cerrados (otif_hist_pedidos, scripts/otif-anual.mjs).
    otif_v_pedidos: {
      view: true,
      ts: [
        'fecha_carga', 'ts_factura', 'ts_creacion', 'ts_control', 'ts_empaque',
        'ts_transporte', 'ts_entrega', 'ts_entrega_primera',
      ],
    },
    // Lo vivo + el histórico de meses cerrados (solo lectura). Del histórico,
    // las entregas traen solo chofer, salida, llegada y etapa.
    otif_v_entregas: { view: true, ts: ['ts_transporte', 'ts_entrega'] },
    otif_v_faltantes: { view: true },
  },
  rpc: {},
}
