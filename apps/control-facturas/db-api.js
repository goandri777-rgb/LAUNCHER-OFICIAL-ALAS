/* ============================================================
 * db-api.js — Tablero de Facturación Diaria · capa de datos
 * ------------------------------------------------------------
 * Backend propio ALAS (alas-api + D1 alas-facturas) vía window.Alas.db,
 * que carga alas-client.js antes que este archivo. Patrón
 * snapshot-mirror: el snapshot ya procesado del Excel se guarda como
 * JSON en `tablero_snapshot` (1 fila por mes). Los feriados van en
 * `feriados` (compartidos). Los permisos los controla el servidor:
 * solo admin/supervisor publican snapshot y feriados.
 *
 * API expuesta en window.TableroDB:
 *   ready            -> boolean (hay cliente de datos)
 *   pullSnapshot()   -> Promise<{snapshot,anio,mes,updated_at,updated_by}|null>
 *   pushSnapshot(s,u)-> Promise<void>   (upsert por (anio,mes))
 *   pullFeriados()   -> Promise<[{id,fecha,descripcion}]>
 *   addFeriado(f,d)  -> Promise<row>
 *   delFeriado(fecha)-> Promise<void>
 *   listRegistros(n) -> Promise<[{id,entrega,estado,registrado_por,created_at}]>
 *   addRegistro(e)   -> Promise<{row}|{duplicate:true}>
 *   onRegistroInsert(cb)-> unsubscribe fn (consulta cada ~8 s)
 * ============================================================ */
(function () {
  var sb = (window.Alas && window.Alas.db) || null;
  if (!sb) console.error('[TableroDB] falta alas-client.js (window.Alas)');

  function assert() { if (!sb) throw new Error('Sin conexión con la base'); }

  var REG_COLS = 'id,entrega,estado,registrado_por,registrado_por_id,created_at';

  var API = {
    ready: !!sb,

    // Trae el snapshot más reciente. null si no hay ninguno.
    pullSnapshot: function () {
      if (!sb) return Promise.resolve(null);
      return sb.from('tablero_snapshot')
        .select('anio,mes,snapshot,updated_at,updated_by')
        // Abrir el período de datos más nuevo. Una corrección en un mes viejo
        // no debe hacer retroceder el tablero al período histórico.
        .order('anio', { ascending: false })
        .order('mes', { ascending: false })
        .order('updated_at', { ascending: false })
        .limit(1)
        .then(function (r) {
          if (r.error) { console.error('[TableroDB] pullSnapshot', r.error); return null; }
          var row = r.data && r.data[0];
          return row ? row : null;
        });
    },

    // Lista los meses que tienen snapshot (para el navegador de mes).
    listMonths: function () {
      if (!sb) return Promise.resolve([]);
      return sb.from('tablero_snapshot').select('anio,mes,updated_at')
        .order('anio', { ascending: true }).order('mes', { ascending: true })
        .then(function (r) {
          if (r.error) { console.error('[TableroDB] listMonths', r.error); return []; }
          return r.data || [];
        });
    },

    // Trae el snapshot de un (anio,mes) puntual. null si no existe.
    pullSnapshotFor: function (anio, mes) {
      if (!sb) return Promise.resolve(null);
      return sb.from('tablero_snapshot')
        .select('anio,mes,snapshot,updated_at,updated_by')
        .eq('anio', anio).eq('mes', mes).limit(1)
        .then(function (r) {
          if (r.error) { console.error('[TableroDB] pullSnapshotFor', r.error); return null; }
          return (r.data || [])[0] || null;
        });
    },

    // Guarda/actualiza el snapshot del mes (anio,mes salen del propio snapshot).
    pushSnapshot: function (snap, user) {
      assert();
      var anio = snap.cur_year, mes = snap.cur_month;
      return sb.from('tablero_snapshot')
        .upsert({
          anio: anio, mes: mes, snapshot: snap,
          updated_by: user || null, updated_at: new Date().toISOString()
        }, { onConflict: 'anio,mes' })
        .then(function (r) { if (r.error) throw r.error; });
    },

    // Total facturado de cada mes guardado, tomado de SU propio snapshot
    // (sirve para completar los meses que el histórico del Excel todavía no trae).
    // El servidor extrae solo las series (rpc month_totals), sin bajar el JSON entero.
    monthTotals: function () {
      if (!sb) return Promise.resolve([]);
      return sb.rpc('month_totals')
        .then(function (r) {
          if (r.error) { console.error('[TableroDB] monthTotals', r.error); return []; }
          return (r.data || []).map(function (x) { var i = x.mes - 1; return { anio: x.anio, mes: x.mes, t: (x.t || [])[i] || 0, f: (x.f || [])[i] || 0, h: (x.h || [])[i] || 0, at: x.t || [], af: x.f || [], ah: x.h || [] }; });
        });
    },

    pullFeriados: function () {
      if (!sb) return Promise.resolve([]);
      return sb.from('feriados').select('id,fecha,descripcion').order('fecha', { ascending: true })
        .then(function (r) {
          if (r.error) { console.error('[TableroDB] pullFeriados', r.error); return []; }
          return r.data || [];
        });
    },

    addFeriado: function (fecha, descripcion) {
      assert();
      return sb.from('feriados').upsert({ fecha: fecha, descripcion: descripcion || null }, { onConflict: 'fecha' })
        .select().then(function (r) { if (r.error) throw r.error; return (r.data || [])[0]; });
    },

    delFeriado: function (fecha) {
      assert();
      return sb.from('feriados').delete().eq('fecha', fecha)
        .then(function (r) { if (r.error) throw r.error; });
    },

    /* ── Control de Facturas · registro de entregas (pickeo) ── */

    // Últimos registros (por fecha desc). Devuelve [] si no hay conexión.
    listRegistros: function (limit) {
      if (!sb) return Promise.resolve([]);
      return sb.from('registro_entregas')
        .select(REG_COLS)
        .order('created_at', { ascending: false })
        .limit(limit || 500)
        .then(function (r) {
          if (r.error) { console.error('[TableroDB] listRegistros', r.error); return []; }
          return r.data || [];
        });
    },

    // TODOS los registros de un (anio,mes). Filtra por rango de created_at en
    // el servidor y pagina en tandas. Los límites se calculan en hora local:
    // new Date(y,m,1) → instante UTC del inicio del mes local, así coincide con
    // el filtro por mes que hace la UI.
    listRegistrosMes: function (anio, mes) {
      if (!sb) return Promise.resolve([]);
      var startISO = new Date(anio, mes, 1).toISOString();
      var endISO = new Date(anio, mes + 1, 1).toISOString();
      var SIZE = 5000, all = [];
      function page(from) {
        return sb.from('registro_entregas')
          .select(REG_COLS)
          .gte('created_at', startISO).lt('created_at', endISO)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, from + SIZE - 1)
          .then(function (r) {
            if (r.error) { console.error('[TableroDB] listRegistrosMes', r.error); return all; }
            var rows = r.data || [];
            all = all.concat(rows);
            return rows.length === SIZE ? page(from + SIZE) : all;
          });
      }
      return page(0);
    },

    // Inserta una entrega. Resuelve { row } si ok, o { duplicate: true } si esa
    // entrega ya estaba registrada (UNIQUE, code 23505). Quién la registró lo
    // completa el servidor con el usuario del token.
    addRegistro: function (entrega) {
      assert();
      return sb.from('registro_entregas')
        .insert({ entrega: entrega })
        .select(REG_COLS)
        .then(function (r) {
          if (r.error) {
            if (r.error.code === '23505') return { duplicate: true };
            throw r.error;
          }
          return { row: (r.data || [])[0] };
        });
    },

    // Registros nuevos de otros usuarios: consulta cada ~8 s (solo con la
    // pestaña visible) las filas con id mayor al último visto y llama cb(row)
    // por cada una, de la más vieja a la más nueva. Devuelve la función para cortar.
    onRegistroInsert: function (cb) {
      if (!sb) return function () {};
      var POLL_MS = 8000, lastId = null, timer = null, busy = false, stopped = false;

      function poll() {
        if (stopped || busy || document.visibilityState === 'hidden') return;
        busy = true;
        var qy = sb.from('registro_entregas').select(REG_COLS);
        if (lastId === null) {
          // Primera vuelta: solo toma la marca, no re-emite lo ya cargado.
          qy = qy.order('id', { ascending: false }).limit(1);
        } else {
          qy = qy.gt('id', lastId).order('id', { ascending: true }).limit(500);
        }
        qy.then(function (r) {
          busy = false;
          if (stopped || r.error) return;
          var rows = r.data || [];
          if (lastId === null) { lastId = rows.length ? rows[0].id : 0; return; }
          rows.forEach(function (row) {
            if (row.id > lastId) lastId = row.id;
            try { cb(row); } catch (e) { console.error('[TableroDB] onRegistroInsert', e); }
          });
        }, function () { busy = false; });
      }
      function onVis() { if (document.visibilityState === 'visible') poll(); }

      poll();
      timer = setInterval(poll, POLL_MS);
      document.addEventListener('visibilitychange', onVis);
      return function () {
        stopped = true;
        clearInterval(timer);
        document.removeEventListener('visibilitychange', onVis);
      };
    }
  };

  window.TableroDB = API;
})();
