// Calculadora de flete · D1 alas-flete
export default {
  binding: 'DB_FLETE',
  tables: {
    transportistas: { bool: ['activo'] },
    camiones: {},
    repartos: { json: ['clientes'] },
    repartidores: { bool: ['activo'] },
    fact_facturas: { json: ['cambios'] },
    fact_audit: { json: ['chips'] },
    fact_reporte: { json: ['data'], pk: 'mes' },
    servicios_catalogo: {},
    clientes: { readOnly: true, pk: 'cod_cliente' },
    cuentas_factura: { readOnly: true },
    cuentas_grupos: { json: ['claves'], writeRoles: ['admin'] },
  },
}
