/* ============================================================
 * otif-calc.js — Motor del OTIF POR PEDIDO
 * ------------------------------------------------------------
 * Recibe las filas de la vista otif_v_pedidos + la configuración
 * (otif_config.data) y calcula a tiempo / completo / OTIF, tiempos
 * por tramo y agrupaciones. Navegador (window.OtifCalc) y Node.
 *
 * Reglas:
 *  - Solo cuentan las clases de documento incluidas (ZCRE, ZCOS).
 *  - Pedido EVALUADO = todas sus entregas tienen fecha de entrega.
 *  - A tiempo  = horas hábiles (carga → ÚLTIMA entrega) <= SLA.
 *    Con medir_hasta = 'primera': hasta la PRIMERA entrega al cliente; lo que
 *    llega después (saldo sin stock) cuenta como INCOMPLETO, no como tarde.
 *  - Completo  = todas las líneas QUE SALIERON entregadas y facturadas con la cantidad
 *    pedida. Una línea que nunca entró en una entrega (sin stock, rechazada o pendiente)
 *    no cuenta: se mide lo que se despachó. Con contar_sin_despachar = true vuelve al
 *    OTIF clásico: esa línea deja el pedido incompleto.
 *  - Sin despacho = ninguna entrega (todas las líneas rechazadas).
 *  - Entrega en etapa 06 (no entregado) = evaluado como FUERA DE PLAZO.
 *  - Condiciones de retiro (08 salón, 09 retira el cliente): el ciclo termina en
 *    la factura (listo para retirar), no cuando el cliente lo busca.
 *  - Sin registro = salió (o está en curso) pero alguna entrega no llegó a la
 *    etapa 5 (culminado y entregado). No se evalúa: va a "Entregas sin cerrar".
 *  - Facturados sin salida (opción facturado_a_tiempo): tienen factura pero ninguna
 *    salida en transporte registrada; se dan por entregados a tiempo (o.facturado).
 *  - Horas hábiles: calendario de la config, en hora de Paraguay (UTC-3).
 * ============================================================ */
(function (root) {
  'use strict';

  var PY_OFFSET = -3 * 60;   // minutos
  var DIA = 1440;

  function crear(cfg) {
    cfg = cfg || {};
    var dias = (cfg.calendario && cfg.calendario.dias) || [null, [435, 1020], [435, 1020], [435, 1020], [435, 1020], [435, 1020], [435, 690]];
    var fer = new Set(cfg.feriados || []);
    var jornada = 0;   // jornada de referencia = la más larga (L-V)
    dias.forEach(function (d) { if (d && d[1] - d[0] > jornada) jornada = d[1] - d[0]; });
    if (!jornada) jornada = 585;
    var habiles = cfg.horas_habiles !== false;
    var clases = new Set(cfg.clases_doc_incluidas || ['ZCRE', 'ZCOS']);
    var retiro = new Set(cfg.condiciones_retiro || ['08', '09']);
    var contarSinDesp = cfg.contar_sin_despachar === true;

    // ISO → minutos "locales de Paraguay" desde epoch
    function aMin(iso) { if (!iso) return null; var t = Date.parse(iso); return isNaN(t) ? null : Math.floor(t / 60000) + PY_OFFSET; }
    function claveDia(dayIdx) { var d = new Date(dayIdx * 86400000); return d.toISOString().slice(0, 10); }
    function ventana(dayIdx) {
      if (fer.has(claveDia(dayIdx))) return null;
      var dow = new Date(dayIdx * 86400000).getUTCDay();
      return dias[dow] || null;
    }
    // minutos hábiles entre a y b (minutos locales)
    function minHabiles(a, b) {
      if (a == null || b == null) return null;
      if (!habiles) return b - a;
      if (b <= a) return 0;
      var da = Math.floor(a / DIA), db = Math.floor(b / DIA), tot = 0;
      if (db - da > 400) return (b - a) * jornada / DIA;     // salvaguarda
      for (var d = da; d <= db; d++) {
        var w = ventana(d); if (!w) continue;
        var s = d * DIA + w[0], e = d * DIA + w[1];
        var x = Math.max(s, a), y = Math.min(e, b);
        if (y > x) tot += y - x;
      }
      return tot;
    }
    function jornadas(a, b) { var m = minHabiles(a, b); return m == null ? null : (habiles ? m / jornada : m / DIA); }

    function slaDe(p) {
      var c = cfg.sla_condicion || {}, d = cfg.sla_departamento || {}, z = cfg.sla_zona || {};
      var v = parseFloat(c[p.cond_exp]); if (v > 0) return v;
      v = parseFloat(d[p.departamento]); if (v > 0) return v;
      v = parseFloat(z[p.zona]); if (v > 0) return v;
      return parseFloat(cfg.sla_default) || 7;
    }

    // Clasifica un pedido (devuelve null si su clase no cuenta)
    function evaluar(p) {
      if (p.clase_doc && !clases.has(p.clase_doc)) return null;
      var car = aMin(p.fecha_carga);
      var o = { p: p, sla: slaDe(p), estado: '', ot: false, inf: false, otif: false, ciclo: null, tramos: {} };
      if (!p.n_entregas) { o.estado = 'sin_despacho'; return o; }
      // Líneas que salieron = todas menos las que nunca entraron en una entrega.
      o.sinDesp = contarSinDesp ? 0 : Math.max(0, +p.n_sin_entrega || 0);
      var salieron = p.n_lineas - o.sinDesp;
      o.inf = p.n_lineas > 0 && salieron > 0 && p.n_completas >= salieron;
      // Alguna entrega en "06 - NO ENTREGADO": el reparto falló → se evalúa como FUERA DE PLAZO
      if (p.n_no_entregado > 0) { o.estado = 'evaluado'; o.noEnt = true; o.ot = false; o.otif = false; return o; }
      var ent = aMin(p.ts_entrega);
      if (p.n_entregadas < p.n_entregas || ent == null) {
        // Salió en transporte y falta registrar la entrega: si así se configura, se da por entregado dentro del plazo
        if (cfg.sin_cerrar_a_tiempo && p.ts_transporte) {
          o.estado = 'evaluado'; o.supuesto = true; o.ot = true; o.otif = o.inf; o.ciclo = null;
          return o;
        }
        // Facturado y sin salida en transporte: si así se configura, también se da por entregado a tiempo
        if (cfg.facturado_a_tiempo && p.ts_factura && !p.ts_transporte) {
          o.estado = 'evaluado'; o.supuesto = true; o.facturado = true; o.ot = true; o.otif = o.inf; o.ciclo = null;
          return o;
        }
        o.estado = 'sin_registro'; return o;
      }
      o.estado = 'evaluado';
      // Retira el cliente / salón (08, 09): el reloj corta cuando el pedido quedó
      // listo para retirar (factura). Lo que tarde el cliente en buscarlo no es logística.
      var fin = ent, fac0 = aMin(p.ts_factura);
      // 1ª entrega: el reloj corta cuando el cliente recibió la primera parte.
      // Si la vista todavía no trae ts_entrega_primera, sigue midiendo hasta la última.
      if (cfg.medir_hasta === 'primera') { var pri = aMin(p.ts_entrega_primera); if (pri != null && pri <= ent) { fin = pri; o.primera = p.n_entregas > 1 && pri < ent; } }
      // Inicio del reloj: 'carga' (pedido cargado, incluye la autorización) o 'creacion' (entrega creada)
      var ini = car;
      if (cfg.medir_desde === 'creacion') { var cr = aMin(p.ts_creacion); if (cr != null && cr >= car && cr <= fin) ini = cr; }
      o.inicio = ini;
      if (retiro.has(p.cond_exp) && fac0 != null && fac0 >= ini && fac0 <= fin) { fin = fac0; o.retiro = true; o.primera = false; }
      o.ciclo = jornadas(ini, fin);
      o.ot = o.ciclo <= o.sla + 1e-9;
      o.otif = o.ot && o.inf;
      // Tramos en el orden real de SAP (medido sobre 4.218 entregas):
      // carga → entrega creada → control → factura → transporte → entrega al cliente.
      // Si falta una etapa (ej. retira el cliente, sin transporte) el tramo siguiente
      // arranca desde la última etapa disponible.
      var marcas = [['car', car], ['lib', aMin(p.ts_creacion)], ['pre', aMin(p.ts_control)], ['fac', aMin(p.ts_factura)], ['tra', aMin(p.ts_transporte)], ['rep', fin]];
      if (o.retiro) marcas = marcas.slice(0, 4);   // sin transporte ni reparto: retira el cliente
      var prev = car;
      for (var i = 1; i < marcas.length; i++) {
        var t = marcas[i][1];
        if (t == null || t < prev) continue;
        o.tramos[marcas[i][0]] = jornadas(prev, t);
        prev = t;
      }
      return o;
    }

    function med(a) { if (!a.length) return null; var b = a.slice().sort(function (x, y) { return x - y; }), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
    function prom(a) { if (!a.length) return null; var s = 0; a.forEach(function (x) { s += x; }); return s / a.length; }

    function resumen(evs) {
      var g = { total: 0, evaluados: 0, ot: 0, inf: 0, otif: 0, sin_despacho: 0, sin_registro: 0, no_entregado: 0, ciclos: [], monto: 0, tramos: { lib: [], pre: [], fac: [], tra: [], rep: [] } };
      evs.forEach(function (o) {
        g.total++; g.monto += +o.p.monto_pedido || 0;
        if (o.estado === 'sin_despacho') { g.sin_despacho++; return; }
        if (o.estado === 'sin_registro') { g.sin_registro++; return; }
        g.evaluados++; if (o.ot) g.ot++; if (o.inf) g.inf++; if (o.otif) g.otif++;
        if (o.supuesto) { g.sin_registro++; g.supuestos = (g.supuestos || 0) + 1; return; }   // cuenta en el %, sin tiempo inventado
        if (o.noEnt) { g.no_entregado++; return; }   // sin fecha real de llegada: no suma al ciclo
        g.ciclos.push(o.ciclo);
        for (var k in o.tramos) if (o.tramos[k] != null) g.tramos[k].push(o.tramos[k]);
      });
      var pc = function (n) { return g.evaluados ? n / g.evaluados * 100 : null; };
      g.pOt = pc(g.ot); g.pIn = pc(g.inf); g.pOtif = pc(g.otif);
      g.cicloMed = med(g.ciclos); g.cicloProm = prom(g.ciclos);
      g.tramosMed = {}; for (var k in g.tramos) g.tramosMed[k] = med(g.tramos[k]);
      return g;
    }

    function agrupar(evs, keyFn) {
      var m = new Map();
      evs.forEach(function (o) { var k = keyFn(o.p) || '—'; if (!m.has(k)) m.set(k, []); m.get(k).push(o); });
      return Array.from(m.entries()).map(function (e) { var r = resumen(e[1]); r.clave = e[0]; return r; });
    }

    return { evaluar: evaluar, resumen: resumen, agrupar: agrupar, slaDe: slaDe, jornadas: jornadas, minHabiles: minHabiles, aMin: aMin, jornada: jornada };
  }

  var api = { crear: crear };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OtifCalc = api;
})(typeof window !== 'undefined' ? window : this);
