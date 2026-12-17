// Qué tablas expone cada módulo por /data/:module/:table y en qué base D1.
// Reemplaza las políticas RLS: una tabla que no está acá no se puede tocar.
//
//   binding   nombre del binding D1 en wrangler.jsonc
//   tables    nombre → opciones:
//     json      columnas guardadas como texto JSON (se serializan/parsean solas)
//     bool      columnas 0/1 que se devuelven como true/false
//     readOnly  la app solo lee (se carga por importación)
//     pk        clave primaria (default: id)

export const DATA_MODULES = {
  flete: {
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
    },
  },
}
