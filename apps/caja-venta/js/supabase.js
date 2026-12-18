/* Capa de datos de Caja Ventas sobre alas-api (Cloudflare D1) vía alas-client.js.
   Mantiene la API pública window.Supabase.* que usa la UI (nombre heredado).
   Lecturas: Alas.db (subconjunto de supabase-js). Escrituras: rpc del módulo
   'pedidos' (services/alas-api/src/data/modules/caja.js), atómicas y con el
   usuario tomado del token. */
(function () {
  'use strict';

  if (!window.Alas || !window.Alas.db) {
    console.error('[CajaVenta] Falta alas-client.js antes de supabase.js');
  }

  // Compatibilidad con el alas-auth-client.js anterior: la UI lee
  // localStorage['acuse.currentUser'] y AlasAuthClient.getUserId()/auditAction().
  if (window.Alas && window.Alas.ready) {
    window.Alas.ready.then(function (ok) {
      if (!ok) return;
      var u = window.Alas.user() || {};
      try { localStorage.setItem('acuse.currentUser', u.name || u.email || 'Operador'); } catch (_) {}
      var ac = window.AlasAuthClient;
      if (ac && ac.isAuthenticated) {
        ac.getUserId = function () { return u.userId; };
        ac.auditAction = function (action, details) {
          registrarAuditoria(action, null, null, null, details || '').catch(function (e) { logErr('auditAction', e); });
        };
      }
    });
  }

  function logErr(ctx, err) { console.error('[CajaVenta] ' + ctx + ':', err); }

  function db() {
    if (!window.Alas || !window.Alas.db) throw new Error('alas-client.js no está cargado');
    return window.Alas.db;
  }

  function toError(error, ctx) {
    var e = new Error((error && error.message) || ('Error en ' + ctx));
    e.status = error && error.status;
    e.code = error && error.code;
    return e;
  }

  // Ejecuta una consulta de Alas.db y devuelve { data, count } o lanza Error.
  async function run(query, ctx) {
    if (window.Alas && window.Alas.ready) await window.Alas.ready;
    var r = await query;
    if (r.error) throw toError(r.error, ctx);
    return r;
  }

  async function rows(query, ctx) {
    var r = await run(query, ctx);
    return r.data || [];
  }

  // Funciones del módulo en el servidor (importar, cambiar estado, borrar...).
  // Las que escriben invalidan la caché de pedidos: la próxima lectura pregunta la versión.
  var RPC_LECTURA = { resumen: 1, valores_unicos: 1 };
  async function rpc(fn, args) {
    if (window.Alas && window.Alas.ready) await window.Alas.ready;
    if (!RPC_LECTURA[fn]) pcInvalidar();
    try {
      var r = await db().rpc(fn, args || {});
      if (r.error) throw toError(r.error, fn);
      return r.data;
    } finally {
      if (!RPC_LECTURA[fn]) pcInvalidar();
    }
  }

  // Trae TODAS las filas paginando (el servidor entrega hasta 20000 por consulta).
  // build() debe devolver una consulta nueva con un ORDER estable.
  async function getAllRows(build, ctx) {
    var PAGE = 10000;
    var all = [];
    for (var i = 0; i < 20; i++) {
      var page = await rows(build().range(i * PAGE, (i + 1) * PAGE - 1), ctx);
      all = all.concat(page);
      if (page.length < PAGE) break;
    }
    return all;
  }

  /* ---- CACHÉ DE PEDIDOS (egreso mínimo) ----
     La tabla pedidos se baja entera UNA vez y después se sincroniza por diferencia:
       1) se pregunta la versión de la tabla (op 'version' de alas-api: la suben las
          rpc de caja en cada escritura). Si no cambió, se usa lo que está en memoria.
       2) Si cambió, se piden solo las filas con fecha_actualizacion >= la última vista
          (menos un margen) y se mezclan por entrega. Un COUNT detecta los borrados
          definitivos: si no coincide, recarga completa.
     Panel, resumen, KPIs, comparación y calendario se calculan sobre esta misma lista
     (antes eran 3-4 descargas completas de la tabla por refresco). */
  var PC = { rows: null, byId: null, version: null, maxTs: '', checkedAt: 0, loadedAt: 0, sync: null, inval: 0, syncInval: 0 };
  var PC_FRESH_MS = 4000;            // lecturas seguidas comparten una sola consulta de versión
  var PC_OVERLAP_MS = 2 * 60000;     // margen para transacciones que confirmaron tarde
  var PC_FULL_MS = 6 * 3600000;      // recarga completa de seguridad
  var ISO_TS = /^\d{4}-\d{2}-\d{2}T/;

  function pcInvalidar() { PC.inval++; PC.checkedAt = 0; }

  // Versión de una tabla 'live' del módulo (número) o null si no se pudo leer.
  async function tableVersion(table) {
    try {
      var A = window.Alas;
      if (!A || typeof A.api !== 'function') return null;
      if (A.ready) await A.ready;
      var r = await A.api('/data/' + encodeURIComponent(A.module || 'pedidos') + '/' + encodeURIComponent(table), { method: 'POST', body: { op: 'version' } });
      var d = r && r.ok && r.data && r.data.ok !== false ? r.data.data : null;
      return d && typeof d.version === 'number' ? d.version : null;
    } catch (_) { return null; }
  }

  // Firma de la tabla: versión del servidor o, si no se pudo leer, la última
  // fecha_actualizacion + COUNT (dos consultas de una fila).
  async function pcFirma() {
    var v = await tableVersion('pedidos');
    if (v !== null) return 'v' + v;
    try {
      var u = await rows(db().from('pedidos').select('fecha_actualizacion')
        .order('fecha_actualizacion', { ascending: false, nullsFirst: false }).limit(1), 'pedidos.firma');
      var c = await run(db().from('pedidos').select('entrega', { count: 'exact', head: true }), 'pedidos.count');
      return 'p' + ((u[0] && u[0].fecha_actualizacion) || '') + '|' + c.count;
    } catch (_) { return null; }
  }

  function porEntregaAsc(a, b) {
    var x = a.entrega, y = b.entrega;
    return x < y ? -1 : x > y ? 1 : 0;
  }

  function pcSet(lista) {
    lista.sort(porEntregaAsc);
    var byId = {}, maxTs = '';
    lista.forEach(function (r) {
      byId[r.entrega] = r;
      var t = r.fecha_actualizacion;
      if (typeof t === 'string' && ISO_TS.test(t) && t > maxTs) maxTs = t;
    });
    PC.rows = lista; PC.byId = byId; PC.maxTs = maxTs;
  }

  async function pcCompleta(firma) {
    var lista = await getAllRows(function () {
      return db().from('pedidos').select('*').order('entrega', { ascending: true, nullsFirst: false });
    }, 'pedidos');
    pcSet(lista);
    PC.version = firma;
    PC.loadedAt = Date.now();
  }

  async function pcDiferencia(firma) {
    var base = Date.parse(PC.maxTs);
    if (!PC.maxTs || isNaN(base)) return pcCompleta(firma);
    var desde = new Date(base - PC_OVERLAP_MS).toISOString();
    var cambios = await getAllRows(function () {
      return db().from('pedidos').select('*').gte('fecha_actualizacion', desde)
        .order('entrega', { ascending: true, nullsFirst: false });
    }, 'pedidos.cambios');
    var byId = Object.assign({}, PC.byId);
    cambios.forEach(function (r) { byId[r.entrega] = r; });
    var lista = Object.keys(byId).map(function (k) { return byId[k]; });
    var c = await run(db().from('pedidos').select('entrega', { count: 'exact', head: true }), 'pedidos.count');
    if (typeof c.count === 'number' && c.count !== lista.length) return pcCompleta(firma); // hubo borrados
    pcSet(lista);
    PC.version = firma;
  }

  // Deja la caché al día. Devuelve true si los datos pudieron cambiar.
  function pedidosSync(force) {
    if (PC.sync) {
      // Una escritura hecha mientras corría la sincronización obliga a otra vuelta.
      return PC.sync.then(function (ch) {
        if (PC.inval === PC.syncInval) return ch;
        return pedidosSync(true).then(function (ch2) { return ch || ch2; });
      });
    }
    if (PC.rows && !force && Date.now() - PC.checkedAt < PC_FRESH_MS) return Promise.resolve(false);
    PC.syncInval = PC.inval;
    var p = (async function () {
      var habia = !!PC.rows, previa = PC.version;
      var firma = await pcFirma();
      try {
        if (!PC.rows || Date.now() - PC.loadedAt > PC_FULL_MS) await pcCompleta(firma);
        else if (firma === null || firma !== previa) await pcDiferencia(firma);
      } catch (e) {
        if (!habia) throw e;
        logErr('pedidosSync', e);      // sin conexión: se sigue con lo que hay en memoria
        PC.checkedAt = Date.now();
        return false;
      }
      PC.checkedAt = Date.now();
      return !habia || firma === null || firma !== previa;
    })();
    PC.sync = p.finally(function () { PC.sync = null; });
    return PC.sync;
  }

  async function pedidosCache() {
    await pedidosSync(false);
    return PC.rows || [];
  }

  // LIKE/ILIKE de SQL (% y _) en el navegador, sin distinguir mayúsculas.
  function likeRe(pattern) {
    var s = String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '[\\s\\S]*').replace(/_/g, '[\\s\\S]');
    return new RegExp('^' + s + '$', 'i');
  }
  function ilikeTest(value, re) { return value !== null && value !== undefined && re.test(String(value)); }
  // ORDER BY col DESC NULLS LAST
  function descNullsLast(x, y) {
    var xn = x === null || x === undefined, yn = y === null || y === undefined;
    if (xn || yn) return xn === yn ? 0 : (xn ? 1 : -1);
    return x < y ? 1 : x > y ? -1 : 0;
  }

  // Versiones vistas por tabla (para saber si conviene volver a consultar).
  var VERS = {};
  async function notarVersion(table) { VERS[table] = await tableVersion(table); }
  async function versionChanged(table) {
    var v = await tableVersion(table), prev = VERS[table];
    VERS[table] = v;
    return v === null || prev === undefined || prev === null || v !== prev;
  }

  // Texto libre para filtros or(...): sin comas, paréntesis ni comillas (rompen la sintaxis).
  function orSafe(value) {
    return String(value || '').replace(/[,()"\\]/g, ' ').trim();
  }
  function like(value) { return '%' + String(value || '').trim() + '%'; }

  /* ---- NORMALIZAR ---- */
  function normPedido(row) {
    return {
      entrega: row.entrega,
      pedido: row.pedido || '',
      solicitud: row.solicitud || '',
      cliente: row.cliente || '',
      vendedor: row.vendedor || '',
      fecha: row.fecha || '',
      usuarioEmpaque: row.usuario_empaque || '',
      almacen: row.almacen || '',
      almacenOrigen: row.almacen_origen || null,
      condExp: row.cond_exp || null,
      observacion: row.observacion || '',
      monto: Number(row.monto) || 0,
      estado: row.estado || 'pendiente',
      fechaImportacion: row.fecha_importacion || null,
      fechaActualizacion: row.fecha_actualizacion || null,
      fechaContabilizado: row.fecha_contabilizado || null,
      fechaFacturado: row.fecha_facturado || null,
      fechaAnulado: row.fecha_anulado || null,
      items: row.items || []
    };
  }

  function normItem(row) {
    return {
      material: row.material || '',
      denominacion: row.denominacion || '',
      cantidad: Number(row.cantidad) || 0,
      unidad: row.unidad || '',
      contEntr: Number(row.cont_entr) || 0,
      contArt: Number(row.cont_art) || 0
    };
  }

  function normalizeText(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/_/g, ' ')
      .trim()
      .toLowerCase();
  }

  // Almacén normalizado (sin acentos, mayúsculas) para comparar 'DEPOSITO'/'FABRICA'
  // aunque venga como 'Depósito', 'depósito', etc. Reutiliza normalizeText (quita acentos).
  function almUpper(value) {
    return normalizeText(value).toUpperCase();
  }

  // Clasificación de almacén IGUAL que el badge (renderAlmacenBadge):
  //  - exactamente FABRICA        → 'FABRICA'
  //  - vacío                      → '' (desconocido, no cuenta en ningún almacén)
  //  - cualquier otro valor       → 'DEPOSITO' (mixto/variante/código, como el badge)
  function almClass(value) {
    var a = almUpper(value);
    if (a === 'FABRICA') return 'FABRICA';
    if (!a) return '';
    return 'DEPOSITO';
  }

  function normalizePedidoEstado(value) {
    var estado = normalizeText(value);
    if (estado === 'entregado' || estado === 'terminado' || estado === 'completado') return 'contabilizado';
    if (estado === 'en transito' || estado === 'en reparto' || estado === 'transito') return 'facturado';
    if (estado === 'anulado' || estado === 'anulada' || estado === 'cancelado') return 'anulado';
    if (estado === 'contabilizado' || estado === 'facturado') return estado;
    return 'pendiente';
  }

  function normalizeApiEstado(value) {
    var estado = normalizePedidoEstado(value);
    if (estado === 'contabilizado') return 'entregado';
    if (estado === 'facturado') return 'en_transito';
    return estado;
  }

  function repartidorToApi(row) {
    row = row || {};
    return {
      ID: row.id,
      ID_Repartidor: row.id,
      Codigo_Repartidor: row.codigo || row.id || '',
      Nombre_Repartidor: row.nombre || '',
      Estado_Repartidor: row.estado || 'Activo',
      id: row.id,
      nombre: row.nombre,
      codigo: row.codigo,
      estado: row.estado
    };
  }

  function findRepartidorByPedido(pedido, repartidores) {
    var vendedor = normalizeText(pedido && pedido.vendedor);
    if (!vendedor || !Array.isArray(repartidores)) return null;
    return repartidores.find(function (rep) {
      return normalizeText(rep.nombre) === vendedor || normalizeText(rep.codigo) === vendedor || String(rep.id || '') === String(pedido.vendedor || '');
    }) || null;
  }

  function pedidoToAcuse(pedido, repartidores) {
    var p = pedido || {};
    var rep = findRepartidorByPedido(p, repartidores);
    var detalles = (p.items || []).map(function (item) {
      return {
        Cod_Mercaderia: item.material || '',
        Descr_SAP: item.denominacion || '',
        Cantidad: Number(item.cantidad) || 0,
        UM: item.unidad || '',
        Nota: '',
        Status_SAP: '',
        Jerarquia_SAP: ''
      };
    });
    var total = detalles.reduce(function (sum, item) { return sum + (Number(item.Cantidad) || 0); }, 0);
    var id = p.entrega || p.ID_Acuse || '';

    return {
      ID_Acuse: id,
      Nro_Acuse: id,
      entrega: p.entrega || '',
      pedido: p.pedido || '',
      solicitud: p.solicitud || '',
      Fecha_Emision: p.fecha || '',
      Fecha_Creacion: p.fechaImportacion || null,
      Fecha_Entrega: null,
      Fecha_Contabilizado: p.fechaContabilizado || null,
      Fecha_Facturado: p.fechaFacturado || null,
      Fecha_Anulado: p.fechaAnulado || null,
      Estado: normalizeApiEstado(p.estado),
      Almacen: p.almacen || '',
      Almacen_Origen: p.almacenOrigen || null,
      Observacion: p.observacion || '',
      Monto: Number(p.monto) || 0,
      Usuario_Creacion: p.usuarioEmpaque || '',
      Cod_Cliente: p.cliente || '',
      Nom_Cliente: p.cliente || '',
      Ruc_Cliente: '',
      Telefono_Cliente: '',
      Direc_Cliente: '',
      Ciudad_Cliente: '',
      Zona: '',
      Zona_Cliente: '',
      ID_Repartidor: rep ? rep.id : '',
      Codigo_Repartidor: rep ? (rep.codigo || rep.id || '') : '',
      Nombre_Repartidor: rep ? rep.nombre : (p.vendedor || ''),
      Motivo_Anulacion: p.estado === 'anulado' ? (p.observacion || '') : '',
      Detalle_Items: detalles.length,
      Detalle_Cantidad_Total: total,
      detalles: detalles,
      historial: [],
      acciones: []
    };
  }

  function buildAcuseSummary(rows) {
    var summary = { pendiente: 0, en_transito: 0, entregado: 0 };
    (rows || []).forEach(function (pedido) {
      var estado = normalizeApiEstado(pedido.estado);
      if (summary.hasOwnProperty(estado)) summary[estado]++;
    });
    return summary;
  }

  function acusePayloadToPedido(body) {
    body = body || {};
    return {
      entrega: body.ID_Acuse || body.Nro_Acuse || body.entrega || String(Date.now()),
      pedido: body.Pedido || body.pedido || '',
      solicitud: body.Solicitud || body.solicitud || '',
      cliente: body.Nom_Cliente || body.Cod_Cliente || body.cliente || '',
      vendedor: body.Nombre_Repartidor || body.ID_Repartidor || body.vendedor || '',
      fecha: body.Fecha_Emision || body.fecha || null,
      usuarioEmpaque: body.Usuario || body.Usuario_Creacion || '',
      items: (body.detalles || body.items || []).map(function (item) {
        return {
          material: item.Cod_Mercaderia || item.material || '',
          denominacion: item.Descr_SAP || item.denominacion || item.Cod_Mercaderia || '',
          cantidad: Number(item.Cantidad || item.cantidad || 0) || 0,
          unidad: item.UM || item.unidad || '',
          contEntr: Number(item.Cont_Entr || item.contEntr || 0) || 0,
          contArt: Number(item.Cont_Art || item.contArt || 0) || 0
        };
      })
    };
  }

  /* ---- PEDIDOS ---- */
  var Pedidos = {};

  Pedidos.importar = async function (rows, onProgress) {
    var prog = typeof onProgress === 'function' ? onProgress : function () {};
    var grupos = {};
    var _condExpExcluidos = {};

    // Detectar si viene pre-parseado (pedidos-data.js) o en formato raw Excel
    var isPreparsed = rows.length > 0 && typeof rows[0].entrega === 'string' && Array.isArray(rows[0].items);
    rows.forEach(function (r) {
      if (isPreparsed) {
        var key = String(r.entrega || '').trim();
        if (!key) return;
        grupos[key] = {
          entrega: key,
          pedido: String(r.pedido || '').trim(),
          solicitud: String(r.solicitud || '').trim(),
          cliente: String(r.cliente || '').trim(),
          vendedor: String(r.vendedor || '').trim(),
          fecha: formatearFecha(String(r.fecha || '')),
          usuarioEmpaque: String(r.usuarioEmpaque || '').trim(),
          condExp: String(r.condExp || '').trim(),
          almacen: String(r.almacen || ''),
          almacenOrigen: r.almacenOrigen || null,
          items: (r.items || []).map(function (it) {
            return { material: String(it.material || '').trim(), denominacion: String(it.denominacion || '').trim(), cantidad: Number(it.cantidad) || 0, unidad: String(it.unidad || '').trim(), contEntr: Number(it.contEntr) || 0, contArt: Number(it.contArt) || 0 };
          })
        };
      } else {
        var key = String(r.Entrega || '').trim();
        if (!key) return;
        // Saltar entregas con Cond.exp. 08 o 09 (puede llegar como número 8/9 o string '08'/'09')
        var condExp = String(r['Cond.exp.'] || r['Cond. exp.'] || r['CondExp'] || r['Cond.Exp.'] || r['Cond.Exp'] || r['Cl.exp.'] || r['Cl. exp.'] || '').trim();
        var condExpNum = parseInt(condExp, 10);
        var pe = String(r.PuestExped || r['Puest.Exped'] || r['Puest. Exped'] || r['Puesto Exped'] || r['PstExp'] || '').trim();
        if (condExpNum === 8 || condExpNum === 9) {
          if (pe !== 'ALDF') { _condExpExcluidos[key] = true; return; }
        }
        if (_condExpExcluidos[key]) return;
        if (!grupos[key]) {
          grupos[key] = {
            entrega: key,
            pedido: String(r.Pedido || '').trim(),
            solicitud: String(r['Solic.'] || r.Solic || '').trim(),
            cliente: String(r.Nombre || '').trim(),
            vendedor: String(r['Nombre Vend.'] || r.Nombre_Vend || '').trim(),
            fecha: (formatearFecha(String(r['Fecha Creac'] || r.Fecha_Creac || '')) + ' ' + excelTimeToHHMM(r['Hora Creac'] || r.Hora_Creac || '')).trim(),
            usuarioEmpaque: String(r['Usuario Empaque'] || r.Usuario_Empaque || '').trim(),
            condExp: condExp,
            almacen: '', _totalItems: 0, _aldfItems: 0, items: []
          };
        }
        grupos[key]._totalItems++;
        if (pe === 'ALDF') grupos[key]._aldfItems++;
        grupos[key].items.push({ material: String(r.Material || '').trim(), denominacion: String(r.Denomin || r.Denominacion || '').trim(), cantidad: Number(String(r['Ctd.entr.'] || r.Ctd_entr || '0').replace(',', '.')) || 0, unidad: String(r.Unidad || '').trim(), contEntr: Number(String(r['Cont.Entr'] || r.Cont_Entr || '0').replace(',', '.')) || 0, contArt: Number(String(r['Cont.Art'] || r.Cont_Art || '0').replace(',', '.')) || 0 });
      }
    });

    if (!isPreparsed) {
      Object.keys(_condExpExcluidos).forEach(function (k) { delete grupos[k]; });
      Object.keys(grupos).forEach(function (k) {
        var g = grupos[k];
        var total = g._totalItems || 0, aldf = g._aldfItems || 0;
        g.almacen = total === 0 ? '' : aldf === total ? 'FABRICA' : 'DEPOSITO';
        delete g._totalItems; delete g._aldfItems;
      });
    }

    // Mixto por cliente: si tiene FABRICA + DEPOSITO, mover FABRICA → DEPOSITO
    var _clientAlm = {};
    Object.values(grupos).forEach(function (g) {
      var c = g.cliente || '';
      if (!_clientAlm[c]) _clientAlm[c] = { hasFab: false, hasDep: false };
      if (g.almacen === 'FABRICA') _clientAlm[c].hasFab = true;
      else if (g.almacen === 'DEPOSITO') _clientAlm[c].hasDep = true;
    });
    Object.values(grupos).forEach(function (g) {
      var i = _clientAlm[g.cliente || ''];
      if (i && i.hasFab && i.hasDep && g.almacen === 'FABRICA') {
        g.almacen = 'DEPOSITO';
        g.almacenOrigen = 'FABRICA';
      }
    });

    var entregas = Object.keys(grupos);
    if (!entregas.length) return { importados: 0, actualizados: 0, total: 0 };

    // El servidor (rpc importar_pedidos) hace en una transacción por envío:
    // upsert de pedidos respetando estado y traspasos manuales, reemplazo de
    // ítems y, en el último envío, la fila de auditoría.
    var LOTE = 1000;
    var importados = 0, actualizados = 0;
    var lotes = Math.ceil(entregas.length / LOTE);
    for (var li = 0; li < lotes; li++) {
      var parte = entregas.slice(li * LOTE, (li + 1) * LOTE);
      prog(15 + Math.round(80 * li / lotes), 'Guardando ' + entregas.length + ' pedidos...', 'Lote ' + (li + 1) + ' de ' + lotes);
      var payload = parte.map(function (key) {
        var g = grupos[key];
        return {
          entrega: g.entrega, pedido: g.pedido, solicitud: g.solicitud, cliente: g.cliente, vendedor: g.vendedor,
          fecha: g.fecha || null, usuarioEmpaque: g.usuarioEmpaque, condExp: g.condExp || null,
          almacen: g.almacen || '', almacenOrigen: g.almacenOrigen || null,
          items: g.items
        };
      });
      var ultimo = li === lotes - 1;
      try {
        var res = await rpc('importar_pedidos', {
          pedidos: payload,
          final: ultimo,
          previo: { importados: importados, actualizados: actualizados }
        });
        importados += (res && res.importados) || 0;
        actualizados += (res && res.actualizados) || 0;
      } catch (e) { logErr('importar.lote ' + (li + 1), e); throw e; }
    }

    prog(100, 'Completado', '');
    return { importados: importados, actualizados: actualizados, total: entregas.length };
  };

  // Mismos filtros y orden que la consulta original (eq estado, ilike cliente/vendedor,
  // or(entrega|pedido|cliente ilike *q*), ORDER BY fecha DESC, entrega DESC NULLS LAST),
  // aplicados sobre la caché de pedidos en lugar de bajar la tabla otra vez.
  function filtrarPedidos(lista, filters) {
    var out = lista;
    if (filters) {
      if (filters.estado) out = out.filter(function (p) { return p.estado === filters.estado; });
      if (filters.cliente) { var reC = likeRe(like(filters.cliente)); out = out.filter(function (p) { return ilikeTest(p.cliente, reC); }); }
      var texto = orSafe(filters.q);
      if (texto) {
        var reQ = likeRe('%' + texto.replace(/\*/g, '%') + '%');
        out = out.filter(function (p) { return ilikeTest(p.entrega, reQ) || ilikeTest(p.pedido, reQ) || ilikeTest(p.cliente, reQ); });
      }
      if (filters.vendedor) { var reV = likeRe(like(filters.vendedor)); out = out.filter(function (p) { return ilikeTest(p.vendedor, reV); }); }
      // Las fechas se filtran más abajo por la fecha EFECTIVA del estado.
    }
    return out.slice().sort(function (a, b) {
      return descNullsLast(a.fecha, b.fecha) || descNullsLast(a.entrega, b.entrega);
    });
  }

  Pedidos.getAll = async function (filters) {
    try {
      var data = filtrarPedidos(await pedidosCache(), filters);
      if (filters && (filters.fecha || filters.fechaDesde || filters.fechaHasta)) {
        data = (data || []).filter(function (p) {
          // Filtra por la fecha EFECTIVA del estado (acción para contabilizado/facturado/anulado)
          var f = fechaEfectivaEstado(p);
          if (filters.fecha && f !== filters.fecha) return false;
          if (filters.fechaDesde && f < filters.fechaDesde) return false;
          if (filters.fechaHasta && f > filters.fechaHasta) return false;
          return true;
        });
      }
      return (data || []).map(normPedido);
    } catch (e) { logErr('getAll', e); return []; }
  };

  Pedidos.getVendedoresUnicos = async function (query) {
    try {
      var data = await rpc('valores_unicos', { columna: 'vendedor', q: query || '' });
      return (data || []).map(function (v) { return { ID: v, Nombre_Repartidor: v, Codigo_Repartidor: '' }; });
    } catch (e) { logErr('getVendedoresUnicos', e); return []; }
  };

  Pedidos.getClientesUnicos = async function (query) {
    try {
      var data = await rpc('valores_unicos', { columna: 'cliente', q: query || '' });
      return (data || []).map(function (c) { return { Cod_Cliente: c, Nom_Cliente: c }; });
    } catch (e) { logErr('getClientesUnicos', e); return []; }
  };

  Pedidos.getByEntrega = async function (entrega) {
    try {
      var r = await run(db().from('pedidos').select('*').eq('entrega', String(entrega)).maybeSingle(), 'getByEntrega');
      var pedido = r.data;
      if (!pedido) return null;
      var items = await rows(db().from('pedido_items').select('*').eq('pedido_entrega', String(entrega)), 'getByEntrega.items');
      pedido.items = (items || []).map(normItem);
      return normPedido(pedido);
    } catch (e) { logErr('getByEntrega', e); return null; }
  };

  Pedidos.getByEstado = async function (estado) {
    return Pedidos.getAll({ estado: estado });
  };

  // Conteo por estado en el servidor (GROUP BY, sin tope de filas).
  Pedidos.getResumen = async function () {
    try {
      var r = await rpc('resumen', {});
      return {
        pendientes: r.pendientes || 0, contabilizados: r.contabilizados || 0,
        facturados: r.facturados || 0, anulados: r.anulados || 0, total: r.total || 0
      };
    } catch (e) { logErr('getResumen', e); return { pendientes: 0, contabilizados: 0, facturados: 0, anulados: 0, total: 0 }; }
  };

  // El usuario de historial/auditoría lo pone el servidor desde el token;
  // el parámetro usuario queda por compatibilidad.
  Pedidos.cambiarEstado = async function (entrega, nuevoEstado, usuario, observacion) {
    try {
      await rpc('cambiar_estado', { entrega: String(entrega), estado: nuevoEstado, observacion: observacion || '' });
      return true;
    } catch (e) { logErr('cambiarEstado', e); throw e; }
  };

  Pedidos.eliminar = async function (entrega, usuario, observacion) {
    try {
      await rpc('anular', { entrega: String(entrega), observacion: observacion || 'Anulado del sistema' });
      return true;
    } catch (e) { logErr('eliminar', e); throw e; }
  };

  Pedidos.traspasar = async function (entrega, usuario) {
    try {
      await rpc('traspasar', { entrega: String(entrega) });
      return true;
    } catch (e) { logErr('traspasar', e); throw e; }
  };

  // Borrado definitivo: el servidor exige rol admin.
  Pedidos.borrar = async function (entrega, usuario) {
    try {
      await rpc('borrar', { entrega: String(entrega) });
      return true;
    } catch (e) { logErr('borrar', e); throw e; }
  };

  Pedidos.crearPedido = async function (data) {
    try {
      return await rpc('crear_pedido', {
        entrega: data.entrega || String(Date.now()),
        pedido: data.pedido || '', solicitud: data.solicitud || '',
        cliente: data.cliente || '', vendedor: data.vendedor || '',
        fecha: data.fecha || null, usuarioEmpaque: data.usuarioEmpaque || '',
        items: data.items || []
      });
    } catch (e) { logErr('crearPedido', e); throw e; }
  };

  Pedidos.actualizarPedido = async function (entrega, data) {
    try {
      var campos = {};
      ['pedido', 'solicitud', 'cliente', 'vendedor', 'fecha', 'usuarioEmpaque', 'observacion', 'monto'].forEach(function (k) {
        if (data[k] !== undefined) campos[k] = data[k];
      });
      var args = { entrega: String(entrega), campos: campos };
      if (data.items) args.items = data.items;
      await rpc('actualizar_pedido', args);
      return true;
    } catch (e) { logErr('actualizarPedido', e); throw e; }
  };

  /* ---- DASHBOARD / SUMMARY ---- */
  var Dashboard = {};

  Dashboard.getSummary = async function (scope, year, month, almacen, fechaDesde, fechaHasta) {
    var Y = year || new Date().getFullYear();
    var M = month || new Date().getMonth() + 1;
    try {
      var inicio, fin;
      if (fechaDesde || fechaHasta) {
        inicio = fechaDesde || null;
        fin = fechaHasta || null;
      } else {
        var mesFiltro = scope !== 'all' ? (Y + '-' + String(M).padStart(2, '0')) : null;
        inicio = mesFiltro ? mesFiltro + '-01' : null;
        fin = mesFiltro ? (mesFiltro + '-' + String(new Date(Y, M, 0).getDate()).padStart(2, '0')) : null;
      }

      // Toda la tabla (las fechas pueden venir en formatos no ISO y se normalizan acá),
      // tomada de la caché de pedidos: copia de las 10 columnas, ordenada por entrega.
      var data = (await pedidosCache()).map(function (p) {
        return {
          entrega: p.entrega, estado: p.estado, fecha: p.fecha, cliente: p.cliente, vendedor: p.vendedor,
          almacen: p.almacen, monto: p.monto, fecha_contabilizado: p.fecha_contabilizado,
          fecha_facturado: p.fecha_facturado, fecha_anulado: p.fecha_anulado
        };
      });
      var trendRaw = data;

      // Normalizar fechas (handles ISO, DD/MM/YYYY, DD.MM.YYYY, Excel serials)
      // y estado (null/vacío/variantes → canónico) para que el KPI cuente igual que la tabla.
      data.forEach(function (p) {
        p.fecha = formatearFecha(p.fecha);
        p.estado = normalizePedidoEstado(p.estado);
      });

      // Client-side month filter — por fecha EFECTIVA según estado
      // (contabilizado/facturado cuentan en el mes en que se hizo la acción)
      if (inicio && fin) {
        data = data.filter(function (p) { var ff = fechaEfectivaEstado(p); return ff >= inicio && ff <= fin; });
      }

      // Mapa cliente por estado — cada KPI solo mira entregas de su propio estado
      var clientMapByEstado = {};
      data.forEach(function (p) {
        var est = p.estado || '';
        var c = p.cliente || '';
        var alm = almClass(p.almacen);
        if (!clientMapByEstado[est]) clientMapByEstado[est] = {};
        if (!clientMapByEstado[est][c]) clientMapByEstado[est][c] = { hasFabrica: false, hasDeposito: false };
        if (alm === 'FABRICA') clientMapByEstado[est][c].hasFabrica = true;
        else if (alm === 'DEPOSITO') clientMapByEstado[est][c].hasDeposito = true;
      });
      function matchesAlmacen(p, alm) {
        var m = (clientMapByEstado[p.estado] || {})[p.cliente || ''];
        if (alm === 'FABRICA') return m && m.hasFabrica && !m.hasDeposito;
        if (alm === 'DEPOSITO') return m && m.hasDeposito;
        return true;
      }
      var kpiData = data;
      if (almacen === 'FABRICA' || almacen === 'DEPOSITO') {
        kpiData = data.filter(function (p) { return matchesAlmacen(p, almacen); });
      }

      // ── KPIs ──
      var kpis = {
        pendientes: 0, entregados: 0, en_transito: 0, anulados: 0, acuses: 0, total: 0,
        fabrica: 0, deposito: 0,
        monto_pendientes: 0, monto_entregados: 0, monto_en_transito: 0, monto_anulados: 0, monto_total: 0,
        monto_fabrica: 0, monto_deposito: 0
      };
      // Estado KPIs (pendientes, facturado, etc.) desde kpiData (filtrada por almacén activo)
      kpiData.forEach(function (p) {
        var m = Number(p.monto) || 0;
        kpis.total++;
        kpis.monto_total += m;
        if (p.estado === 'pendiente')          { kpis.pendientes++;  kpis.monto_pendientes  += m; }
        else if (p.estado === 'contabilizado') { kpis.entregados++;  kpis.monto_entregados  += m; }
        else if (p.estado === 'facturado')     { kpis.en_transito++; kpis.monto_en_transito += m; }
        else if (p.estado === 'anulado')       { kpis.anulados++;    kpis.monto_anulados    += m; }
      });
      // Conteos FABRICA/DEPOSITO — misma lógica por estado
      data.forEach(function (p) {
        var m = Number(p.monto) || 0;
        if (matchesAlmacen(p, 'FABRICA'))       { kpis.fabrica++;  kpis.monto_fabrica  += m; }
        else if (matchesAlmacen(p, 'DEPOSITO')) { kpis.deposito++; kpis.monto_deposito += m; }
      });
      kpis.acuses = kpis.pendientes + kpis.entregados + kpis.en_transito;

      // ── DONUT ──
      var donut = { pendientes: 0, entregados: 0, en_transito: 0, anulados: 0, total: 0 };
      kpiData.forEach(function (p) {
        if (p.estado === 'pendiente')          donut.pendientes++;
        else if (p.estado === 'contabilizado') donut.entregados++;
        else if (p.estado === 'facturado')     donut.en_transito++;
        else if (p.estado === 'anulado')       donut.anulados++;
      });
      donut.total = donut.pendientes + donut.entregados + donut.en_transito + donut.anulados;
      donut.porcentajeEntregados = donut.total > 0 ? Math.round(donut.entregados / donut.total * 100) : 0;
      donut.porcentajePendientes = donut.total > 0 ? Math.round(donut.pendientes / donut.total * 100) : 0;
      donut.porcentajeTransito   = donut.total > 0 ? Math.round(donut.en_transito / donut.total * 100) : 0;
      donut.porcentajeAnulados   = donut.total > 0 ? Math.round(donut.anulados / donut.total * 100) : 0;

      // ── TOP CLIENTES ──
      var clienteCount = {};
      kpiData.forEach(function (p) {
        var c = p.cliente || 'S/C';
        clienteCount[c] = (clienteCount[c] || 0) + 1;
      });
      var zonas = Object.keys(clienteCount)
        .map(function (c) { return { label: c, value: clienteCount[c] }; })
        .sort(function (a, b) { return b.value - a.value; })
        .slice(0, 10);

      // ── POR VENDEDOR ──
      var vendedorCount = {};
      kpiData.forEach(function (p) {
        var v = p.vendedor || 'Sin vendedor';
        vendedorCount[v] = (vendedorCount[v] || 0) + 1;
      });
      var porVendedor = Object.keys(vendedorCount)
        .map(function (v) { return { label: v, value: vendedorCount[v] }; })
        .sort(function (a, b) { return b.value - a.value; })
        .slice(0, 10);

      // ── TENDENCIA: por día (mes activo) y por mes (histórico, usa trendRaw) ──
      var acusesPorDia = {}, acusesPorMes = {};
      data.forEach(function (p) {
        if (!p.fecha) return;
        acusesPorDia[p.fecha] = (acusesPorDia[p.fecha] || 0) + 1;
      });
      trendRaw.forEach(function (p) {
        if (!p.fecha) return;
        var mesKey = p.fecha.substring(0, 7);
        acusesPorMes[mesKey] = (acusesPorMes[mesKey] || 0) + 1;
      });

      return {
        kpis: kpis,
        donut: donut,
        zonas: zonas,
        porVendedor: porVendedor,
        acusesPorDia:  Object.keys(acusesPorDia).sort().map(function (k) { return { fecha: k, total: acusesPorDia[k] }; }),
        acusesPorMes:  Object.keys(acusesPorMes).sort().map(function (k) { return { mes: k, total: acusesPorMes[k] }; }),
        acusesPorSemana: []
      };
    } catch (e) { logErr('getSummary', e); return { kpis: {}, donut: {}, zonas: [], porVendedor: [] }; }
  };

  /* ---- CALENDARIO ---- */
  var Calendario = {};

  Calendario.getMonth = async function (year, month) {
    var Y = year || new Date().getFullYear();
    var M = month || new Date().getMonth() + 1;
    var inicio = Y + '-' + String(M).padStart(2, '0') + '-01';
    var ultimoDia = new Date(Y, M, 0).getDate();
    var fin = Y + '-' + String(M).padStart(2, '0') + '-' + String(ultimoDia).padStart(2, '0');
    try {
      // fecha BETWEEN inicio AND fin sobre la caché (antes: consulta aparte a pedidos).
      var data = (await pedidosCache()).filter(function (p) {
        return typeof p.fecha === 'string' && p.fecha >= inicio && p.fecha <= fin;
      });
      var days = {};
      (data || []).forEach(function (p) {
        if (!p.fecha) return;
        if (!days[p.fecha]) days[p.fecha] = { fecha: p.fecha, total: 0, pendientes: 0, contabilizados: 0, facturados: 0 };
        days[p.fecha].total++;
        if (days[p.fecha].hasOwnProperty(p.estado)) days[p.fecha][p.estado]++;
      });
      return {
        days: Object.keys(days).map(function (k) { return days[k]; }),
        summary: { total: (data || []).length }
      };
    } catch (e) { logErr('calendario', e); return { days: [], summary: {} }; }
  };

  Calendario.getDayDetail = async function (fecha) {
    return Pedidos.getAll({ fecha: fecha });
  };

  /* ---- HISTORIAL ---- */
  var Historial = {};

  Historial.getAll = async function (page, limit, filters) {
    // page/limit pueden llegar como texto desde los parámetros de /api/auditoria
    page = Math.max(parseInt(page, 10) || 1, 1);
    limit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 2000);
    var from = (page - 1) * limit;
    var q = db().from('auditoria').select('*').order('fecha', { ascending: false, nullsFirst: false }).range(from, from + limit - 1);
    if (filters) {
      if (filters.fecha) q = q.gte('fecha', filters.fecha + 'T00:00:00').lte('fecha', filters.fecha + 'T23:59:59');
      if (filters.fechaDesde) q = q.gte('fecha', filters.fechaDesde + 'T00:00:00');
      if (filters.fechaHasta) q = q.lte('fecha', filters.fechaHasta + 'T23:59:59');
      if (filters.usuario) q = q.ilike('usuario', like(filters.usuario));
      if (filters.cliente) q = q.ilike('cliente', like(filters.cliente));
    }
    try {
      // Versión de auditoría antes de leer: el sondeo de fondo solo recarga el historial si cambió.
      await notarVersion('auditoria');
      var items = await rows(q, 'historial');
      return {
        items: items || [],
        total: (items || []).length,
        suggestions: { usuario: [], cliente: [] }
      };
    } catch (e) { logErr('historial', e); return { items: [], total: 0, suggestions: { usuario: [], cliente: [] } }; }
  };

  /* ---- REPARTIDORES ---- */
  var Repartidores = {};

  Repartidores.getAll = async function () {
    try {
      return await rows(db().from('repartidores').select('*').eq('estado', 'Activo').order('nombre'), 'repartidores');
    } catch (e) { logErr('repartidores.getAll', e); return []; }
  };

  Repartidores.crear = async function (nombre) {
    try {
      return await rpc('crear_repartidor', { nombre: nombre });
    } catch (e) { logErr('repartidores.crear', e); throw e; }
  };

  /* ---- CATÁLOGOS ---- */
  var Catalogos = {};

  Catalogos.getClientes = async function (query) {
    try {
      var q = db().from('clientes').select('*').order('nom_cliente').limit(20);
      var texto = orSafe(query);
      if (texto) q = q.or('cod_cliente.ilike.*' + texto + '*,nom_cliente.ilike.*' + texto + '*');
      var data = await rows(q, 'clientes');
      return (data || []).map(function (c) {
        return { Cod_Cliente: c.cod_cliente, Nom_Cliente: c.nom_cliente, Ruc_Cliente: c.ruc_cliente, Direc_Cliente: c.direc_cliente, Telefono_Cliente: c.telefono_cliente, Ciudad_Cliente: c.ciudad_cliente, Zona_Cliente: c.zona_cliente };
      });
    } catch (e) { logErr('clientes', e); return []; }
  };

  Catalogos.getArticulos = async function (query) {
    try {
      var q = db().from('articulos').select('*').order('descr_sap').limit(20);
      var texto = orSafe(query);
      if (texto) q = q.or('material_sap.ilike.*' + texto + '*,descr_sap.ilike.*' + texto + '*');
      var data = await rows(q, 'articulos');
      return (data || []).map(function (a) { return { Material_SAP: a.material_sap, Descr_SAP: a.descr_sap, UM_SAP: a.um_sap }; });
    } catch (e) { logErr('articulos', e); return []; }
  };

  /* ---- AUDITORÍA ---- */
  // usuario se ignora: el servidor registra al usuario del token.
  async function registrarAuditoria(accion, usuario, cliente, entrega, detalle) {
    await rpc('registrar_auditoria', { accion: accion, cliente: cliente || null, entrega: entrega || null, detalle: detalle || '' });
  }

  async function getAuditoria(params) {
    params = params || {};
    var limit = Math.min(Number(params.limit) || 500, 2000);
    var offset = Math.max(Number(params.offset) || 0, 0);
    var q = db().from('auditoria').select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);
    if (params.usuario) q = q.ilike('usuario', like(params.usuario));
    if (params.cliente) q = q.ilike('cliente', like(params.cliente));
    if (params.fechaDesde) q = q.gte('created_at', params.fechaDesde);
    if (params.fechaHasta) q = q.lte('created_at', params.fechaHasta + 'T23:59:59');
    try {
      var r = await run(q, 'getAuditoria');
      var data = r.data || [];
      return { items: data, total: typeof r.count === 'number' ? r.count : data.length };
    } catch (e) { logErr('getAuditoria', e); return { items: [], total: 0 }; }
  }

  // Notificaciones: solo id y fecha de las filas de auditoría posteriores a desdeIso
  // (antes: 50 filas completas + COUNT cada 10 s).
  async function getAuditoriaDesde(desdeIso, limit) {
    var q = db().from('auditoria').select('id,created_at')
      .gt('created_at', desdeIso)
      .order('created_at', { ascending: false })
      .limit(Math.min(Number(limit) || 50, 200));
    return rows(q, 'getAuditoriaDesde');
  }

  /* ---- HELPERS ---- */
  function excelTimeToHHMM(v) {
    var n = Number(v);
    if (!isNaN(n) && n >= 0 && n < 1) {
      var totalMin = Math.round(n * 1440);
      var h = Math.floor(totalMin / 60);
      var m = totalMin % 60;
      return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
    }
    return String(v || '').trim();
  }

  function formatearFecha(val) {
    if (!val) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
    // DD/MM/YYYY or DD.MM.YYYY (SAP exports use dots; 1 or 2 digit day/month)
    var m = val.match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})$/);
    if (m) return m[3] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0');
    var n = Number(val);
    if (!isNaN(n) && n > 40000 && n < 100000) { var d = new Date((n - 25569) * 86400 * 1000); return d.toISOString().split('T')[0]; }
    return val;
  }

  // Fecha efectiva para filtrar por mes según el ESTADO:
  //  - pendiente  → fecha de creación
  //  - contabilizado/facturado/anulado → fecha en que se hizo la acción
  // (DB 'facturado' = UI Contabilizado → fecha_contabilizado ; DB 'contabilizado' = UI Facturado → fecha_facturado)
  // Devuelve 'YYYY-MM-DD' en hora de Paraguay (UTC-3) para las fechas de acción (ISO/UTC).
  function fechaEfectivaEstado(p) {
    var est = normalizePedidoEstado(p.estado);
    var iso = null;
    if (est === 'facturado')          iso = p.fecha_contabilizado;
    else if (est === 'contabilizado') iso = p.fecha_facturado || p.fecha_contabilizado;
    else if (est === 'anulado')       iso = p.fecha_anulado;
    if (iso) {
      var d = new Date(iso);
      if (!isNaN(d.getTime())) {
        var py = new Date(d.getTime() - 3 * 3600 * 1000); // Paraguay UTC-3
        return py.getUTCFullYear() + '-' + String(py.getUTCMonth() + 1).padStart(2, '0') + '-' + String(py.getUTCDate()).padStart(2, '0');
      }
    }
    return formatearFecha(String(p.fecha || ''));
  }

  // MAX(fecha_importacion) tomado de la caché de pedidos.
  async function getLastImportDate() {
    try {
      var max = null;
      (await pedidosCache()).forEach(function (p) {
        var f = p.fecha_importacion;
        if (f !== null && f !== undefined && f !== '' && (max === null || f > max)) max = f;
      });
      return max;
    } catch (_) { return null; }
  }

  /* ---- EXPORT ---- */
  window.Supabase = {
    Pedidos: Pedidos, Dashboard: Dashboard, Calendario: Calendario,
    Historial: Historial, Repartidores: Repartidores, Catalogos: Catalogos,
    registrarAuditoria: registrarAuditoria,
    getAuditoria: getAuditoria,
    getAuditoriaDesde: getAuditoriaDesde,
    getLastImportDate: getLastImportDate,
    // Sondeo barato: true si pedidos pudo cambiar desde la última lectura (deja la caché al día).
    pedidosSync: function () { return pedidosSync(false); },
    versionChanged: versionChanged
  };

  async function getRepartidoresApi() {
    var reps = await Repartidores.getAll();
    return (reps || []).map(repartidorToApi);
  }

  async function getAcusesApiResponse(params) {
    params = params || {};
    var filters = {};

    if (params.estado && params.estado !== 'all') filters.estado = normalizePedidoEstado(params.estado);
    if (params.fecha) filters.fecha = params.fecha;
    if (params.fechaDesde) filters.fechaDesde = params.fechaDesde;
    if (params.fechaHasta) filters.fechaHasta = params.fechaHasta;
    if (params.q) filters.q = params.q;
    if (params.codCliente || params.cliente) filters.cliente = params.codCliente || params.cliente;

    var pedidos = await Pedidos.getAll(filters);
    var repartidores = [];
    try { repartidores = await Repartidores.getAll(); } catch (_) {}

    if (params.idRepartidor || params.repartidor) {
      var repId = String(params.idRepartidor || params.repartidor);
      var rep = (repartidores || []).find(function (item) {
        return String(item.id || '') === repId || String(item.codigo || '') === repId || normalizeText(item.nombre) === normalizeText(repId);
      });
      pedidos = pedidos.filter(function (pedido) {
        if (rep) return normalizeText(pedido.vendedor) === normalizeText(rep.nombre) || normalizeText(pedido.vendedor) === normalizeText(rep.codigo);
        return String(pedido.vendedor || '') === repId;
      });
    }

    if (params.almacen === 'FABRICA' || params.almacen === 'DEPOSITO') {
      // Mixto → Depósito. Solo 100% FABRICA → Fábrica.
      // Solo considerar entregas del KPI activo (kpiEstado) para determinar mixto
      var kpiEstado = params.kpiEstado || '';
      var scopePedidos = kpiEstado
        ? pedidos.filter(function (p) { return p.estado === kpiEstado; })
        : pedidos;
      var panelClientMap = {};
      scopePedidos.forEach(function (p) {
        var c = p.cliente || '';
        var alm = almClass(p.almacen);
        if (!panelClientMap[c]) panelClientMap[c] = { hasFabrica: false, hasDeposito: false };
        if (alm === 'FABRICA') panelClientMap[c].hasFabrica = true;
        else if (alm === 'DEPOSITO') panelClientMap[c].hasDeposito = true;
      });
      if (params.almacen === 'FABRICA') {
        pedidos = pedidos.filter(function (p) {
          var i = panelClientMap[p.cliente || ''];
          return i && i.hasFabrica && !i.hasDeposito;
        });
      } else {
        pedidos = pedidos.filter(function (p) {
          var i = panelClientMap[p.cliente || ''];
          return i && i.hasDeposito;
        });
      }
    }

    if (params.condExp) {
      var ce = String(params.condExp).trim();
      pedidos = pedidos.filter(function (p) {
        return String(p.condExp || '').trim() === ce;
      });
    }

    var total = pedidos.length;
    var offset = Math.max(Number(params.offset || 0) || 0, 0);
    var requestedLimit = Number(params.limit || 0) || 0;
    var limit = requestedLimit > 0 ? requestedLimit : total;
    var page = limit > 0 ? pedidos.slice(offset, offset + limit) : pedidos;

    return {
      items: page.map(function (pedido) { return pedidoToAcuse(pedido, repartidores); }),
      total: total,
      limit: limit,
      offset: offset,
      summary: buildAcuseSummary(pedidos)
    };
  }

  function normalizeApiGetRequest(path, params) {
    var mergedParams = {};

    try {
      var url = new window.URL(path, window.location.origin);
      url.searchParams.forEach(function (value, key) {
        if (mergedParams[key] === undefined) mergedParams[key] = value;
      });
      if (params) {
        Object.keys(params).forEach(function (key) {
          mergedParams[key] = params[key];
        });
      }
      return { path: url.pathname, params: mergedParams };
    } catch (_) {
      return { path: path, params: params || {} };
    }
  }

  /* ---- API INTERCEPTOR ---- */
  function hookAcuseAPI() {
    if (!window.AcuseAPI || !window.AcuseAPI.get) return;
    var origGet = window.AcuseAPI.get, origPost = window.AcuseAPI.post;
    var origPut = window.AcuseAPI.put, origPatch = window.AcuseAPI.patch;
    var origDelete = window.AcuseAPI.delete || window.AcuseAPI.del;

    window.AcuseAPI.get = async function (path, params) {
      var rawPath = path;
      var rawParams = params;
      var request = normalizeApiGetRequest(path, params);
      path = request.path;
      params = request.params;

      // Dashboard summary
      if (path === '/api/dashboard/interactivo/summary') {
        var scopeP = (params && params.scope) || 'month';
        var yearP, monthP;
        if (params && params.year && params.month) {
          yearP  = Number(params.year);
          monthP = Number(params.month);
        } else {
          var d = new Date((params && params.anchor) || undefined);
          yearP  = d.getFullYear();
          monthP = d.getMonth() + 1;
        }
        return await Dashboard.getSummary(scopeP, yearP, monthP, params && params.almacen, params && params.fechaDesde, params && params.fechaHasta);
      }
      // Dashboard resumen
      if (path === '/api/dashboard/resumen') {
        var r = await Pedidos.getResumen();
        var reps = []; try { reps = await Repartidores.getAll(); } catch (_) {}
        return { resumen: { total: r.total, pendientes: r.pendientes, repartidores: reps.length } };
      }
      // Calendar day detail
      if (path === '/api/dashboard/interactivo/panel/acuses') {
        return await getAcusesApiResponse(params && params.fecha ? params : { limit: 500 });
      }
      // Panel items
      var pm = path.match(/^\/api\/dashboard\/interactivo\/panel\/(\w+)$/);
      if (pm) {
        // Todos los paneles traen TODAS las entregas — el filtro por estado general se hace client-side
        return await getAcusesApiResponse(params);
      }
      // Pedidos list
      if (path === '/api/acuses') {
        return await getAcusesApiResponse(params);
      }
      // Single pedido
      var sm = path.match(/^\/api\/acuses\/(.+)$/);
      if (sm) {
        var p = await Pedidos.getByEntrega(decodeURIComponent(sm[1]));
        if (!p) throw new Error('Pedido no encontrado');
        var singleReps = []; try { singleReps = await Repartidores.getAll(); } catch (_) {}
        return pedidoToAcuse(p, singleReps);
      }
      // Calendar
      if (path === '/api/dashboard/interactivo/calendar') {
        return await Calendario.getMonth(Number(params && params.year) || new Date().getFullYear(), Number(params && params.month) || new Date().getMonth() + 1);
      }
      // Historial
      if (path === '/api/auditoria') {
        return await Historial.getAll((params && params.page) || 1, (params && params.limit) || 50, params);
      }
      // Clientes
      if (path === '/api/clientes') return { items: await Pedidos.getClientesUnicos((params && params.q) || '') };
      if (path === '/api/vendedores') return { items: await Pedidos.getVendedoresUnicos((params && params.q) || '') };
      // Articulos
      if (path === '/api/articulos') return { items: await Catalogos.getArticulos((params && params.q) || '') };
      // Repartidores
      if (path === '/api/repartidores') return { items: await getRepartidoresApi() };

      return origGet(rawPath, rawParams);
    };

    window.AcuseAPI.post = async function (path, body) {
      if (path === '/api/acuses') {
        var id = await Pedidos.crearPedido(acusePayloadToPedido(body));
        var created = await Pedidos.getByEntrega(id);
        return pedidoToAcuse(created);
      }
      if (/^\/api\/dashboard\/interactivo\/acuses\/.+\/print$/.test(path)) {
        var printId = decodeURIComponent(path.split('/').slice(-2)[0]);
        await registrarAuditoria('impresion', (body && body.Usuario) || localStorage.getItem('acuse.currentUser') || 'sistema', null, printId, (body && body.Observacion) || 'Impresion de acuse');
        return { success: true };
      }
      if (path === '/api/repartidores') return repartidorToApi(await Repartidores.crear(body.Nombre_Repartidor || body.nombre));
      return origPost(path, body);
    };

    window.AcuseAPI.put = async function (path, body) {
      var m = path.match(/^\/api\/acuses\/(.+)$/);
      if (m) {
        var id = decodeURIComponent(m[1]);
        await Pedidos.actualizarPedido(id, acusePayloadToPedido({ ...body, entrega: id }));
        var updated = await Pedidos.getByEntrega(id);
        return pedidoToAcuse(updated);
      }
      return origPut(path, body);
    };

    window.AcuseAPI.patch = async function (path, body) {
      var mEstado = path.match(/^\/api\/acuses\/(.+)\/estado$/);
      if (mEstado) {
        var entrega = decodeURIComponent(mEstado[1]);
        await Pedidos.cambiarEstado(entrega, normalizePedidoEstado(body.Estado), body.Usuario || localStorage.getItem('acuse.currentUser') || 'sistema', body.Observacion || '');
        var changed = await Pedidos.getByEntrega(entrega);
        return changed ? pedidoToAcuse(changed) : { ID_Acuse: entrega, Nro_Acuse: entrega, Estado: normalizeApiEstado(body.Estado) };
      }
      var mObs = path.match(/^\/api\/acuses\/(.+)\/observacion$/);
      if (mObs) {
        var entregaObs = decodeURIComponent(mObs[1]);
        await Pedidos.actualizarPedido(entregaObs, { observacion: body.Observacion || '' });
        return { success: true };
      }
      var mMonto = path.match(/^\/api\/acuses\/(.+)\/monto$/);
      if (mMonto) {
        var entregaMonto = decodeURIComponent(mMonto[1]);
        await Pedidos.actualizarPedido(entregaMonto, { monto: Number(body.Monto) || 0 });
        return { success: true };
      }
      var mAlmacen = path.match(/^\/api\/acuses\/(.+)\/almacen$/);
      if (mAlmacen) {
        var entregaAlm = decodeURIComponent(mAlmacen[1]);
        await Pedidos.traspasar(entregaAlm, body.Usuario || localStorage.getItem('acuse.currentUser') || 'sistema');
        var traspasado = await Pedidos.getByEntrega(entregaAlm);
        return traspasado ? pedidoToAcuse(traspasado) : { success: true };
      }
      return origPatch(path, body);
    };

    window.AcuseAPI.delete = async function (path, body) {
      var m = path.match(/^\/api\/acuses\/(.+)$/);
      if (m) {
        await Pedidos.eliminar(decodeURIComponent(m[1]), (body && body.Usuario) || localStorage.getItem('acuse.currentUser') || 'sistema', (body && body.Observacion) || '');
        return { success: true };
      }
      return origDelete(path, body);
    };
    window.AcuseAPI.del = window.AcuseAPI.delete;
  }

  hookAcuseAPI();
})();
