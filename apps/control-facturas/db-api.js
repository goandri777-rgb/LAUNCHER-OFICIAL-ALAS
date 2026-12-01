/* ============================================================
 * db-api.js — Tablero de Facturación Diaria · capa de datos
 * ------------------------------------------------------------
 * Proyecto Supabase dedicado (peusrhpqatobkjwwgmub), patrón
 * snapshot-mirror: el snapshot ya procesado del Excel se guarda
 * como JSON en `tablero_snapshot` (1 fila por mes). Los feriados
 * van en la tabla `feriados` (compartidos entre todos).
 *
 * API expuesta en window.TableroDB:
 *   ready            -> boolean (hay cliente Supabase)
 *   pullSnapshot()   -> Promise<{snapshot,anio,mes,updated_at,updated_by}|null>
 *   pushSnapshot(s,u)-> Promise<void>   (upsert por (anio,mes))
 *   pullFeriados()   -> Promise<[{id,fecha,descripcion}]>
 *   addFeriado(f,d)  -> Promise<row>
 *   delFeriado(fecha)-> Promise<void>
 *   listRegistros(n) -> Promise<[{id,entrega,estado,registrado_por,created_at}]>
 *   addRegistro(e,u,i)-> Promise<{row}|{duplicate:true}>
 *   onRegistroInsert(cb)-> unsubscribe fn (realtime best-effort)
 * ============================================================ */
(function () {
  var CFG = window.SUPABASE_CONFIG;
  var sb = null;
  try {
    if (window.supabase && CFG && CFG.url && CFG.anonKey) {
      sb = window.supabase.createClient(CFG.url, CFG.anonKey, { auth: { persistSession: false } });
    }
  } catch (e) { console.error('[TableroDB] no se pudo crear el cliente Supabase', e); }

  function assert() { if (!sb) throw new Error('Supabase no configurado'); }

  var API = {
    ready: !!sb,

    // Trae el snapshot más reciente (por updated_at). null si no hay ninguno.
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
    monthTotals: function () {
      if (!sb) return Promise.resolve([]);
      return sb.from('tablero_snapshot').select('anio,mes,t:snapshot->v2026,f:snapshot->v2026_fer,h:snapshot->v2026_hie')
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

    // Últimos registros (por fecha desc). Devuelve [] si no hay Supabase.
    listRegistros: function (limit) {
      if (!sb) return Promise.resolve([]);
      return sb.from('registro_entregas')
        .select('id,entrega,estado,registrado_por,registrado_por_id,created_at')
        .order('created_at', { ascending: false })
        .limit(limit || 500)
        .then(function (r) {
          if (r.error) { console.error('[TableroDB] listRegistros', r.error); return []; }
          return r.data || [];
        });
    },

    // TODOS los registros de un (anio,mes), sin límite. Filtra por rango de
    // created_at en el servidor y pagina en tandas de 1000 (Supabase corta en
    // 1000 por request). Los límites se calculan en hora local: new Date(y,m,1)
    // → instante UTC del inicio del mes local, así coincide con el filtro por
    // mes que hace la UI. Devuelve el mes completo (contador real).
    listRegistrosMes: function (anio, mes) {
      if (!sb) return Promise.resolve([]);
      var startISO = new Date(anio, mes, 1).toISOString();
      var endISO = new Date(anio, mes + 1, 1).toISOString();
      var SIZE = 1000, all = [];
      function page(from) {
        return sb.from('registro_entregas')
          .select('id,entrega,estado,registrado_por,registrado_por_id,created_at')
          .gte('created_at', startISO).lt('created_at', endISO)
          .order('created_at', { ascending: false })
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

    // Inserta una entrega. Resuelve { row } si ok, o { duplicate: true }
    // si esa entrega ya estaba registrada (violación del UNIQUE, code 23505).
    addRegistro: function (entrega, por, porId) {
      assert();
      return sb.from('registro_entregas')
        .insert({ entrega: entrega, registrado_por: por || null, registrado_por_id: porId || null })
        .select()
        .then(function (r) {
          if (r.error) {
            if (r.error.code === '23505') return { duplicate: true };
            throw r.error;
          }
          return { row: (r.data || [])[0] };
        });
    },

    // Suscripción realtime a nuevos registros (best-effort). Devuelve
    // una función para desuscribir, o un noop si no hay Supabase.
    onRegistroInsert: function (cb) {
      if (!sb) return function () {};
      try {
        var ch = sb.channel('registro_entregas_rt')
          .on('postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'registro_entregas' },
            function (payload) { try { cb(payload.new); } catch (_) {} })
          .subscribe();
        return function () { try { sb.removeChannel(ch); } catch (_) {} };
      } catch (e) { console.warn('[TableroDB] realtime no disponible', e); return function () {}; }
    }
  };

  window.TableroDB = API;
})();
