# Catálogos de Acuses (clientes y mercaderías)

Los catálogos viven en la base D1 `alas-calendario` (tablas `clientes` y
`articulos`). Desde la app solo se pueden **leer**; las altas manuales pasan por
las RPC `crear_cliente_acuse` y `crear_articulo_acuse` (validan código y
nombre, y rechazan duplicados con el código `23505`).

La carga masiva desde las planillas de SAP se hace aparte, junto con la
importación de datos del proyecto viejo (el script anterior escribía en
Supabase y se eliminó).
