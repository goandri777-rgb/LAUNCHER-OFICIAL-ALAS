// Helpers de copia de objetos (antes venían junto al bundle de supabase-js, ya eliminado).
var z = function (a, b) { return Object.assign(a, b || {}); },
    Ue = function (a, b) { return Object.assign(a, b); };
var INCIDENCIAS = [{
        id: "falta_stock",
        nm: "Falta de stock",
        c: "#EF4444"
    }, {
        id: "stock_otro_almacen",
        nm: "Stock en otro Almacen",
        c: "#F59E0B"
    }, {
        id: "averiado",
        nm: "Averiado",
        c: "#8B5CF6"
    }, {
        id: "error_precio",
        nm: "Error de precio",
        c: "#EF4444"
    }, {
        id: "error_stock",
        nm: "Error de stock",
        c: "#F59E0B"
    }, {
        id: "error_cliente",
        nm: "Error del cliente",
        c: "#8B5CF6"
    }, {
        id: "error_logistico",
        nm: "Error logístico",
        c: "#06B6D4"
    }, {
        id: "error_sistema",
        nm: "Error de sistema",
        c: "#64748B"
    }, {
        id: "duplicado",
        nm: "Pedido duplicado",
        c: "#EC4899"
    }, {
        id: "cambio_condiciones",
        nm: "Cambio de condiciones",
        c: "#F97316"
    }, {
        id: "otro",
        nm: "Otro",
        c: "#334155"
    }],

    getMotivos = function() {
        var defs = INCIDENCIAS.filter(function(i) { return i.id.indexOf("_") > 0 || i.id === "otro"; });
        try {
            var extra = JSON.parse(localStorage.getItem("customMotivos") || "[]");
            extra.forEach(function(e) { defs.push(e); });
        } catch (e) {}
        return defs;
    },
    saveMotivo = function(id, nm) {
        var list = [];
        try { list = JSON.parse(localStorage.getItem("customMotivos") || "[]"); } catch (e) {}
        list.push({ id: id, nm: nm, c: "#64748B" });
        localStorage.setItem("customMotivos", JSON.stringify(list));
        INCIDENCIAS.push({ id: id, nm: nm, c: "#64748B" });
    },

    getIncidenciaName = function(id) {
        if (!id) return null;
        var found = INCIDENCIAS.find(function(i) { return i.id === id; });
        return found ? found.nm : id;
    },
    getAlmacenColor = function(alm) {
        var map = {
            "LDAL": { from: "#1e40af", to: "#2563eb" },
            "LDFA": { from: "#0E7490", to: "#06B6D4" },
            "LDLQ": { from: "#C2410C", to: "#F97316" }
        };
        return map[alm] || { from: "#4F46E5", to: "#6366F1" };
    },
    getAlmacenStyle = function(alm) {
        var c = getAlmacenColor(alm);
        return "background:linear-gradient(135deg," + c.from + "," + c.to + ");color:#fff;font-weight:600;font-size:11px;padding:4px 12px;border-radius:100px;letter-spacing:0.4px;box-shadow:0 1px 3px " + c.from + "66;display:inline-flex;align-items:center;gap:4px";
    },
    ESTADOS = {
        pendiente: {
            nm: "Pendiente",
            c: "#F59E0B",
            bg: "rgba(245,158,11,.12)",
            tc: "#D97706",
            i: "\u23F3"
        },
        recuperado: {
            nm: "Recuperado",
            c: "#10B981",
            bg: "rgba(16,185,129,.12)",
            tc: "#059669",
            i: "\u2713"
        },
        no_recuperado: {
            nm: "No Recuperado",
            c: "#EF4444",
            bg: "rgba(239,68,68,.12)",
            tc: "#DC2626",
            i: "\u2717"
        },
        historico: {
            nm: "Hist\xF3rico",
            c: "#64748B",
            bg: "rgba(100,116,139,.12)",
            tc: "#475569",
            i: "\u25CB"
        },
        contabilizado: {
            nm: "Contabilizado",
            c: "#6366F1",
            bg: "rgba(99,102,241,.12)",
            tc: "#4F46E5",
            i: "\u2714"
        },
        facturado: {
            nm: "Facturado",
            c: "#059669",
            bg: "rgba(5,150,105,.12)",
            tc: "#047857",
            i: "\u2691"
        },
        items_borrado: {
            nm: "Reborrado",
            c: "#DC2626",
            bg: "rgba(220,38,38,.10)",
            tc: "#B91C1C",
            i: ""
        },
        sin_stock: {
            nm: "Sin Stock",
            c: "#78716C",
            bg: "rgba(120,113,108,.10)",
            tc: "#57534E",
            i: "\u2298"
        }
    },
    buildEstadoBadge = function(estado) {
        var s = ESTADOS[estado] || ESTADOS.pendiente,
            isRecuperado = estado === "recuperado",
            bg = isRecuperado ? "rgba(245,158,11,.14)" : s.bg,
            tc = isRecuperado ? "#B45309" : s.tc,
            iconColor = isRecuperado ? "#059669" : s.tc;
        return '<span class="status-badge" style="background:' + bg + ';color:' + tc + ';font-weight:700;font-size:11px;padding:4px 10px;border-radius:6px;display:inline-flex;align-items:center;gap:4px"><span style="color:' + iconColor + ';font-weight:900">' + s.i + '</span> ' + s.nm + '</span>';
    },
    buildFlujoEstadoBadge = function(estado) {
        if (estado === "recuperado") {
            return '<span class="status-badge status-badge-flow-recuperado"><span>\u2713</span> Recuperado</span>';
        }
        return buildEstadoBadge(estado);
    },
    ROLES = {
        operario: {
            nm: "Operario"
        },
        supervisor: {
            nm: "Jefe / Supervisor"
        },
        admin: {
            nm: "Administrador"
        }
    },
    USER_COLORS = ["#0066CC", "#8B5CF6", "#10B981", "#F59E0B", "#EF4444", "#06B6D4", "#EAB308", "#EC4899", "#334155", "#0F766E"];

/* ─── SESSION MIDDLEWARE ───────────────────────────────────────────── */
var SESSION_EXPIRY_MS = 8 * 60 * 60 * 1000; // 8 horas

function saveSession(user) {
    var session = { user: user, exp: Date.now() + SESSION_EXPIRY_MS };
    sessionStorage.setItem("cri_user", JSON.stringify(session));
    window.currentUser = user;
}

function loadSession() {
    try {
        var raw = sessionStorage.getItem("cri_user");
        if (!raw) return null;
        var s = JSON.parse(raw);
        if (!s) return null;
        // Formato legacy (objeto plano sin exp): lo migramos
        if (s.nombre && !s.exp) {
            saveSession(s);
            return s;
        }
        if (!s.user || !s.exp) return null;
        if (Date.now() > s.exp) {
            sessionStorage.removeItem("cri_user");
            return null;
        }
        return s.user;
    } catch(e) {
        sessionStorage.removeItem("cri_user");
        return null;
    }
}

function requireAuth() {
    var user = loadSession();
    if (!user) {
        doSessionExpired();
        throw new Error("Sesión expirada. Ingresá de nuevo.");
    }
    return user;
}

function doSessionExpired() {
    sessionStorage.removeItem("cri_user");
    window.currentUser = null;
    if (typeof stopNotifPolling === "function") stopNotifPolling();
    var app = document.getElementById("appMain");
    var login = document.getElementById("loginOverlay");
    if (app) app.style.display = "none";
    if (login) login.style.display = "flex";
    if (typeof showToast === "function") showToast("Tu sesión expiró. Ingresá de nuevo.", "info");
}

// Verificar sesión cada vez que el usuario vuelve a la pestaña
document.addEventListener("visibilitychange", function() {
    if (!document.hidden && window.currentUser && !loadSession()) {
        doSessionExpired();
    }
});

/* ─── PROTECCIÓN CONTRA FUERZA BRUTA ───────────────────────────────── */
var LOGIN_MAX_ATTEMPTS = 4;
var LOGIN_LOCKOUT_MS   = 5 * 60 * 1000; // 5 minutos
var _loginAttempts     = { count: 0, lockedUntil: 0 };

function checkLoginLock() {
    if (_loginAttempts.lockedUntil > Date.now()) {
        var secs = Math.ceil((_loginAttempts.lockedUntil - Date.now()) / 1000);
        throw new Error("Demasiados intentos fallidos. Esperá " + secs + " segundos.");
    }
}
function recordFailedAttempt() {
    _loginAttempts.count++;
    if (_loginAttempts.count >= LOGIN_MAX_ATTEMPTS) {
        _loginAttempts.lockedUntil = Date.now() + LOGIN_LOCKOUT_MS;
        _loginAttempts.count = 0;
    }
}
function resetLoginAttempts() {
    _loginAttempts.count = 0;
    _loginAttempts.lockedUntil = 0;
}

// La tabla stock ya existe en D1 (migrations-borrados); se mantiene por compatibilidad.
async function ensureStockTable() {
    return true;
}

function normalizeStockData(stockData) {
    var map = {}, order = [], merged = 0;
    (stockData || []).forEach(function(row) {
        var material = String(row.material || "").trim();
        if (!material) return;
        var almacen = String(row.almacen || "VAR").trim() || "VAR";
        var key = material + "|" + almacen;
        var cantidad = Number(row.cantidad);
        if (isNaN(cantidad)) cantidad = 0;
        if (!map[key]) {
            map[key] = {
                material: material,
                descripcion: row.descripcion || null,
                almacen: almacen,
                cantidad: cantidad
            };
            order.push(key);
        } else {
            map[key].cantidad += cantidad;
            if (!map[key].descripcion && row.descripcion) map[key].descripcion = row.descripcion;
            merged++;
        }
    });
    return {
        rows: order.map(function(key) { return map[key] }),
        merged: merged
    }
}

// Reemplaza el stock completo en una sola transacción (rpc reemplazar_stock).
async function db_updateStock(stockData) {
    requireAuth();
    var result = { inserted: 0, errors: [], merged: 0 };
    try {
        var normalized = normalizeStockData(stockData);
        result.merged = normalized.merged;
        var { data, error } = await getSupabase().rpc("reemplazar_stock", { rows: normalized.rows });
        if (error) throw error;
        result.inserted = (data && data.inserted) || 0;
    } catch (e) {
        result.errors.push(e.message);
    }
    return result;
}
async function db_updateEstadoFromSheets(contabilizados, facturados, onProgress) {
    requireAuth();
    var sup = getSupabase();
    var result = { contabilizados: 0, facturados: 0, errors: [] };
    try {
        var contKeys = {}, factKeys = {}, factFechaByKey = {}, factFacturaByKey = {}, docSeen = {}, docs = [];

        function addKey(row, target, fechaTarget, facturaTarget) {
            var doc = String(row.doc_vtas || "").trim(),
                mat = String(row.material || "").trim();
            if (!doc || !mat) return;
            var key = doc + "|" + mat;
            target[key] = true;
            if (fechaTarget && row.fecha_fact && !fechaTarget[key]) fechaTarget[key] = row.fecha_fact;
            if (facturaTarget && row.factura && !facturaTarget[key]) facturaTarget[key] = row.factura;
            if (!docSeen[doc]) {
                docSeen[doc] = true;
                docs.push(doc);
            }
        }

        (contabilizados || []).forEach(function(r) { addKey(r, contKeys) });
        (facturados || []).forEach(function(r) { addKey(r, factKeys, factFechaByKey, factFacturaByKey) });
        if (!docs.length) return result;

        var factIds = [], contIds = [], factIdMap = {}, contIdMap = {}, factFechaById = {}, factFacturaById = {};
        var DOC_CHUNK = 80, RANGE_SIZE = 1000;

        function queueUpdate(row, estado, key) {
            if (estado === "facturado") {
                if (!factIdMap[row.id]) {
                    factIdMap[row.id] = true;
                    factIds.push(row.id);
                }
                if (key && factFechaByKey[key]) factFechaById[row.id] = factFechaByKey[key];
                if (key && factFacturaByKey[key]) factFacturaById[row.id] = factFacturaByKey[key];
            } else if (!contIdMap[row.id]) {
                contIdMap[row.id] = true;
                contIds.push(row.id);
            }
        }

        function inspectRows(rows) {
            (rows || []).forEach(function(row) {
                var key = String(row.doc_vtas || "").trim() + "|" + String(row.material || "").trim();
                if (factKeys[key] && (row.estado === "contabilizado" || row.estado === "recuperado" || row.estado === "facturado")) {
                    queueUpdate(row, "facturado", key);
                } else if (contKeys[key] && row.estado === "recuperado") {
                    queueUpdate(row, "contabilizado", key);
                }
            });
        }

        for (var i = 0; i < docs.length; i += DOC_CHUNK) {
            var docChunk = docs.slice(i, i + DOC_CHUNK);
            if (onProgress) onProgress("Buscando items contabilizados/facturados", Math.min(i + docChunk.length, docs.length), docs.length);
            for (var from = 0;; from += RANGE_SIZE) {
                var query = sup.from("items_borrados")
                    .select("id, doc_vtas, material, estado")
                    .in("doc_vtas", docChunk)
                    .in("estado", ["recuperado", "contabilizado", "facturado"])
                    .order("id", { ascending: true });
                var { data: rows, error } = await query.range(from, from + RANGE_SIZE - 1);
                if (error) throw error;
                inspectRows(rows);
                if (!rows || rows.length < RANGE_SIZE) break;
            }
        }

        async function updateIdBatch(ids, estado) {
            var batchSize = 500;
            if (estado !== "facturado") {
                for (var i = 0; i < ids.length; i += batchSize) {
                    var batch = ids.slice(i, i + batchSize);
                    if (onProgress) onProgress("Actualizando estado " + estado, Math.min(i + batch.length, ids.length), ids.length);
                    var { error } = await sup.from("items_borrados").update({ estado: estado }).in("id", batch);
                    if (error) throw error;
                    result.contabilizados += batch.length;
                }
                return
            }
            var grouped = {};
            ids.forEach(function(id) {
                var fecha = factFechaById[id] || "__sin_fecha__";
                var factura = factFacturaById[id] || "";
                var groupKey = fecha + "||" + factura;
                if (!grouped[groupKey]) grouped[groupKey] = { fecha: fecha, factura: factura, ids: [] };
                grouped[groupKey].ids.push(id);
            });
            var done = 0, groupKeys = Object.keys(grouped);
            for (var gi = 0; gi < groupKeys.length; gi++) {
                var group = grouped[groupKeys[gi]], fechaKey = group.fecha, groupIds = group.ids;
                for (var fi = 0; fi < groupIds.length; fi += batchSize) {
                    var factBatch = groupIds.slice(fi, fi + batchSize),
                        payload = { estado: estado };
                    if (fechaKey !== "__sin_fecha__") payload.fecha_fact = fechaKey;
                    if (group.factura) payload.factura = group.factura;
                    if (onProgress) onProgress("Actualizando estado " + estado, Math.min(done + factBatch.length, ids.length), ids.length);
                    var { error: factError } = await sup.from("items_borrados").update(payload).in("id", factBatch);
                    if (factError) throw factError;
                    done += factBatch.length;
                    result.facturados += factBatch.length;
                }
            }
        }

        await updateIdBatch(factIds, "facturado");
        await updateIdBatch(contIds, "contabilizado");
    } catch (e) {
        result.errors.push(e.message);
    }
    return result;
}
// Datos: alas-api (Cloudflare D1) vía alas-client.js. Alas.db imita a supabase-js.
function getSupabase() {
    return window.Alas && window.Alas.db ? window.Alas.db : null
}
// Importa un lote (≤1000 filas) con la lógica de duplicados/re-borrados en el
// servidor (rpc importar_items de alas-api): pendientes y sin_stock existentes
// no se duplican; los ya gestionados pasan a items_borrado con borrado_num + 1.
async function db_importItems(items) {
    requireAuth();
    var result = { inserted: 0, updated: 0, errors: [] };
    if (!items || !items.length) return result;
    try {
        var { data, error } = await getSupabase().rpc("importar_items", { items: items });
        if (error) throw error;
        result.inserted = (data && data.inserted) || 0;
        result.updated = (data && data.updated) || 0;
    } catch (x) {
        result.errors.push({
            item: "batch",
            error: x.message
        });
    }
    return result
}
async function db_getItems(l) {
    requireAuth();
    var sup = getSupabase(), b = l.limit, allData = [], totalCount = 0;
    if (b > 0) {
        var d = sup.from("items_borrados").select("*", { count: "exact" });
        if (l.search) { const $ = l.search; d = d.or("doc_vtas.ilike.%" + $ + "%,material.ilike.%" + $ + "%,nombre.ilike.%" + $ + "%,solic.ilike.%" + $ + "%,denominacion.ilike.%" + $ + "%") }
        l.estado && (d = d.eq("estado", l.estado)), l.vendedor && (d = d.eq("vendedor_externo", l.vendedor)), l.almacen && (d = _applyAlmFilter(d, l.almacen)), l.fecha_desde && (d = d.gte("fecha_carga", l.fecha_desde)), l.fecha_hasta && (d = d.lte("fecha_carga", l.fecha_hasta));
        const g = l.page || 1, $ = (g - 1) * b, L = $ + b - 1;
        d = d.range($, L);
        const { data: k, error: E, count: I } = await d.order("fecha_carga", { ascending: !1 });
        if (E) throw E;
        return { data: k || [], count: I || 0 }
    }
    var d = sup.from("items_borrados").select("id", { count: "exact" });
    l.estado && (d = d.eq("estado", l.estado)), l.vendedor && (d = d.eq("vendedor_externo", l.vendedor)), l.fecha_desde && (d = d.gte("fecha_carga", l.fecha_desde)), l.fecha_hasta && (d = d.lte("fecha_carga", l.fecha_hasta));
    if (l.search) { const $ = l.search; d = d.or("doc_vtas.ilike.%" + $ + "%,material.ilike.%" + $ + "%,nombre.ilike.%" + $ + "%,solic.ilike.%" + $ + "%,denominacion.ilike.%" + $ + "%") }
    const { count: I, error: e1 } = await d.order("fecha_carga", { ascending: !1 });
    if (e1) throw e1;
    totalCount = I || 0;
    var batchSize = 1000;
    var batchPromises = [];
    for (var offset = 0; offset < totalCount; offset += batchSize) {
        var q = sup.from("items_borrados").select("*");
        l.estado && (q = q.eq("estado", l.estado)), l.vendedor && (q = q.eq("vendedor_externo", l.vendedor)), l.fecha_desde && (q = q.gte("fecha_carga", l.fecha_desde)), l.fecha_hasta && (q = q.lte("fecha_carga", l.fecha_hasta));
        if (l.search) { const $ = l.search; q = q.or("doc_vtas.ilike.%" + $ + "%,material.ilike.%" + $ + "%,nombre.ilike.%" + $ + "%,solic.ilike.%" + $ + "%,denominacion.ilike.%" + $ + "%") }
        batchPromises.push(q.range(offset, offset + batchSize - 1).order("fecha_carga", { ascending: !1 }));
    }
    var batchResults = await Promise.all(batchPromises);
    for (var bi = 0; bi < batchResults.length; bi++) {
        var br = batchResults[bi];
        if (br.error) throw br.error;
        if (br.data) allData = allData.concat(br.data)
    }
    return { data: allData, count: totalCount }
}
// Login local y usuarios propios: obsoletos. La sesión y los roles vienen del
// launcher ALAS (alas-client.js); no hay tabla usuarios ni PINs.
var USERS_MANAGED_MSG = "Los usuarios y roles se gestionan en el launcher ALAS.";
async function db_login() {
    throw new Error(USERS_MANAGED_MSG)
}
async function db_getUsers() {
    return []
}
async function db_getCatalogo() {
    const sup = getSupabase(),
        { data, error } = await sup.from("catalogo_materiales").select("material, marca, grupo, familia");
    if (error) throw error;
    return data || []
}
async function db_saveUser() {
    throw new Error(USERS_MANAGED_MSG)
}
async function db_updateItem(l, h) {
    requireAuth();
    const d = getSupabase(),
        g = Ue(z({}, h), {
            fecha_gestion: new Date().toISOString()
        }),
        {
            error: b
        } = await d.from("items_borrados").update(g).eq("id", l);
    if (b) throw b
}
async function db_getRecentActivity(l) {
    requireAuth();
    l = l || 5;
    const h = getSupabase(),
        {
            data: d,
            error: g
        } = await h.from("items_borrados").select("id, doc_vtas, material, nombre, estado, recuperado_por, fecha_gestion, incidencia").not("recuperado_por", "is", null).order("fecha_gestion", {
            ascending: !1
        }).limit(l);
    if (g) throw g;
    return d || []
}
async function db_getChartData(desde, hasta, almacen) {
    var sup = getSupabase();
    if (!desde) { var def = new Date(); def.setDate(def.getDate() - 90); desde = def.toISOString().substring(0, 10) }
    if (!hasta) { hasta = new Date().toISOString().substring(0, 10) }
    var qCount = sup.from("items_borrados").select("id", { count: "exact" });
    qCount = qCount.gte("fecha_carga", desde + "T00:00:00");
    qCount = qCount.lte("fecha_carga", hasta + "T23:59:59");
    if (almacen) qCount = _applyAlmFilter(qCount, almacen);
    var { count: totalCount, error: countErr } = await qCount;
    if (countErr) throw countErr;
    if (!totalCount) return [];
    var batchSize = 1000, allData = [], batchPromises = [];
    for (var offset = 0; offset < totalCount; offset += batchSize) {
        var q = sup.from("items_borrados").select("fecha_carga, total_importe");
        q = q.gte("fecha_carga", desde + "T00:00:00");
        q = q.lte("fecha_carga", hasta + "T23:59:59");
        if (almacen) q = _applyAlmFilter(q, almacen);
        batchPromises.push(q.range(offset, offset + batchSize - 1).order("fecha_carga", { ascending: !0 }))
    }
    var batchResults = await Promise.all(batchPromises);
    for (var bi = 0; bi < batchResults.length; bi++) {
        var br = batchResults[bi];
        if (br.error) throw br.error;
        if (br.data) allData = allData.concat(br.data)
    }
    var map = {};
    allData.forEach(function(r) {
        var dateKey = r.fecha_carga ? r.fecha_carga.substring(0, 10) : "Sin fecha";
        map[dateKey] = map[dateKey] || { count: 0, monto: 0 };
        map[dateKey].count++;
        map[dateKey].monto += Number(r.total_importe) || 0
    });
    return Object.entries(map).map(function(e) { return { date: e[0], count: e[1].count, monto: e[1].monto } }).sort(function(a, b) { return a.date.localeCompare(b.date) })
}
async function db_getHoyItems(estado) {
    var sup = getSupabase(), rg = _rangoDia("fecha_gestion");
    if (estado === "no_recuperado") {
        var estados = ["no_recuperado", "items_borrado", "sin_stock"];
        var results = await Promise.all(estados.map(function(est) {
            return sup.from("items_borrados").select("*").eq("estado", est).gte("fecha_gestion", rg[0]).lte("fecha_gestion", rg[1]).order("fecha_gestion", { ascending: false });
        }));
        var items = [];
        results.forEach(function(r) { if (r.error) throw r.error; if (r.data) items = items.concat(r.data); });
        items.sort(function(a, b) { return String(b.fecha_gestion || "").localeCompare(String(a.fecha_gestion || "")); });
        return items;
    }
    var dateField = estado === "facturado" ? "fecha_fact" : "fecha_gestion", rd = _rangoDia(dateField);
    var q = sup.from("items_borrados").select("*").eq("estado", estado).gte(dateField, rd[0]).lte(dateField, rd[1]).order(dateField, { ascending: false });
    var { data: d, error: e } = await q;
    if (e) throw e;
    return d || []
}
async function db_getEstadoItems(estado, limit) {
    var sup = getSupabase(), size = limit || 500;
    if (estado === "no_recuperado") {
        var estados = ["no_recuperado", "items_borrado", "sin_stock"];
        var results = await Promise.all(estados.map(function(est) {
            return sup.from("items_borrados").select("*", { count: "exact" }).eq("estado", est).order("fecha_gestion", { ascending: false }).range(0, size - 1);
        }));
        var items = [], count = 0;
        results.forEach(function(r) {
            if (r.error) throw r.error;
            count += r.count || 0;
            if (r.data) items = items.concat(r.data);
        });
        items.sort(function(a, b) { return String(b.fecha_gestion || "").localeCompare(String(a.fecha_gestion || "")); });
        return { items: items.slice(0, size), count: count };
    }
    var dateField = estado === "facturado" ? "fecha_fact" : "fecha_gestion",
        q = sup.from("items_borrados").select("*", { count: "exact" }).eq("estado", estado).order(dateField, { ascending: false }).range(0, size - 1);
    var { data: d, error: e, count: c } = await q;
    if (e) throw e;
    return { items: d || [], count: c || 0 }
}
async function db_getRecuperadosFlujoItems(scope, limit) {
    var sup = getSupabase(),
        estados = ["recuperado", "contabilizado", "facturado"],
        size = limit || 500;
    var results = await Promise.all(estados.map(function(estado) {
        var dateField = estado === "facturado" ? "fecha_fact" : "fecha_gestion",
            q = sup.from("items_borrados").select("*", { count: "exact" }).eq("estado", estado).order(dateField, { ascending: !1 }).range(0, size - 1);
        if (scope === "hoy") { var rd = _rangoDia(dateField); q = q.gte(dateField, rd[0]).lte(dateField, rd[1]); }
        return q
    }));
    var items = [], count = 0;
    results.forEach(function(r) {
        if (r.error) throw r.error;
        count += r.count || 0;
        if (r.data) items = items.concat(r.data)
    });
    var estadoOrder = { recuperado: 0, contabilizado: 1, facturado: 2 };
    items.sort(function(a, b) {
        var oa = estadoOrder[a.estado] !== undefined ? estadoOrder[a.estado] : 3;
        var ob = estadoOrder[b.estado] !== undefined ? estadoOrder[b.estado] : 3;
        if (oa !== ob) return oa - ob;
        var da = a.estado === "facturado" ? a.fecha_fact : a.fecha_gestion,
            db = b.estado === "facturado" ? b.fecha_fact : b.fecha_gestion;
        return String(db || "").localeCompare(String(da || ""))
    });
    return { items: items.slice(0, size), count: count }
}
// "Hoy" en la fecha local del navegador (Paraguay, UTC-3).
function _hoyStr() {
    var t = new Date();
    return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
}
// Rango [desde, hasta] de un día para filtrar. fecha_gestion es fecha-hora real
// (se guarda en UTC): se usa el día local. fecha_fact viene del Excel como fecha
// (medianoche): se compara por la fecha tal cual, como antes.
function _rangoDia(field, ymd) {
    ymd = ymd || _hoyStr();
    if (field === "fecha_fact") return [ymd + "T00:00:00Z", ymd + "T23:59:59Z"];
    var p = ymd.split("-"), a = new Date(+p[0], +p[1] - 1, +p[2]), b = new Date(+p[0], +p[1] - 1, +p[2] + 1);
    return [a.toISOString(), new Date(b.getTime() - 1).toISOString()];
}
// Aplica el filtro de almacén a una query. "__SIN__" = items sin almacén (null o vacío).
function _applyAlmFilter(q, alm) {
    if (!alm) return q;
    if (alm === "__SIN__") return q.or("almacen.is.null,almacen.eq.");
    return q.eq("almacen", alm);
}
async function db_getStats(l, desde, hasta, almacen) {
    requireAuth();
    const h = getSupabase();

    // 1 sola llamada a la rpc (agrupa en el servidor; admite almacén y "__SIN__")
    var _rpc = await h.rpc('get_dashboard_stats', { p_vendedor: l || null, p_desde: desde || null, p_hasta: hasta || null, p_almacen: almacen || null, p_hoy: _hoyStr() });
    if (_rpc.error) throw new Error("Error al obtener stats: " + _rpc.error.message);
    var s = _rpc.data || {};

    var flujoRecuperado        = (s.recuperado || 0) + (s.contabilizado || 0) + (s.facturado || 0),
        montoFlujoRecuperado   = (s.montoRecuperado || 0) + (s.montoContabilizado || 0) + (s.montoFacturado || 0),
        pendienteFacturar      = (s.recuperado || 0) + (s.contabilizado || 0),
        montoPendienteFacturar = (s.montoRecuperado || 0) + (s.montoContabilizado || 0),
        hoyFlujoRecuperado        = (s.hoyRecuperado || 0) + (s.hoyContabilizado || 0) + (s.hoyFacturado || 0),
        hoyMontoFlujoRecuperado   = (s.hoyMontoRecuperado || 0) + (s.hoyMontoContabilizado || 0) + (s.hoyMontoFacturado || 0),
        hoyPendienteFacturar      = (s.hoyRecuperado || 0) + (s.hoyContabilizado || 0),
        hoyMontoPendienteFacturar = (s.hoyMontoRecuperado || 0) + (s.hoyMontoContabilizado || 0);

    // Incidencias: consulta separada (datos distintos, no aplica al RPC)
    var v = {};
    try {
        var O = h.from("items_borrados").select("incidencia").eq("estado", "no_recuperado").not("incidencia", "is", null);
        if (l) O = O.eq("vendedor_externo", l);
        if (almacen) O = _applyAlmFilter(O, almacen);
        if (desde) O = O.gte("fecha_carga", desde + "T00:00:00");
        if (hasta) O = O.lte("fecha_carga", hasta + "T23:59:59");
        var { data: N } = await O;
        N && N.forEach(function(q) {
            q.incidencia && (v[q.incidencia] = (v[q.incidencia] || 0) + 1)
        })
    } catch(q) {}

    return {
        total: s.total,
        pendiente: s.pendiente,
        recuperado: s.recuperado,
        recuperadoBase: s.recuperado,
        no_recuperado: s.no_recuperado,
        contabilizado: s.contabilizado,
        facturado: s.facturado,
        recuperadoFlujo: flujoRecuperado,
        montoRecuperadoFlujo: montoFlujoRecuperado,
        pendienteFacturar: pendienteFacturar,
        montoPendienteFacturar: montoPendienteFacturar,
        totalMonto: s.montoTotal,
        montoPendiente: (s.montoTotal || 0) - (s.montoRecuperado || 0) - (s.montoNoRecuperado || 0) - (s.montoContabilizado || 0) - (s.montoFacturado || 0) - (s.montoItemsBorrado || 0) - (s.montoSinStock || 0),
        itemsBorrado: s.itemsBorrado || 0,
        montoItemsBorrado: s.montoItemsBorrado || 0,
        sinStock: s.sinStock || 0,
        montoSinStock: s.montoSinStock || 0,
        montoRecuperado: s.montoRecuperado,
        montoRecuperadoBase: s.montoRecuperado,
        montoNoRecuperado: s.montoNoRecuperado,
        montoContabilizado: s.montoContabilizado,
        montoFacturado: s.montoFacturado,
        hoyRecuperados: s.hoyRecuperado,
        hoyRecuperadosBase: s.hoyRecuperado,
        hoyMontoRecuperado: s.hoyMontoRecuperado,
        hoyMontoRecuperadoBase: s.hoyMontoRecuperado,
        hoyNoRecuperados: s.hoyNoRecuperado,
        hoyMontoNoRecuperado: s.hoyMontoNoRecuperado,
        hoyItemsBorrados: s.hoyItemsBorrado || 0,
        hoyMontoItemsBorrado: s.hoyMontoItemsBorrado || 0,
        hoySinStock: s.hoySinStock || 0,
        hoyMontoSinStock: s.hoyMontoSinStock || 0,
        hoyContabilizados: s.hoyContabilizado,
        hoyMontoContabilizado: s.hoyMontoContabilizado,
        hoyFacturados: s.hoyFacturado,
        hoyMontoFacturado: s.hoyMontoFacturado,
        hoyRecuperadoFlujo: hoyFlujoRecuperado,
        hoyMontoRecuperadoFlujo: hoyMontoFlujoRecuperado,
        hoyPendienteFacturar: hoyPendienteFacturar,
        hoyMontoPendienteFacturar: hoyMontoPendienteFacturar,
        porIncidencia: v
    }
}

function updateSidebarAvatar(l) {
    var h = document.getElementById("sidebarAvatar");
    if (h) {
        var d = (l || "?")[0].toUpperCase(),
            g = 0;
        if (l)
            for (var b = 0; b < l.length; b++) g += l.charCodeAt(b);
        var k = USER_COLORS[g % USER_COLORS.length];
        h.innerHTML = d + '<div class="online-dot"></div>', h.style.background = k
    }
}

function formatTopBrandDate(d) {
    return d.toLocaleDateString("es-AR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
    })
}

function getRowsDateRangeLabel(rows, getDateValue) {
    var minDate = null,
        maxDate = null;
    (rows || []).forEach(function(row) {
        var raw = getDateValue(row),
            dt = parseDateLocal(raw);
        if (!dt || isNaN(dt.getTime())) return;
        if (!minDate || dt < minDate) minDate = dt;
        if (!maxDate || dt > maxDate) maxDate = dt
    });
    if (!minDate || !maxDate) return "Sin registros";
    var desde = formatTopBrandDate(minDate),
        hasta = formatTopBrandDate(maxDate);
    return desde === hasta ? "Fecha: " + desde : "Desde " + desde + " hasta " + hasta
}

function updateTopBrand(l, subtitle) {
    const h = document.getElementById("topBrandTitle");
    if (!h) return;
    h.innerHTML = esc(l) + (subtitle ? ' <span class="top-brand-sub">' + esc(subtitle) + "</span>" : "")
}

function showLoaderMain(l, h) {
    const d = document.getElementById("loaderMain");
    d && (l ? (d.style.display = "flex", d.querySelector("#loaderMainText").textContent = h || "Cargando...") : d.style.display = "none")
}

function esc(l) {
    if (!l) return "";
    const h = document.createElement("div");
    return h.textContent = l, h.innerHTML
}

function escAttr(s) {
    return String(s).replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")
}

function copyChip(text) {
    if (!text || text === "-") return '<span class="chip-empty">' + esc(text||"-") + '</span>'
    var safe = esc(text), attr = escAttr(text);
    return '<span class="copy-chip" data-copy="' + attr + '">' + safe + '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></span>'
}

document.addEventListener("click", function(e) {
    var chip = e.target.closest(".copy-chip");
    if (!chip || !navigator.clipboard) return;
    var text = chip.getAttribute("data-copy");
    if (!text) return;
    navigator.clipboard.writeText(text).then(function() {
        chip.classList.add("copied");
        setTimeout(function() { chip.classList.remove("copied") }, 1000);
    });
});

function parseDateLocal(l) {
    if (!l) return null;
    if (/^\d{4}-\d{2}-\d{2}/.test(l)) {
        var p = l.substring(0, 10).split("-");
        return new Date(parseInt(p[0]), parseInt(p[1]) - 1, parseInt(p[2]))
    }
    var d = new Date(l);
    return isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate())
}
function fmtDate(l) {
    if (!l) return "-";
    try {
        const h = parseDateLocal(l);
        return !h || isNaN(h.getTime()) ? l : h.toLocaleDateString("es-AR", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric"
        })
    } catch (h) {
        return l
    }
}

function fmtNum(l) {
    if (l == null || l === "") return "-";
    var h = Number(l);
    return isNaN(h) ? l : h.toLocaleString("es-AR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    })
}

function fmtInt(l) {
    if (l == null || l === "") return "-";
    var h = Number(l);
    return isNaN(h) ? l : Math.round(h).toLocaleString("es-AR")
}

function fmtGs(l) {
    return l == null || isNaN(Number(l)) ? "Gs 0" : "Gs " + Math.round(Number(l)).toLocaleString("es-AR")
}

function fmtDateTime(l) {
    if (!l) return "-";
    try {
        const h = parseDateLocal(l);
        return !h || isNaN(h.getTime()) ? l : h.toLocaleDateString("es-AR", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        })
    } catch (h) {
        return l
    }
}

function timeAgo(l) {
    if (!l) return "";
    var h = new Date,
        d = new Date(l),
        g = h - d;
    if (g < 0) return "ahora";
    var b = Math.floor(g / 6e4);
    if (b < 1) return "ahora";
    if (b < 60) return "hace " + b + " min";
    var k = Math.floor(b / 60),
        E = b % 60,
        I = "hace " + k + "h";
    return E && (I += " " + E + "min"), I
}

var enhancedSelectRegistry = [],
    enhancedSelectDocClickBound = !1;

function pruneEnhancedSelectRegistry() {
    enhancedSelectRegistry = enhancedSelectRegistry.filter(function(entry) {
        return !!(entry && entry.root && entry.dropdown && entry.root.isConnected && entry.dropdown.isConnected)
    })
}

function registerEnhancedSelect(entry) {
    pruneEnhancedSelectRegistry();
    enhancedSelectRegistry.push(entry);
    if (!enhancedSelectDocClickBound) {
        enhancedSelectDocClickBound = !0;
        document.addEventListener("click", function(e) {
            pruneEnhancedSelectRegistry();
            enhancedSelectRegistry.forEach(function(item) {
                if (!item.root.contains(e.target)) item.dropdown.classList.remove("open")
            })
        })
    }
}

function enhanceSelect(l) {
    var h = document.getElementById(l);
    if (!h || h.dataset.enhanced) return;
    h.dataset.enhanced = "1";

    var icons = {
        itemsFilterVendedor: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
        itemsFilterStock: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="2" y="2" width="20" height="20" rx="2"/><line x1="8" y1="10" x2="16" y2="10"/></svg>',
        itemsFilterGrupo: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M4 4h7v7H4z"/><path d="M13 4h7v7h-7z"/><path d="M13 13h7v7h-7z"/><path d="M4 13h7v7H4z"/></svg>',
        itemsFilterMarca: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="7" cy="7" r="2"/><circle cx="17" cy="7" r="2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/></svg>',
        recupFilterEstado: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="9"/></svg>',
        recupFilterVendedor: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
        recupFilterGrupo: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M4 4h7v7H4z"/><path d="M13 4h7v7h-7z"/><path d="M13 13h7v7h-7z"/><path d="M4 13h7v7H4z"/></svg>',
        recupFilterMarca: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="7" cy="7" r="2"/><circle cx="17" cy="7" r="2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/></svg>',
        incidFilterVendedor: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
        incidFilterGrupo: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M4 4h7v7H4z"/><path d="M13 4h7v7h-7z"/><path d="M13 13h7v7h-7z"/><path d="M4 13h7v7H4z"/></svg>',
        incidFilterMarca: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="7" cy="7" r="2"/><circle cx="17" cy="7" r="2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/></svg>'
    };

    var d = document.createElement("div");
    d.className = "ssel";
    var g = document.createElement("button");
    g.className = "ssel-display", g.type = "button";

    var btnLeft = document.createElement("div");
    btnLeft.className = "ssel-btn-left";

    var ico = document.createElement("div");
    ico.className = "ssel-ico";
    ico.innerHTML = icons[l] || '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="7" cy="7" r="2"/><circle cx="17" cy="7" r="2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/></svg>';

    var b = document.createElement("span");
    b.className = "ssel-dt";

    btnLeft.appendChild(ico);
    btnLeft.appendChild(b);
    g.appendChild(btnLeft);

    var k = document.createElement("span");
    k.className = "ssel-arrow", k.innerHTML = '⌄', g.appendChild(k);

    var E = document.createElement("div");
    E.className = "ssel-dd";

    var searchBox = document.createElement("div");
    searchBox.className = "ssel-search-box";
    var searchIcon = document.createElement("span");
    searchIcon.className = "ssel-search-icon";
    searchIcon.innerHTML = '⌕';
    var I = document.createElement("input");
    I.className = "ssel-inp", I.placeholder = "Buscar...", I.type = "text";
    searchBox.appendChild(searchIcon);
    searchBox.appendChild(I);

    var list = document.createElement("div");
    list.className = "ssel-list";

    E.appendChild(searchBox);
    E.appendChild(list);
    d.appendChild(g);
    d.appendChild(E);
    h.parentNode.insertBefore(d, h.nextSibling);
    h.style.display = "none";
    registerEnhancedSelect({
        root: d,
        dropdown: E
    });

    function getOptions() {
        for (var arr = [], i = 0; i < h.options.length; i++) arr.push({
            value: h.options[i].value,
            label: h.options[i].textContent
        });
        return arr
    }

    function renderList(filter) {
        list.innerHTML = "";
        var opts = getOptions(),
            q = (filter || "").toLowerCase().trim(),
            count = 0;
        opts.forEach(function(opt) {
            if (!(q && opt.label.toLowerCase().indexOf(q) === -1)) {
                var item = document.createElement("div");
                item.className = "ssel-item";
                if (opt.value === h.value) item.classList.add("on");

                var span = document.createElement("span");
                span.textContent = opt.label;
                item.appendChild(span);

                var check = document.createElement("span");
                check.className = "ssel-check";
                check.textContent = "✓";
                item.appendChild(check);

                item.dataset.value = opt.value;
                item.onclick = function() {
                    h.value = opt.value;
                    b.textContent = opt.label;
                    E.classList.remove("open");
                    I.value = "";
                    renderList("");
                    var evt = document.createEvent("Event");
                    evt.initEvent("change", true, true);
                    h.dispatchEvent(evt);
                };
                list.appendChild(item);
                count++
            }
        });
        if (!count) list.innerHTML = '<div class="ssel-empty">Sin resultados</div>'
    }

    function syncLabel() {
        b.textContent = h.options[h.selectedIndex] ? h.options[h.selectedIndex].textContent : ""
    }

    syncLabel();
    renderList("");
    g.onclick = function(e) {
        e.stopPropagation();
        var open = E.classList.toggle("open");
        if (open) { I.value = ""; I.focus(); renderList("") }
    };
    I.oninput = function() { renderList(this.value) };
    I.onkeydown = function(e) {
        if (e.key === "Escape") { E.classList.remove("open"); I.value = ""; renderList("") }
    }
}

var _lastImportTs = 0;
var _TOP_TIME_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';

function _fmtTime(ts) {
    var d = new Date(ts), now = new Date();
    var hh = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
    var dd = ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2);
    var sameDay = d.getDate() === now.getDate() && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    var prev = new Date(now); prev.setDate(prev.getDate() - 1);
    var sameYest = d.getDate() === prev.getDate() && d.getMonth() === prev.getMonth() && d.getFullYear() === prev.getFullYear();
    return (sameDay ? "Hoy" : sameYest ? "Ayer" : dd) + " " + hh;
}

function setLastImportTime(ts) {
    _lastImportTs = ts;
    updateTopTime();
}

async function fetchLastImportFromSupabase() {
    try {
        var sb = getSupabase();
        if (!sb) return 0;
        var { data } = await sb.from("items_borrados").select("fecha_carga").order("fecha_carga", { ascending: false }).limit(1);
        if (data && data.length && data[0].fecha_carga) return new Date(data[0].fecha_carga).getTime();
        return 0;
    } catch (_) { return 0; }
}

async function updateTopTime() {
    var l = document.getElementById("topUpdate");
    if (!l) return;
    l.style.display = "inline-flex";
    var ts = _lastImportTs;
    if (!ts) {
        ts = await fetchLastImportFromSupabase();
        if (ts) _lastImportTs = ts;
    }
    if (!ts) { l.innerHTML = _TOP_TIME_SVG + 'Última actualización —'; return; }
    l.innerHTML = _TOP_TIME_SVG + 'Última actualización ' + _fmtTime(ts);
}

async function doRefresh() {
    var btn = document.getElementById("refreshBtn");
    if (!btn || btn.classList.contains("loading")) return;
    btn.classList.add("loading");
    try {
        var vw = document.querySelector(".vw.on");
        if (vw && vw.id === "vwDashboard") await renderDashboard();
        else {
            document.querySelectorAll(".sidebar-nav .tab").forEach(function(t) {
                if (t.classList.contains("on")) { t.click(); return }
            })
        }
    } catch (e) {
        showToast("Error al actualizar: " + e.message, "error")
    } finally {
        btn.classList.remove("loading")
    }
}

function showToast(l, h, d) {
    h = h || "info", d = d || 3500;
    var g = document.getElementById("toastContainer");
    g || (g = document.createElement("div"), g.id = "toastContainer", g.className = "toast-container", document.body.appendChild(g));
    var b = document.createElement("div");
    b.className = "toast toast-" + h, b.textContent = l, g.appendChild(b), setTimeout(function() {
        b.classList.add("toast-leaving"), setTimeout(function() {
            b.parentNode && b.parentNode.removeChild(b)
        }, 300)
    }, d)
}

function showCenteredCheck(l, isError) {
    var overlay = document.createElement("div");
    overlay.className = "confirm-check-overlay";
    overlay.innerHTML = '<div class="confirm-check-box"><div class="confirm-check-circle' + (isError ? " error" : "") + '"><svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg></div><div class="confirm-check-label">' + esc(l) + '</div></div>';
    document.body.appendChild(overlay);
    requestAnimationFrame(function() {
        setTimeout(function() {
            var box = overlay.querySelector(".confirm-check-box");
            if (box) { box.classList.add("exit"); }
            setTimeout(function() { overlay.remove(); }, 300);
        }, 900);
    });
}

function showConfirm(l, h, okLabel, cancelLabel) {
    return new Promise(function(d) {
        var g = document.createElement("div");
        okLabel = okLabel || "Confirmar";
        cancelLabel = cancelLabel || "Cancelar";
        g.className = "modal-overlay", g.style.display = "flex", g.innerHTML = '<div class="modal-box" style="max-width:400px;text-align:center"><div class="modal-body"><h3 style="margin:0 0 8px;font-size:17px;color:var(--text-main)">' + esc(l) + '</h3><p style="color:var(--text-muted);margin:0 0 20px;font-size:14px">' + esc(h) + '</p><div style="display:flex;gap:8px;justify-content:center"><button class="btn-revertir" id="confirmCancelBtn" style="padding:10px 24px">' + esc(cancelLabel) + '</button><button class="btn-recuperar" id="confirmOkBtn" style="padding:10px 24px">' + esc(okLabel) + '</button></div></div></div>', document.body.appendChild(g), requestAnimationFrame(function() {
            g.classList.add("is-open")
        });

        function b(k) {
            g.classList.remove("is-open"), g.classList.add("is-closing"), setTimeout(function() {
                g.parentNode && g.parentNode.removeChild(g), d(k)
            }, 400)
        }
        g.querySelector("#confirmCancelBtn").onclick = function() {
            b(!1)
        }, g.querySelector("#confirmOkBtn").onclick = function() {
            b(!0)
        }, g.onclick = function(k) {
            k.target === g && b(!1)
        }
    })
}

function showConfirmRecuperado(item) {
    var itemName = item ? (item.nombre || item.doc_vtas || "este item") : "este item";
    return new Promise(function(d) {
        var g = document.createElement("div");
        var detHtml = "";
        if (item) {
            detHtml += '<div style="background:#f8fafc;border-radius:8px;padding:14px;margin:0 0 16px;border:1px solid #e2e8f0"><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px 16px">';
            detHtml += '<div><div style="font-size:10px;text-transform:uppercase;letter-spacing:.5px;color:#64748b;font-weight:700;margin-bottom:2px">Cliente</div><div style="font-size:13px;font-weight:700;color:var(--text-main)">' + esc(item.nombre || "-") + '</div></div>';
            detHtml += '<div><div style="font-size:10px;text-transform:uppercase;letter-spacing:.5px;color:#64748b;font-weight:700;margin-bottom:2px">Doc Venta</div><div style="font-size:13px;font-weight:700;color:var(--text-main)">' + esc(item.doc_vtas || "-") + '</div></div>';
            detHtml += '<div style="grid-column:1/-1"><div style="font-size:10px;text-transform:uppercase;letter-spacing:.5px;color:#64748b;font-weight:700;margin-bottom:2px">Material</div><div style="font-size:13px;font-weight:700;color:var(--text-main)"><code style="background:#e2e8f0;padding:2px 6px;border-radius:4px;font-size:12px">' + esc(item.material || "-") + '</code> ' + esc(item.denominacion || "") + '</div></div>';
            detHtml += '<div><div style="font-size:10px;text-transform:uppercase;letter-spacing:.5px;color:#64748b;font-weight:700;margin-bottom:2px">Cantidad</div><div style="font-size:13px;font-weight:700;color:var(--text-main)">' + (item.cantidad_pedido || 0) + '</div></div>';
            detHtml += '<div><div style="font-size:10px;text-transform:uppercase;letter-spacing:.5px;color:#64748b;font-weight:700;margin-bottom:2px">Almac\u00E9n</div><div style="font-size:13px;font-weight:700;color:var(--text-main)">' + esc(item.almacen || "-") + '</div></div>';
            detHtml += '</div></div>';
        }
        g.className = "modal-overlay", g.style.display = "flex", g.innerHTML = '<div class="modal-box" style="max-width:380px !important;padding:0;overflow:hidden;border-radius:12px" onclick="event.stopPropagation()"><div style="background:#10B981;padding:18px 22px 14px;text-align:center"><div style="width:40px;height:40px;border-radius:50%;background:rgba(255,255,255,0.2);display:flex;align-items:center;justify-content:center;margin:0 auto 8px"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg></div><h3 style="margin:0;font-size:16px;font-weight:800;color:white">Confirmar Recuperaci\u00F3n</h3></div><div style="padding:18px 22px 20px">' + detHtml + '<div style="display:flex;gap:10px"><button class="btn-revertir" id="confirmRecupCancel" style="flex:1;padding:12px;font-size:13px;font-weight:600;border-radius:8px">Cancelar</button><button id="confirmRecupOk" style="flex:1;padding:12px;font-size:13px;font-weight:800;background:#10B981;color:white;border:none;border-radius:8px;cursor:pointer;box-shadow:0 4px 12px rgba(16,185,129,0.3)">S\u00ED, Recuperado</button></div></div></div>', document.body.appendChild(g), requestAnimationFrame(function() {
            g.classList.add("is-open")
        });

        function b(k) {
            g.classList.remove("is-open"), g.classList.add("is-closing"), setTimeout(function() {
                g.parentNode && g.parentNode.removeChild(g), d(k)
            }, 400)
        }
        g.querySelector("#confirmRecupCancel").onclick = function() {
            b(!1)
        }, g.querySelector("#confirmRecupOk").onclick = function() {
            b(!0)
        }, g.onclick = function(k) {
            k.target === g && b(!1)
        }
    })
}

function showNoRecuperadoModal(itemId) {
    var g = document.createElement("div"),
        item = (itemsState.all || []).find(function(x) { return x.id === itemId; }),
        motivos = getMotivos(),
        selectedMotivo = "",
        chipsHtml = "";
    motivos.forEach(function(m) {
        chipsHtml += '<button class="motivo-chip" data-value="' + esc(m.id) + '" style="padding:8px 16px;font-size:13px;font-weight:600;border-radius:100px;border:1px solid var(--border-color);background:var(--bg-surface);color:var(--text-muted);cursor:pointer;transition:all .15s ease;box-shadow:0 1px 3px rgba(0,0,0,0.04)">' + esc(m.nm) + "</button>";
    });
    chipsHtml += '<button class="motivo-chip motivo-otro" style="padding:8px 16px;font-size:13px;font-weight:600;border-radius:100px;border:1px dashed var(--border-color);background:transparent;color:var(--brand-light);cursor:pointer;transition:all .15s ease">Otro...</button>';
    g.className = "modal-overlay", g.style.display = "flex", g.innerHTML = '<div class="modal-box" style="max-width:380px !important;padding:0;overflow:hidden;border-radius:12px" onclick="event.stopPropagation()"><div style="background:#EF4444;padding:18px 22px 14px;text-align:center"><div style="width:40px;height:40px;border-radius:50%;background:rgba(255,255,255,0.2);display:flex;align-items:center;justify-content:center;margin:0 auto 8px"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></div><h3 style="margin:0;font-size:16px;font-weight:800;color:white">No Recuperado</h3></div><div style="padding:18px 22px 20px"><div style="margin-bottom:16px"><label style="display:block;font-size:11px;text-transform:uppercase;letter-spacing:1px;font-weight:800;color:var(--text-muted);margin-bottom:10px">Motivo</label><div class="motivo-chips" style="display:flex;flex-wrap:wrap;gap:8px">' + chipsHtml + '</div></div><div style="display:flex;gap:10px"><button id="noRecupCancelBtn" style="flex:1;padding:12px;font-size:13px;font-weight:600;border-radius:8px;border:1px solid var(--border-color);background:var(--bg-body);color:var(--text-main);cursor:pointer">Cancelar</button><button id="noRecupConfirmBtn" style="flex:1;padding:12px;font-size:13px;font-weight:800;background:#EF4444;color:white;border:none;border-radius:8px;cursor:pointer;box-shadow:0 4px 12px rgba(239,68,68,0.3);opacity:0.5">Confirmar</button></div></div></div>', document.body.appendChild(g), requestAnimationFrame(function() {
        g.classList.add("is-open")
    });

    var confirmBtn = g.querySelector("#noRecupConfirmBtn");

    function updateConfirm() {
        confirmBtn.style.opacity = selectedMotivo ? "1" : "0.5";
    }

    g.querySelectorAll(".motivo-chip").forEach(function(btn) {
        btn.onclick = function() {
            g.querySelectorAll(".motivo-chip").forEach(function(b) {
                b.style.borderColor = "var(--border-color)";
                b.style.background = "var(--bg-surface)";
                b.style.color = "var(--text-muted)";
            });
            if (btn.classList.contains("motivo-otro")) {
                var nuevo = prompt("Especific\u00E1 el motivo:");
                if (nuevo && nuevo.trim()) {
                    selectedMotivo = "otro";
                    btn.style.borderColor = "#EF4444";
                    btn.style.background = "rgba(239,68,68,0.1)";
                    btn.style.color = "#DC2626";
                    btn.textContent = "Otro: " + esc(nuevo.trim());
                    window._otroMotivoText = nuevo.trim();
                    updateConfirm()
                }
                return
            }
            selectedMotivo = btn.dataset.value;
            btn.style.borderColor = "#EF4444";
            btn.style.background = "rgba(239,68,68,0.1)";
            btn.style.color = "#DC2626";
            updateConfirm()
        }
    });

    function closeModal() {
        g.classList.remove("is-open"), g.classList.add("is-closing"), setTimeout(function() {
            g.parentNode && g.parentNode.removeChild(g)
        }, 400)
    }

    g.querySelector("#noRecupCancelBtn").onclick = closeModal;
    g.querySelector("#noRecupConfirmBtn").onclick = async function() {
        if (!selectedMotivo) { showToast("Seleccion\u00E1 un motivo", "error"); return }
        var motivoFinal = selectedMotivo === "otro" ? window._otroMotivoText || "otro" : selectedMotivo;
        closeModal();
        try {
            var b = window.currentUser;
            await db_updateItem(itemId, {
                estado: "no_recuperado",
                incidencia: motivoFinal,
                motivo_rechazo: "",
                recuperado_por: b ? b.nombre : "Sistema"
            });
            var k = itemsState.all.findIndex(function(E) { return E.id === itemId });
            if (k >= 0) {
                itemsState.all.splice(k, 1);
            }
            closeItemModal();
            applyItemsFilters();
            checkNewNotifications();
            showCenteredCheck("No Recuperado", true);
        } catch (e) {
            showToast("Error: " + e.message, "error")
        }
    };
    g.onclick = function(k) {
        k.target === g && closeModal()
    }
}

var _importActive = !1, _importPendingPct = null;

function setImportProgress(l) {
    _importPendingPct = l;
    if (l < 0) {
        var h = document.getElementById("gip"),
            d = document.getElementById("gipFill"),
            g = document.getElementById("gipPct");
        if (h) h.style.display = "none";
        _importActive = !1; _importPendingPct = null;
        return
    }
    if (!_importActive) {
        _importActive = !0;
        requestAnimationFrame(function rafFn() {
            var pct = _importPendingPct;
            var h = document.getElementById("gip"),
                d = document.getElementById("gipFill"),
                g = document.getElementById("gipPct");
            if (!h || !d || !g) { _importActive = !1; return }
            h.style.display = "flex", d.style.width = pct + "%", g.textContent = pct + "%";
            if (pct >= 100) { _importActive = !1; _importPendingPct = null; return }
            requestAnimationFrame(rafFn)
        })
    }
    var _bf = document.getElementById('importBgFill'), _bp = document.getElementById('importBgPct');
    if (l >= 0) { if (_bf) _bf.style.width = l + '%'; if (_bp) _bp.textContent = l + '%'; }
}
var _importJob = null;
function _createImportBanner() {
    if (document.getElementById('importBgBanner')) return;
    var el = document.createElement('div');
    el.id = 'importBgBanner';
    el.className = 'import-bg-banner';
    el.innerHTML = '<div class="import-bg-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></div><div class="import-bg-body"><span class="import-bg-label">Importando en segundo plano</span><span class="import-bg-text" id="importBgText">Preparando...</span><div class="import-bg-bar"><div class="import-bg-fill" id="importBgFill"></div></div></div><span class="import-bg-pct" id="importBgPct">0%</span><button class="import-bg-cancel" onclick="cancelBgImport()" title="Cancelar importación"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg> Cancelar</button>';
    document.body.appendChild(el);
    requestAnimationFrame(function() { requestAnimationFrame(function() { el.classList.add('is-visible'); }); });
    var src = document.getElementById('importProgressText');
    if (src) {
        var bt = document.getElementById('importBgText');
        var obs = new MutationObserver(function() { if (bt) bt.textContent = src.textContent; });
        obs.observe(src, { childList: true, characterData: true, subtree: true });
        el._textObs = obs;
    }
}
function _hideImportBanner() {
    var el = document.getElementById('importBgBanner');
    if (!el) return;
    if (el._textObs) { el._textObs.disconnect(); el._textObs = null; }
    el.classList.remove('is-visible');
    setTimeout(function() { if (el.parentNode) el.parentNode.removeChild(el); }, 400);
}
function cancelBgImport() {
    if (_importJob) _importJob.cancelled = true;
    _hideImportBanner();
    showToast('Importación cancelada', 'warning', 3000);
}
document.addEventListener("keydown", function(l) {
    if (l.key === "Escape") {
        var h = document.getElementById("loginUserDropdown");
        if (h && h.style.display !== "none") {
            typeof setLoginSelectOpen == "function" && setLoginSelectOpen(!1);
            return
        }
        if (typeof closeFormatoHoja == "function") {
            var d = document.getElementById("formatoHojaModal");
            if (d && d.classList.contains("is-open")) {
                closeFormatoHoja();
                return
            }
        }
        if (typeof closeItemModal == "function") {
            var g = document.getElementById("itemModal");
            if (g && g.classList.contains("is-open")) {
                closeItemModal();
                return
            }
        }
        var b = document.getElementById("userModal");
        if (b && b.style.display !== "none") {
            b.style.display = "none";
            return
        }
        closeNotifDropdown()
    }
});
var notifOpen = !1, notifPollInterval = null;

function stopNotifPolling() {
    if (notifPollInterval) {
        clearInterval(notifPollInterval);
        notifPollInterval = null
    }
}

function startNotifPolling(runNow) {
    if (!window.currentUser || document.hidden) return;
    if (runNow) checkNewNotifications();
    if (notifPollInterval) return;
    notifPollInterval = setInterval(function() {
        document.hidden || checkNewNotifications()
    }, 30000)
}

function closeNotifDropdown() {
    if (notifOpen) {
        var l = document.getElementById("notifDropdown");
        l && (l.classList.remove("is-open"), setTimeout(function() {
            l.style.display = "none"
        }, 200)), notifOpen = !1
    }
}
async function checkNewNotifications() {
    if (!window.currentUser || document.hidden) return;
    var lst = localStorage.getItem("notifLastCheck");
    if (!lst) { localStorage.setItem("notifLastCheck", new Date().toISOString()); return }
    try {
        const sup = getSupabase();
        var q = sup.from("items_borrados").select("id", {
            count: "exact",
            head: !0
        }).not("recuperado_por", "is", null).gte("fecha_gestion", lst);
        var {
            count: d,
            error: g
        } = await q;
        if (g) throw g;
        var cnt = d || 0;
        var badge = document.getElementById("notifBadge");
        if (badge) { badge.textContent = cnt; badge.style.display = cnt > 0 ? "flex" : "none" }
    } catch(e) { console.warn("checkNotif:",e) }
}
async function toggleNotifDropdown() {
    var l = document.getElementById("notifDropdown");
    if (notifOpen) {
        closeNotifDropdown();
        return
    }
    l.style.display = "block", setTimeout(function() {
        l.classList.add("is-open")
    }, 10), notifOpen = !0;
    var badge = document.getElementById("notifBadge");
    if (badge) { badge.style.display = "none"; badge.textContent = "0" }
    localStorage.setItem("notifLastCheck", new Date().toISOString());
    var h = document.getElementById("notifBody");
    if (h) {
        h.innerHTML = '<div class="top-notif-loading">Cargando...</div>';
        try {
            var d = await db_getRecentActivity(10);
            d && d.length ? h.innerHTML = d.map(function(g) {
                var b = ESTADOS[g.estado] || ESTADOS.pendiente,
                    k = INCIDENCIAS.find(function(E) {
                        return E.id === g.incidencia
                    });
                return '<div class="notif-item"><span class="notif-item-dot" style="background:' + b.c + '"></span><div class="notif-item-body"><strong>' + esc(g.recuperado_por) + "</strong> marc\xF3 <strong>" + esc(g.nombre || g.doc_vtas) + '</strong><div class="notif-item-meta"><span class="status-badge" style="background:' + b.bg + ";color:" + b.tc + ';font-size:10px">' + b.nm + "</span>" + (k ? ' <span class="inc-badge" style="background:' + k.c + "22;color:" + k.c + ';font-size:9px">' + k.nm + "</span>" : "") + ' <span class="notif-item-time">' + timeAgo(g.fecha_gestion) + "</span></div></div></div>"
            }).join("") : h.innerHTML = '<div class="top-notif-empty">Sin actividad reciente</div>'
        } catch (g) {
            h.innerHTML = '<div class="top-notif-empty">Error al cargar</div>'
        }
    }
}
document.addEventListener("click", function(l) {
    var h = document.getElementById("notifBtn"),
        d = document.getElementById("notifDropdown");
    notifOpen && h && !h.contains(l.target) && d && !d.contains(l.target) && closeNotifDropdown()
}), document.addEventListener("visibilitychange", function() {
    document.hidden ? stopNotifPolling() : startNotifPolling(!0)
}), window.addEventListener("online", function() {
    var l = document.querySelector(".top-status .status-dot"),
        h = document.querySelector(".top-status");
    l && (l.style.background = "#22c55e"), h && (h.childNodes[1].textContent = "Conectado")
}), window.addEventListener("offline", function() {
    var l = document.querySelector(".top-status .status-dot"),
        h = document.querySelector(".top-status");
    l && (l.style.background = "#ef4444"), h && (h.childNodes[1].textContent = "Sin conexi\xF3n")
});
function getLoginSelectedUser() {
    const select = document.getElementById("loginUserNative");
    const selectedId = select ? select.value : "";
    return (_loginUsers || []).find(function(user) { return user.id === selectedId; }) || null;
}

function loginUserNeedsPin(userOrRole) {
    if (userOrRole && typeof userOrRole === "object" && Object.prototype.hasOwnProperty.call(userOrRole, "tiene_pin")) {
        return userOrRole.tiene_pin === true || userOrRole.tiene_pin === "true";
    }
    const rol = (typeof userOrRole === "string" ? userOrRole : (userOrRole && userOrRole.rol) || "").toLowerCase().trim();
    return rol === "admin" || rol === "supervisor";
}

function syncLoginPinVisibility(userOrRole) {
    const needsPin = loginUserNeedsPin(userOrRole || getLoginSelectedUser());
    const pinContainer = document.getElementById("loginPinContainer");
    const pinInput = document.getElementById("loginPin");
    const pinStatus = document.getElementById("loginPinStatus");
    if (pinContainer) pinContainer.style.display = needsPin ? "block" : "none";
    if (!needsPin && pinInput) pinInput.value = "";
    if (pinStatus) {
        pinStatus.textContent = "";
        pinStatus.style.display = "none";
    }
    return needsPin;
}

async function doLogin() {
    var k;
    const l = document.getElementById("loginSubmitBtn"),
        h = document.getElementById("loginError"),
        d = document.getElementById("loginPinStatus");
    h.textContent = "", h.style.display = "none", d.textContent = "";
    const g = document.getElementById("loginUserNative").value,
        b = document.getElementById("loginPin").value;
    if (!g) {
        h.textContent = "Seleccion\xE1 un usuario", h.style.display = "block";
        return
    }
    const selectedUser = getLoginSelectedUser();
    const needsPin = selectedUser ? loginUserNeedsPin(selectedUser) : true;
    if (needsPin && !b) {
        h.textContent = "Ingres\u00e1 tu PIN", h.style.display = "block";
        document.getElementById("loginPin").focus();
        return
    }
    try { checkLoginLock(); } catch(lockErr) {
        h.textContent = lockErr.message, h.style.display = "block"; return;
    }
    l.disabled = !0, l.querySelector("#loginSubmitLabel").textContent = "Ingresando...";
    try {
        const E = await db_login();
        resetLoginAttempts();
        saveSession(E), document.getElementById("loginOverlay").style.display = "none", document.getElementById("appMain").style.display = "flex", document.getElementById("sidebarUserName").textContent = E.nombre, document.getElementById("sidebarUserRole").textContent = ((k = ROLES[E.rol]) == null ? void 0 : k.nm) || E.rol, updateSidebarAvatar(E.nombre),             (E.rol === "admin" || E.rol === "supervisor") && (document.getElementById("navAdminTitle").style.display = "block", document.getElementById("btnAdminUsers").style.display = "flex"), (E.rol === "admin" || E.rol === "operario") && (document.getElementById("btnImport").style.display = "flex"), renderDashboard(), startNotifPolling(!0)
    } catch (E) {
        recordFailedAttempt();
        var rem = LOGIN_MAX_ATTEMPTS - _loginAttempts.count;
        h.textContent = E.message + (rem > 0 && rem < LOGIN_MAX_ATTEMPTS ? " (" + rem + " intento" + (rem !== 1 ? "s" : "") + " restante)" : "");
        h.style.display = "block", l.disabled = !1, l.querySelector("#loginSubmitLabel").textContent = "Ingresar"
    }
}
let _loginUsers = [];
async function loadLoginUsers() {
    try {
        _loginUsers = await db_getUsers(), renderLoginUsers(_loginUsers)
    } catch (h) {
        var l = document.getElementById("loginError");
        l.textContent = "Error al cargar usuarios: " + h.message, l.style.display = "block"
    }
}

function renderLoginUsers(l) {
    const h = document.getElementById("loginUserNative"),
        d = document.getElementById("loginUserList");
    h.innerHTML = '<option value="">Seleccionar usuario...</option>', d.innerHTML = "", l.forEach(g => {
        var I;
        const b = document.createElement("option");
        b.value = g.id, b.textContent = g.nombre, b.dataset.rol = g.rol || "", h.appendChild(b);
        const k = document.createElement("div");
        k.className = "login-user-opt", k.setAttribute("role", "option"), k.dataset.value = g.id;
        const E = (g.nombre || "?")[0].toUpperCase();
        k.innerHTML = '<div class="login-user-opt-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg></div><div class="login-user-avatar" style="background:' + USER_COLORS[l.indexOf(g) % USER_COLORS.length] + '">' + E + '</div><div class="login-user-copy"><div class="login-user-name">' + escHtml(g.nombre) + '</div><div class="login-user-meta">' + (((I = ROLES[g.rol]) == null ? void 0 : I.nm) || g.rol) + "</div></div>", k.onclick = () => selectLoginUser(g), d.appendChild(k)
    });
    h.onchange = function() {
        const selected = (_loginUsers || []).find(function(user) { return user.id === h.value; });
        if (selected) {
            selectLoginUser(selected);
        } else {
            document.getElementById("loginUserSelectedText").innerHTML = "Seleccionar identidad...";
            syncLoginPinVisibility({ tiene_pin: false });
        }
    }
}
var escHtml = esc;
(function() {
    const l = document.getElementById("loginUserSearch");
    l && l.addEventListener("input", function() {
        const h = this.value.toLowerCase().trim(),
            d = _loginUsers.filter(g => g.nombre.toLowerCase().includes(h));
        renderLoginUsers(d.length > 0 ? d : _loginUsers)
    })
})();

function selectLoginUser(l, h, d) {
    var k;
    var user = (l && typeof l === "object") ? l : { id: l, nombre: h, rol: d };
    document.getElementById("loginUserNative").value = user.id || "";
    var g = document.getElementById("loginUserSelectedText"),
        b = ((k = ROLES[user.rol]) == null ? void 0 : k.nm) || user.rol || "";
    g.innerHTML = '<span class="login-selected-name">' + escHtml(user.nombre || "") + '</span><span class="login-selected-meta">' + escHtml(b) + "</span>", setLoginSelectOpen(!1);
    const needsPin = syncLoginPinVisibility(user);
    if (needsPin) document.getElementById("loginPin").focus();
    else document.getElementById("loginSubmitBtn").focus();
}
let loginSelectOpen = !1;

function toggleLoginSelect() {
    setLoginSelectOpen(!loginSelectOpen)
}

function setLoginSelectOpen(l) {
    loginSelectOpen = l;
    const h = document.getElementById("loginUserDropdown"),
        d = document.getElementById("loginUserDisplay");
    h.style.display = l ? "flex" : "none", d.setAttribute("aria-expanded", String(l)), l && (document.getElementById("loginUserSearch").value = "", document.getElementById("loginUserSearch").focus())
}

function logout() {
    stopNotifPolling(), sessionStorage.removeItem("cri_user"), window.currentUser = null, document.getElementById("appMain").style.display = "none", document.getElementById("loginOverlay").style.display = "flex", document.getElementById("loginPin").value = "", document.getElementById("loginPinContainer").style.display = "none", document.getElementById("loginUserSelectedText").innerHTML = "Seleccionar identidad...", document.getElementById("loginUserNative").value = "", document.getElementById("navAdminTitle").style.display = "none", document.getElementById("btnAdminUsers").style.display = "none", document.getElementById("btnImport").style.display = "none"
}
var _dashRenderSeq = 0,
    DASH_MONTH_NAMES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

function getDashDefaultMonth() {
    var now = new Date();
    return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0')
}

function isDashMonthValue(value) {
    return /^\d{4}-\d{2}$/.test(String(value || ""))
}

function getDashMonthBounds(monthValue) {
    var safeMonth = isDashMonthValue(monthValue) ? monthValue : getDashDefaultMonth(),
        parts = safeMonth.split("-"),
        year = parseInt(parts[0], 10),
        month = parseInt(parts[1], 10) - 1,
        lastDay = new Date(year, month + 1, 0).getDate();
    return {
        monthValue: safeMonth,
        year: year,
        month: month,
        desde: safeMonth + "-01",
        hasta: safeMonth + "-" + String(lastDay).padStart(2, "0")
    }
}

function getDashFullMonthFromRange(desde, hasta) {
    if (!desde || !hasta || !/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) return "";
    var monthValue = desde.substring(0, 7),
        bounds = getDashMonthBounds(monthValue);
    return desde === bounds.desde && hasta === bounds.hasta ? monthValue : ""
}

function getDashFilterState() {
    var hasControls = !!(document.getElementById("dashFilterMesValue") || document.getElementById("dashFilterFechaDesde") || document.getElementById("dashFilterFechaHasta")),
        monthValue = readControlValue("dashFilterMesValue") || getDashDefaultMonth();
    if (!isDashMonthValue(monthValue)) monthValue = getDashDefaultMonth();

    var desde = readControlValue("dashFilterFechaDesde"),
        hasta = readControlValue("dashFilterFechaHasta");

    if (!hasControls) {
        var initialBounds = getDashMonthBounds(monthValue);
        desde = initialBounds.desde;
        hasta = initialBounds.hasta;
    }

    var fullMonth = getDashFullMonthFromRange(desde, hasta);
    if (fullMonth) monthValue = fullMonth;
    else if (desde && /^\d{4}-\d{2}-\d{2}$/.test(desde)) monthValue = desde.substring(0, 7);

    return {
        monthValue: monthValue,
        desde: desde,
        hasta: hasta,
        isAll: !desde && !hasta,
        isFullMonth: !!fullMonth,
        isCustomRange: !!(desde || hasta) && !fullMonth
    }
}

function writeDashFilterState(state) {
    writeControlValue("dashFilterMesValue", state.monthValue || getDashDefaultMonth());
    writeControlValue("dashFilterFechaDesde", state.desde || "");
    writeControlValue("dashFilterFechaHasta", state.hasta || "");
}

function setDashMonthFilter(monthValue) {
    var bounds = getDashMonthBounds(monthValue);
    writeDashFilterState({
        monthValue: bounds.monthValue,
        desde: bounds.desde,
        hasta: bounds.hasta
    });
    syncDateTriggerUI("dash");
    return bounds
}

function setDashLoading(root, isLoading) {
    if (!root) return;
    var existing = root.querySelector(".dash-loading-overlay");
    if (!isLoading) {
        if (existing) existing.remove();
        return;
    }
    if (existing) return;
    var overlay = document.createElement("div");
    overlay.className = "dash-loading-overlay";
    overlay.innerHTML = '<div class="dash-loading-card" role="status" aria-live="polite"><span class="dash-loading-spinner"></span><span>Actualizando</span></div>';
    root.appendChild(overlay);
}

var _dashAlmacen = "";
var _dashAlmacenList = [];
var _dashAlmacenHasBlank = false;
function onDashAlmacen() { var s = document.getElementById("dashFilterAlmacen"); _dashAlmacen = s ? s.value : ""; renderDashboard(); }
// Setea un <select> realzado (enhanceSelect) por código y actualiza su display visible.
function _setEnhSelect(id, value, label) {
    var sel = document.getElementById(id);
    if (!sel) return;
    sel.value = value;
    var ssel = sel.nextElementSibling && sel.nextElementSibling.classList && sel.nextElementSibling.classList.contains("ssel") ? sel.nextElementSibling : (sel.parentNode ? sel.parentNode.querySelector(".ssel") : null);
    if (ssel) { var dt = ssel.querySelector(".ssel-dt"); if (dt) dt.textContent = label; }
}
function filterItemsSinAlmacen() { _setEnhSelect("itemsFilterAlmacen", "__SIN__", "Sin almacén"); if (typeof onItemsFilter === "function") onItemsFilter(); }
function filterRecupSinAlmacen() { _setEnhSelect("recupFilterAlmacen", "__SIN__", "Sin almacén"); if (typeof onRecupFilter === "function") onRecupFilter(); }
// Exporta a Excel los items sin almacén (SheetJS, ya cargado).
function _exportSinAlmacenExcel(rows, filename) {
    if (typeof XLSX === "undefined") { if (window.showToast) showToast("No se pudo cargar el exportador"); else alert("No se pudo cargar el exportador"); return; }
    var data = [["Fecha Carga", "Doc. Ventas", "Material", "Denominación", "Cliente", "Solic.", "Vendedor Externo", "Cantidad", "Total Importe", "Estado"]];
    rows.forEach(function(r) {
        data.push([
            r.fecha_carga ? String(r.fecha_carga).substring(0, 10) : "",
            r.doc_vtas || "", r.material || "", r.denominacion || "", r.nombre || "", r.solic || "", r.vendedor_externo || "",
            Number(r.cantidad_pedido || 0) || 0, Number(r.total_importe || 0) || 0, r.estado || ""
        ]);
    });
    var ws = XLSX.utils.aoa_to_sheet(data);
    ws["!cols"] = [{ wch: 12 }, { wch: 16 }, { wch: 16 }, { wch: 34 }, { wch: 30 }, { wch: 14 }, { wch: 22 }, { wch: 10 }, { wch: 16 }, { wch: 16 }];
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Sin almacen");
    XLSX.writeFile(wb, filename);
    if (window.showToast) showToast("Exportados " + rows.length + " items sin almacén");
}
function exportItemsSinAlmacen() { _exportSinAlmacenExcel((itemsState.all || []).filter(function(b) { return String(b.almacen || "").trim() === "" }), "items_sin_almacen.xlsx"); }
function exportRecupSinAlmacen() { _exportSinAlmacenExcel((recupState.all || []).filter(function(b) { return String(b.almacen || "").trim() === "" }), "pedidos_sin_almacen.xlsx"); }
function selectDashAlm(v) { _dashAlmacen = v || ""; closeDashAlmDropdown(); renderDashboard(); }
function _dashAlmOutside(e) { var dd = document.getElementById("dashAlmDD"); if (dd && !dd.contains(e.target)) closeDashAlmDropdown(); }
function openDashAlmDropdown() {
    var dd = document.getElementById("dashAlmDD"), menu = document.getElementById("dashAlmMenu");
    if (!dd || !menu) return;
    dd.classList.add("open"); menu.style.display = "block";
    if (window.gsap) {
        gsap.killTweensOf(menu);
        gsap.fromTo(menu, { opacity: 0, y: -8, scale: .97 }, { opacity: 1, y: 0, scale: 1, duration: .28, ease: "back.out(1.6)" });
        gsap.fromTo(menu.querySelectorAll(".dash-alm-opt"), { opacity: 0, x: -6 }, { opacity: 1, x: 0, duration: .22, stagger: .03, delay: .04, ease: "power2.out", clearProps: "transform,opacity" });
    }
    setTimeout(function() { document.addEventListener("click", _dashAlmOutside); }, 0);
}
function closeDashAlmDropdown() {
    var dd = document.getElementById("dashAlmDD"), menu = document.getElementById("dashAlmMenu");
    if (!dd || !menu) return;
    document.removeEventListener("click", _dashAlmOutside);
    if (window.gsap) {
        gsap.killTweensOf(menu);
        gsap.to(menu, { opacity: 0, y: -8, scale: .97, duration: .17, ease: "power2.in", onComplete: function() { menu.style.display = "none"; dd.classList.remove("open"); gsap.set(menu, { clearProps: "all" }); } });
    } else { menu.style.display = "none"; dd.classList.remove("open"); }
}
function toggleDashAlmDropdown(e) {
    if (e) e.stopPropagation();
    var dd = document.getElementById("dashAlmDD");
    if (!dd) return;
    if (dd.classList.contains("open")) closeDashAlmDropdown(); else openDashAlmDropdown();
}
async function renderDashboard() {
    const l = document.getElementById("vwDashboard");
    var renderSeq = ++_dashRenderSeq;
    document.querySelectorAll(".vw").forEach(h => h.classList.remove("on")), l.classList.add("on"), document.querySelectorAll(".sidebar-nav .tab").forEach(h => h.classList.remove("on")), document.getElementById("btnDashboard").classList.add("on"), updateTopBrand("Dashboard Gestión de Pedidos Recuperados");
    var dashState = getDashFilterState(),
        dashDesde = dashState.desde,
        dashHasta = dashState.hasta;
    writeDashFilterState(dashState);
    syncDateTriggerUI("dash");
    setDashLoading(l, true);
    try {
        const h = getSupabase();
        function applyDashDateFilter(q) {
            if (dashDesde) q = q.gte("fecha_carga", dashDesde + "T00:00:00");
            if (dashHasta) q = q.lte("fecha_carga", dashHasta + "T23:59:59");
            return q;
        }
        const [stats, venRows, cliRows, chartData] = await Promise.all([
            db_getStats(null, dashDesde, dashHasta, _dashAlmacen),
            applyDashDateFilter(h.from("items_borrados").select("vendedor_externo, total_importe, estado, almacen").not("vendedor_externo", "is", null)),
            applyDashDateFilter(h.from("items_borrados").select("nombre, total_importe, estado, almacen").not("nombre", "is", null)),
            db_getChartData(dashDesde, dashHasta, _dashAlmacen)
        ]);
        if (renderSeq !== _dashRenderSeq) return;
        // Lista de almacenes disponibles (del rango de fechas, sin filtrar por almacen)
        var _almSet = {}, _almHasBlank = false;
        (venRows.data || []).forEach(function(r) { var a = String(r.almacen || "").trim(); if (a) _almSet[a] = 1; else _almHasBlank = true; });
        (cliRows.data || []).forEach(function(r) { var a = String(r.almacen || "").trim(); if (a) _almSet[a] = 1; else _almHasBlank = true; });
        _dashAlmacenList = Object.keys(_almSet).sort();
        _dashAlmacenHasBlank = _almHasBlank;
        if (_dashAlmacen && _dashAlmacen !== "__SIN__" && _dashAlmacenList.indexOf(_dashAlmacen) < 0) _dashAlmacen = "";
        if (_dashAlmacen === "__SIN__" && !_almHasBlank) _dashAlmacen = "";
        function _almMatch(r) { if (!_dashAlmacen) return true; var a = String(r.almacen || "").trim(); return _dashAlmacen === "__SIN__" ? a === "" : a === _dashAlmacen; }
        var venMap = {}, cliMap = {};
        var RES_ESTS = ["pendiente", "recuperado", "contabilizado", "facturado", "no_recuperado", "sin_stock"];
        function mkMapEntry() { var e = { items: 0, monto: 0, est: {} }; RES_ESTS.forEach(function(s) { e.est[s] = { items: 0, monto: 0 }; }); return e; }
        (venRows.data || []).forEach(function(r) {
            if (!_almMatch(r)) return;
            var v = r.vendedor_externo || "Sin Vendedor";
            venMap[v] = venMap[v] || mkMapEntry();
            venMap[v].items++; venMap[v].monto += Number(r.total_importe) || 0;
            var es = r.estado || "pendiente"; if (venMap[v].est[es]) { venMap[v].est[es].items++; venMap[v].est[es].monto += Number(r.total_importe) || 0; }
        });
        (cliRows.data || []).forEach(function(r) {
            if (!_almMatch(r)) return;
            var c = r.nombre || "Sin Cliente";
            cliMap[c] = cliMap[c] || mkMapEntry();
            cliMap[c].items++; cliMap[c].monto += Number(r.total_importe) || 0;
            var es = r.estado || "pendiente"; if (cliMap[c].est[es]) { cliMap[c].est[es].items++; cliMap[c].est[es].monto += Number(r.total_importe) || 0; }
        });
        var venList = Object.entries(venMap).map(function(e) { return { nombre: e[0], items: e[1].items, monto: e[1].monto, est: e[1].est } }).sort(function(a, b) { return ((b.est.facturado||{}).monto||0) - ((a.est.facturado||{}).monto||0); }),
            cliList = Object.entries(cliMap).map(function(e) { return { nombre: e[0], items: e[1].items, monto: e[1].monto, est: e[1].est } }).sort(function(a, b) { return ((b.est.facturado||{}).monto||0) - ((a.est.facturado||{}).monto||0); });
        l.innerHTML = buildDashHtml(stats, venList, cliList, chartData, dashDesde, dashHasta);
        syncDateTriggerUI("dash");
        requestAnimationFrame(function() {
            if (renderSeq !== _dashRenderSeq) return;
            animateDashboardCounters(l);
            var charts = l.querySelector('.dash-charts');
            var resumen = l.querySelector('.resumen-grid');
            if (charts && resumen) resumen.parentNode.insertBefore(charts, resumen.nextSibling);
            initResumenPagers(l);
        })
    } catch (h) {
        if (renderSeq !== _dashRenderSeq) return;
        l.innerHTML = '<div class="error-state"><div class="error-msg">Error al cargar: ' + h.message + '</div></div>'
    } finally {
        if (renderSeq === _dashRenderSeq) setDashLoading(l, false);
        if (renderSeq === _dashRenderSeq) updateTopTime()
    }
}

function onDashMesNav(dir) {
    var current = getDashMonthBounds(readControlValue("dashFilterMesValue")),
        year = current.year,
        month = current.month;
    month += dir;
    if (month < 0) { month = 11; year--; }
    if (month > 11) { month = 0; year++; }
    var val = year + '-' + String(month + 1).padStart(2, '0');
    setDashMonthFilter(val);
    renderDashboard();
}

function showAllDashMonths() {
    writeDashFilterState({
        monthValue: readControlValue("dashFilterMesValue") || getDashDefaultMonth(),
        desde: "",
        hasta: ""
    });
    syncDateTriggerUI("dash");
    renderDashboard();
}

function buildChartSvg(data, type) {
    if (!data || data.length === 0) return '<div style="padding:60px 20px;text-align:center;color:var(--text-muted);font-size:13px">Sin datos para el período</div>';
    var isMonto = type === "monto";
    var w = 600, h = 260, padL = 16, padR = 16, padT = 24, padB = 52;
    var chartW = w - padL - padR, chartH = h - padT - padB;
    var steps = Math.min(data.length, 30);
    var visible = data.slice(-steps);
    var vValues = visible.map(function(d) { return isMonto ? d.monto : d.count });
    var vMax = Math.max.apply(null, vValues) || 1;
    var barW = Math.max(8, Math.min(40, (chartW - (visible.length - 1) * 4) / visible.length));
    var gap = Math.max(3, Math.min(6, (chartW - visible.length * barW) / Math.max(1, visible.length - 1)));
    var totalW = Math.min(chartW, visible.length * (barW + gap) - gap);
    var offX = padL + (chartW - totalW) / 2;
    var bars = "", labels = "", grid = "";
    var ySteps = 4;
    for (var yi = 0; yi <= ySteps; yi++) {
        var yPos = padT + chartH / ySteps * yi;
        grid += '<line x1="' + padL + '" y1="' + yPos + '" x2="' + (w - padR) + '" y2="' + yPos + '" stroke="var(--border-color)" stroke-width="1" stroke-dasharray="3,3"/>'
    }
    var overlays = "";
    for (var i = 0; i < visible.length; i++) {
        var d = visible[i],
            val = isMonto ? d.monto : d.count,
            barH = (val / vMax) * chartH,
            x = offX + i * (barW + gap),
            y = padT + chartH - barH,
            color = isMonto ? "var(--status-ok)" : "var(--brand-primary)";
        bars += '<rect class="chart-bar" x="' + x + '" y="' + y + '" width="' + barW + '" height="' + barH + '" rx="2" fill="' + color + '" opacity="0.85" style="animation-delay:' + (Math.min(i, 16) * 0.025) + 's"/>';
        var parts = d.date.split("-"),
            lbl = parts[2] + "/" + parts[1];
        labels += '<text x="' + (x + barW / 2) + '" y="' + (h - 10) + '" text-anchor="middle" fill="var(--text-muted)" font-size="7" font-weight="600">' + lbl + '</text>'
    }
    for (var i = 0; i < visible.length; i++) {
        var d = visible[i],
            val = isMonto ? d.monto : d.count,
            barH = (val / vMax) * chartH,
            x = offX + i * (barW + gap),
            y = padT + chartH - barH,
            color = isMonto ? "var(--status-ok)" : "var(--brand-primary)";
        var dataTxt = isMonto ? fmtGs(val) : String(val),
            txtLen = dataTxt.length,
            bgW = Math.max(barW + 8, txtLen * 7 + 16),
            bgX = x + barW / 2 - bgW / 2,
            bgY = Math.max(y - 20, padT + 2),
            txtY = bgY + 13;
        overlays += '<g class="cbar"><rect x="' + x + '" y="' + padT + '" width="' + barW + '" height="' + chartH + '" fill="transparent" pointer-events="all"/><rect class="cbar-bg" x="' + bgX + '" y="' + bgY + '" width="' + bgW + '" height="18" rx="5" fill="' + color + '"/><text class="cbar-lbl" x="' + (x + barW / 2) + '" y="' + txtY + '" text-anchor="middle" fill="#fff" font-size="10" font-weight="700">' + dataTxt + '</text></g>'
    }
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;height:auto;display:block"><style>.chart-bar{transform-box:fill-box;transform-origin:bottom;animation:chartBarIn .32s ease both}@keyframes chartBarIn{from{opacity:0;transform:scaleY(.08)}to{opacity:.85;transform:scaleY(1)}}.cbar{cursor:pointer}.cbar-lbl,.cbar-bg{opacity:0;transform:translateY(4px) scale(.85);transition:opacity .16s ease,transform .16s ease;pointer-events:none}.cbar:hover .cbar-lbl,.cbar:hover .cbar-bg{opacity:1;transform:translateY(0) scale(1)}</style><rect x="0" y="0" width="' + w + '" height="' + h + '" fill="transparent"/>' + grid + bars + overlays + labels + '</svg>'
}

function openChartFullscreen(btn) {
    var card = btn.closest(".chart-card");
    if (!card) return;
    var svg = card.querySelector(".chart-body svg");
    if (!svg) return;
    var title = card.querySelector(".chart-title");
    var titleText = title ? title.textContent : "Gr\u00E1fico";
    var svgClone = svg.cloneNode(!0);
    svgClone.removeAttribute("style");
    svgClone.setAttribute("preserveAspectRatio", "xMidYMid meet");
    var wrap = document.createElement("div");
    wrap.className = "modal-overlay chart-fs-overlay";
    wrap.style.display = "flex";
    wrap.onclick = function(e) { if (e.target === wrap) { closeChartFullscreen(wrap) } };
    var keyHandler = function(e) { if (e.key === "Escape") { closeChartFullscreen(wrap); document.removeEventListener("keydown", keyHandler) } };
    wrap.innerHTML = '<div class="chart-fs-modal" onclick="event.stopPropagation()"><div class="chart-fs-head"><h3 class="chart-fs-title">' + esc(titleText) + '</h3><button class="chart-fs-close" onclick="closeChartFullscreen(this.closest(\'.modal-overlay\'))"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button></div><div class="chart-fs-body"></div></div>';
    wrap.querySelector(".chart-fs-body").appendChild(svgClone);
    document.body.appendChild(wrap);
    document.addEventListener("keydown", keyHandler);
    wrap._keyHandler = keyHandler;
    requestAnimationFrame(function() { wrap.classList.add("is-open") })
}

function closeChartFullscreen(wrap) {
    if (!wrap) return;
    if (wrap._keyHandler) { document.removeEventListener("keydown", wrap._keyHandler); wrap._keyHandler = null }
    wrap.classList.remove("is-open");
    setTimeout(function() { if (wrap.parentNode) document.body.removeChild(wrap) }, 300)
}

function animateDashboardCounters(root) {
    if (!root) return;
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var counters = root.querySelectorAll(".kpi-counter[data-count], .kpi-money-counter[data-money]");
    counters.forEach(function(el) {
        var isMoney = el.hasAttribute("data-money"),
            target = Number(isMoney ? el.getAttribute("data-money") : el.getAttribute("data-count"));
        if (isNaN(target)) return;
        if (reduce) {
            el.textContent = isMoney ? fmtGs(target) : fmtInt(target);
            return;
        }
        var start = performance.now(),
            duration = 680,
            from = 0;
        function tick(now) {
            var p = Math.min(1, (now - start) / duration),
                eased = 1 - Math.pow(1 - p, 3),
                value = from + (target - from) * eased;
            el.textContent = isMoney ? fmtGs(value) : fmtInt(value);
            if (p < 1) requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick)
    })
}

function buildDashHtml(l, venList, cliList, chartData) {
    var g = l.total || 0,
        b = l.montoPendiente || 0,
        k = l.pendiente || 0;
    var flow = ["recuperado", "facturado", "no_recuperado"];
    var flowIcons = {
        no_recuperado: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
        recuperado: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
        recuperado_total: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
        contabilizado: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>',
        facturado: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>'
    };
    var flowStep = {
        recuperado: "01",
        facturado: "02",
        no_recuperado: "03",
        contabilizado: "02A"
    };
    function kpiCount(value) {
        return '<span class="kpi-val kpi-counter" data-count="' + (Number(value) || 0) + '">' + fmtInt(value || 0) + '</span>'
    }
    function kpiMoney(value) {
        return '<span class="kpi-chip kpi-money kpi-money-counter" data-money="' + (Number(value) || 0) + '">' + fmtGs(value || 0) + '</span>'
    }
    function buildKpiFlowLine(label, items, monto, cls) {
        return '<div class="kpi-flow-line ' + (cls || "") + '"><span>' + label + '</span><strong>' + fmtInt(items || 0) + ' items - ' + fmtGs(monto || 0) + '</strong></div>'
    }
    function buildKpiFlowMeta(rows) {
        return rows.length ? '<div class="kpi-flow-meta">' + rows.join("") + '</div>' : ""
    }
    function buildKpiAction(label, action, cls) {
        return '<button class="hoy-list-btn kpi-state-btn ' + (cls || "") + '" onclick="' + action + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>' + label + '</button>'
    }
    function buildContabilizadosAction(scope) {
        return buildKpiAction(scope === "hoy" ? "Ver contab. hoy" : "Ver contabilizados", scope === "hoy" ? "showHoyListModal('contabilizado')" : "showEstadoListModal('contabilizado')", "is-contabilizado")
    }
    function buildKpiActions(actions) {
        var html = actions.filter(Boolean).join("");
        return html ? '<div class="kpi-actions">' + html + '</div>' : ""
    }
    function buildTotalKpiExtra(ek) {
        if (ek === "facturado") return buildKpiFlowMeta([
            buildKpiFlowLine("Contabilizado", l.contabilizado, l.montoContabilizado, "is-blue"),
            buildKpiFlowLine("Pendiente a facturar", l.pendienteFacturar, l.montoPendienteFacturar, "is-pending")
        ]);
        return ""
    }
    function buildHoyKpiExtra(ek) {
        if (ek === "facturado") return buildKpiFlowMeta([
            buildKpiFlowLine("Contabilizado hoy", l.hoyContabilizados, l.hoyMontoContabilizado, "is-blue"),
            buildKpiFlowLine("Pendiente a facturar hoy", l.hoyPendienteFacturar, l.hoyMontoPendienteFacturar, "is-pending")
        ]);
        return ""
    }
    function buildTotalKPI(ek, items, monto) {
        var s = ESTADOS[ek],
            label = ek === "recuperado" ? "Pedidos recuperados pendientes" : s.nm,
            verBtn = buildKpiAction(ek === "facturado" ? "Ver facturados" : "Ver lista", "showEstadoListModal('" + ek + "')");
        return '<div class="kpi-card kpi-flow-card kpi-state-' + ek + '"><div class="kpi-card-head"><span class="kpi-state-chip"><b>' + flowStep[ek] + '</b>' + label + '</span><div class="kpi-icon">' + flowIcons[ek] + '</div></div><div class="kpi-body"><div class="kpi-main-row">' + kpiCount(items) + '<span class="kpi-unit">items</span></div><span class="kpi-lbl">Total del estado</span>' + kpiMoney(monto) + buildTotalKpiExtra(ek) + buildKpiActions(ek === "facturado" ? [verBtn, buildContabilizadosAction("total")] : [verBtn]) + '</div></div>'
    }
    function buildHoyKPI(ek, items, monto) {
        var s = ESTADOS[ek],
            label = ek === "recuperado" ? "Recuperado hoy" : s.nm + " hoy",
            verBtn = buildKpiAction(ek === "facturado" ? "Ver facturados" : "Ver lista", "showHoyListModal('" + ek + "')"),
            contBtn = ek === "facturado" ? buildContabilizadosAction("hoy") : "";
        return '<div class="kpi-card kpi-flow-card kpi-state-' + ek + ' is-today"><div class="kpi-card-head"><span class="kpi-state-chip"><b>' + flowStep[ek] + '</b>' + label + '</span><div class="kpi-icon">' + flowIcons[ek] + '</div></div><div class="kpi-body"><div class="kpi-main-row">' + kpiCount(items) + '<span class="kpi-unit">items</span></div><span class="kpi-lbl">Movimiento de hoy</span>' + kpiMoney(monto) + buildHoyKpiExtra(ek) + buildKpiActions([verBtn, contBtn]) + '</div></div>'
    }
    function buildAggregateKPI(label, items, monto, today) {
        var scope = today ? "hoy" : "total",
            verBtn = buildKpiAction("Ver lista", "showRecuperadosFlujoModal('" + scope + "')");
        return '<div class="kpi-card kpi-flow-card kpi-state-recuperado_total' + (today ? ' is-today' : '') + '"><div class="kpi-card-head"><span class="kpi-state-chip">' + label + '</span><div class="kpi-icon">' + flowIcons.recuperado_total + '</div></div><div class="kpi-body"><div class="kpi-main-row">' + kpiCount(items) + '<span class="kpi-unit">items</span></div>' + kpiMoney(monto) + buildKpiActions([verBtn]) + '</div></div>'
    }
    function ekToKey(prefix, ek) {
        var parts = ek.split("_");
        var rest = parts.map(function(p, i) { return p.charAt(0).toUpperCase() + p.slice(1) }).join("");
        return prefix + rest
    }
    var totalKPIs = flow.map(function(ek) {
        var items = ek === "no_recuperado" ? (l.no_recuperado || 0) + (l.itemsBorrado || 0) + (l.sinStock || 0) : l[ek] || 0;
        var monto = ek === "no_recuperado" ? (l.montoNoRecuperado || 0) + (l.montoItemsBorrado || 0) + (l.montoSinStock || 0) : l["monto" + ekToKey("", ek)] || 0;
        return buildTotalKPI(ek, items, monto);
    }).join("") + buildAggregateKPI("Pedidos recuperados total", l.recuperadoFlujo || 0, l.montoRecuperadoFlujo || 0, false);
    var hoyKPIs = flow.map(function(ek) {
        var items = ek === "no_recuperado" ? (l.hoyNoRecuperados || 0) + (l.hoyItemsBorrados || 0) + (l.hoySinStock || 0) : l["hoy" + ekToKey("", ek) + "s"] || 0;
        var monto = ek === "no_recuperado" ? (l.hoyMontoNoRecuperado || 0) + (l.hoyMontoItemsBorrado || 0) + (l.hoyMontoSinStock || 0) : l["hoyMonto" + ekToKey("", ek)] || 0;
        return buildHoyKPI(ek, items, monto);
    }).join("") + buildAggregateKPI("Recuperados hoy", l.hoyRecuperadoFlujo || 0, l.hoyMontoRecuperadoFlujo || 0, true);
    function resumenRow(i, r) {
        var fact = (r.est && r.est.facturado) || { items: 0, monto: 0 };
        var pend = (r.est && r.est.pendiente) || { items: 0, monto: 0 };
        var mx = Math.max(fact.monto, pend.monto, 1);
        function bar(cfg) {
            var pct = Math.max(2, Math.round(cfg.monto / mx * 100));
            return '<div class="rk-bar-row">' +
                '<span class="rk-bar-lbl ' + cfg.cls + '">' + cfg.icon + cfg.label + '</span>' +
                '<div class="rk-bar-track"><div class="rk-bar-fill ' + cfg.cls + '" style="width:' + pct + '%"></div></div>' +
                '<span class="rk-bar-val ' + cfg.cls + '">' + fmtGs(cfg.monto) + '</span>' +
                '<span class="rk-bar-items ' + cfg.cls + '">' + cfg.items + ' items</span>' +
            '</div>';
        }
        return '<div class="resumen-row" data-name="' + (r.nombre || '').toLowerCase() + '">' +
            '<div class="resumen-body">' +
                '<div class="resumen-name-row">' +
                    '<span class="resumen-rank">' + (i + 1) + '</span>' +
                    '<span class="resumen-name">' + esc(r.nombre) + '</span>' +
                '</div>' +
                bar({ cls: 'is-fact', label: 'Facturado', monto: fact.monto, items: fact.items,
                    icon: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"><polyline points="20 6 9 17 4 12"/></svg> ' }) +
                bar({ cls: 'is-pend', label: 'Pendiente', monto: pend.monto, items: pend.items,
                    icon: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> ' }) +
            '</div>' +
        '</div>';
    }
    var dashDesdeValue = arguments.length > 4 ? arguments[4] || "" : readControlValue("dashFilterFechaDesde"),
        dashHastaValue = arguments.length > 5 ? arguments[5] || "" : readControlValue("dashFilterFechaHasta"),
        currentMesVal = readControlValue("dashFilterMesValue") || getDashDefaultMonth();
    if (!isDashMonthValue(currentMesVal)) currentMesVal = getDashDefaultMonth();
    var isAllMonths = !dashDesdeValue && !dashHastaValue,
        fullMonth = getDashFullMonthFromRange(dashDesdeValue, dashHastaValue);
    if (fullMonth) currentMesVal = fullMonth;
    var mesBounds = getDashMonthBounds(currentMesVal),
        mesLabel = isAllMonths ? 'Todos los meses' : fullMonth ? DASH_MONTH_NAMES[mesBounds.month] + ' ' + mesBounds.year : 'Rango personalizado';
    var dashDateFilter = '<div class="dash-date-filter-row">' +
        '<button class="dash-date-btn dash-date-btn-inline" id="dateFilterBtn_dash" type="button" onclick="openDateModal(\'dash\')" aria-label="Filtrar dashboard por fecha"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg><span id="dateFilterText_dash">Filtrar por fecha</span></button>' +
        '<div class="dash-mes-nav">' +
            '<button class="dash-mes-nav-btn dash-mes-prev" onclick="onDashMesNav(-1)" title="Mes anterior" aria-label="Mes anterior">' +
                '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>' +
            '</button>' +
            '<span class="dash-mes-nav-label" id="dashMesLabel">' + mesLabel + '</span>' +
            '<button class="dash-mes-nav-btn dash-mes-next" onclick="onDashMesNav(1)" title="Mes siguiente" aria-label="Mes siguiente">' +
                '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>' +
            '</button>' +
        '</div>' +
        '<button class="dash-all-months-btn' + (isAllMonths ? ' active' : '') + '" type="button" onclick="showAllDashMonths()" title="Mostrar todos los meses" aria-label="Mostrar todos los meses">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><path d="M8 14h8M8 18h5"/></svg>Todo</button>' +
        (function() {
            var curColor = _dashAlmacen === '__SIN__' ? '#cbd5e1' : (_dashAlmacen && typeof getAlmacenColor === 'function' ? getAlmacenColor(_dashAlmacen) : '');
            var curLabel = _dashAlmacen === '__SIN__' ? 'Sin almacén' : (_dashAlmacen ? esc(_dashAlmacen) : 'Todos los almacenes');
            var opts = '<button type="button" class="dash-alm-opt' + (_dashAlmacen === '' ? ' on' : '') + '" data-alm="" onclick="selectDashAlm(this.dataset.alm)"><span class="dash-alm-dot" style="background:#94a3b8"></span>Todos los almacenes</button>' +
                _dashAlmacenList.map(function(a) { var col = typeof getAlmacenColor === 'function' ? getAlmacenColor(a) : '#2563eb'; return '<button type="button" class="dash-alm-opt' + (_dashAlmacen === a ? ' on' : '') + '" data-alm="' + escAttr(a) + '" onclick="selectDashAlm(this.dataset.alm)"><span class="dash-alm-dot" style="background:' + col + '"></span>' + esc(a) + '</button>'; }).join('') +
                (_dashAlmacenHasBlank ? '<button type="button" class="dash-alm-opt' + (_dashAlmacen === '__SIN__' ? ' on' : '') + '" data-alm="__SIN__" onclick="selectDashAlm(this.dataset.alm)"><span class="dash-alm-dot" style="background:#cbd5e1"></span>Sin almacén</button>' : '');
            return '<div class="dash-alm-dd" id="dashAlmDD">' +
                '<button type="button" class="dash-alm-trigger" onclick="toggleDashAlmDropdown(event)">' +
                    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;color:#64748b"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>' +
                    (curColor ? '<span class="dash-alm-dot" style="background:' + curColor + '"></span>' : '') +
                    '<span class="dash-alm-cur">' + curLabel + '</span>' +
                    '<svg class="dash-alm-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>' +
                '</button>' +
                '<div class="dash-alm-menu" id="dashAlmMenu">' + opts + '</div>' +
            '</div>';
        })() +
        '<button id="btnExportarExcel" class="dash-export-btn" type="button" onclick="exportarExcelDashboard()" title="Exportar pedidos a Excel por estado">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>' +
            'Exportar Excel' +
        '</button>' +
        '</div>';
    return '<input type="hidden" id="dashFilterFechaDesde" value="' + escAttr(dashDesdeValue) + '"><input type="hidden" id="dashFilterFechaHasta" value="' + escAttr(dashHastaValue) + '"><input type="hidden" id="dashFilterMesValue" value="' + escAttr(currentMesVal) + '">' + dashDateFilter + '<div class="kpi-general-shell"><div class="kpi-general-head"><span class="section-chip section-chip-blue">Total General</span><span class="kpi-flow-path">Resumen ejecutivo</span></div><div class="dash-kpis dash-kpis-top"><div class="kpi-card kpi-general-card is-money"><div class="kpi-icon kpi-icon-gs">Gs</div><div class="kpi-body"><span class="kpi-val kpi-counter" data-count="' + (Number(b) || 0) + '">' + fmtInt(b) + '</span><span class="kpi-lbl">Monto pendiente</span></div></div><div class="kpi-card kpi-general-card is-pending"><div class="kpi-icon" style="background:' + ESTADOS.pendiente.bg + ';color:' + ESTADOS.pendiente.tc + '"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></div><div class="kpi-body"><span class="kpi-val kpi-counter" data-count="' + (Number(k) || 0) + '">' + k + '</span><span class="kpi-lbl">Pendientes items</span></div></div></div></div><div class="kpi-flow-shell"><div class="kpi-flow-head"><span class="section-chip section-chip-blue">Total de estados</span><span class="kpi-flow-path">Recuperado <b>&rarr;</b> Facturado <b>&rarr;</b> No recuperado &mdash; Total</span></div><div class="dash-kpis dash-kpis-total">' + totalKPIs + '</div></div><div class="kpi-flow-shell is-today-flow"><div class="kpi-flow-head"><span class="section-chip section-chip-green">Hoy</span><span class="kpi-flow-path">Movimientos gestionados en el d&iacute;a</span></div><div class="dash-kpis dash-kpis-hoy">' + hoyKPIs + '</div></div><div class="dash-charts"><div class="chart-card"><div class="chart-head"><div class="chart-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg></div><div>        <h4 class="chart-title">Items borrados por d&iacute;a</h4><p class="chart-sub">Cantidad de items registrados por d&iacute;a</p></div><button class="chart-fullscreen-btn" onclick="openChartFullscreen(this)" title="Ver en pantalla completa"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg></button></div><div class="chart-body">' + buildChartSvg(chartData, "items") + '</div></div><div class="chart-card"><div class="chart-head"><div class="chart-icon chart-icon-gs">Gs</div><div><h4 class="chart-title">Monto borrados por d&iacute;a</h4><p class="chart-sub">Suma de importes registrados por d&iacute;a</p></div><button class="chart-fullscreen-btn" onclick="openChartFullscreen(this)" title="Ver en pantalla completa"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg></button></div><div class="chart-body">' + buildChartSvg(chartData, "monto") + '</div></div></div><div class="resumen-grid"><section class="resumen-card"><div class="resumen-header"><div class="resumen-title"><div class="resumen-icon"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></div>Resumen por Vendedor</div><div class="resumen-search"><select id="resumenSelVen" class="resumen-search-select" onchange="filterResumen(this)"><option value="">Todos los vendedores</option></select></div></div><div class="resumen-list">' + (venList.length ? venList.map(function(r, i) { return resumenRow(i, r) }).join("") : '<div style="padding:40px 20px;text-align:center;color:#6b7c93;font-size:14px">Sin datos</div>') + '</div></section><section class="resumen-card"><div class="resumen-header"><div class="resumen-title"><div class="resumen-icon"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg></div>Resumen por Cliente</div><div class="resumen-search"><select id="resumenSelCli" class="resumen-search-select" onchange="filterResumen(this)"><option value="">Todos los clientes</option></select></div></div><div class="resumen-list">' + (cliList.length ? cliList.map(function(r, i) { return resumenRow(i, r) }).join("") : '<div style="padding:40px 20px;text-align:center;color:#6b7c93;font-size:14px">Sin datos</div>') + '</div></section></div>'
}

function filterResumen(sel) {
    var term = (sel.value || '').toLowerCase().trim();
    var card = sel.closest('.resumen-card');
    if (!card) return;
    if (!card._rp) card._rp = { page: 0, term: '' };
    card._rp.term = term;
    card._rp.page = 0;
    renderResumenPage(card);
}
var RESUMEN_PAGE_SIZE = 5;
function initResumenPagers(container) {
    (container || document).querySelectorAll('.resumen-card').forEach(function(card) {
        var sel = card.querySelector('.resumen-search-select');
        var list = card.querySelector('.resumen-list');
        if (sel && list && sel.options.length <= 1) {
            list.querySelectorAll('.resumen-row').forEach(function(r) {
                var val = r.getAttribute('data-name') || '';
                var nm = r.querySelector('.resumen-name');
                var opt = document.createElement('option');
                opt.value = val;
                opt.textContent = nm ? nm.textContent : val;
                sel.appendChild(opt);
            });
            if (sel.id) enhanceSelect(sel.id);
        }
        if (!card._rp) {
            card._rp = { page: 0, term: '' };
            var pager = document.createElement('div');
            pager.className = 'resumen-pager';
            pager.innerHTML =
                '<button class="rp-btn rp-prev" onclick="resumenPageNav(this,-1)" aria-label="Anterior">' +
                '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>' +
                '</button>' +
                '<span class="rp-info"></span>' +
                '<button class="rp-btn rp-next" onclick="resumenPageNav(this,1)" aria-label="Siguiente">' +
                '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>' +
                '</button>';
            card.appendChild(pager);
        }
        renderResumenPage(card);
    });
}
function renderResumenPage(card) {
    if (!card._rp) return;
    var list = card.querySelector('.resumen-list');
    if (!list) return;
    var term = card._rp.term || '';
    var rows = Array.prototype.slice.call(list.querySelectorAll('.resumen-row'));
    var filtered = term
        ? rows.filter(function(r) { return (r.getAttribute('data-name') || '') === term; })
        : rows;
    var total = filtered.length;
    var pages = Math.max(1, Math.ceil(total / RESUMEN_PAGE_SIZE));
    card._rp.page = Math.min(card._rp.page, pages - 1);
    var start = card._rp.page * RESUMEN_PAGE_SIZE;
    var end = start + RESUMEN_PAGE_SIZE;
    rows.forEach(function(r) { r.style.display = 'none'; });
    filtered.forEach(function(r, idx) {
        r.style.display = (idx >= start && idx < end) ? '' : 'none';
    });
    var pager = card.querySelector('.resumen-pager');
    if (pager) {
        var info = pager.querySelector('.rp-info');
        var prev = pager.querySelector('.rp-prev');
        var next = pager.querySelector('.rp-next');
        if (info) info.textContent = total ? (card._rp.page + 1) + ' / ' + pages : '0 / 0';
        if (prev) prev.disabled = card._rp.page <= 0;
        if (next) next.disabled = card._rp.page >= pages - 1;
        pager.style.display = (!term && total > RESUMEN_PAGE_SIZE) ? '' : 'none';
    }
}
function resumenPageNav(btn, dir) {
    var card = btn.closest('.resumen-card');
    if (!card || !card._rp) return;
    card._rp.page += dir;
    renderResumenPage(card);
}
function switchResumenTab(tab) {
    var grid = document.getElementById('resumenGrid');
    if (grid) grid.classList.toggle('montos-active', tab === 'montos');
    document.querySelectorAll('.resumen-tab-btn').forEach(function(btn) {
        btn.classList.toggle('active', (btn.getAttribute('data-tab') || '') === tab);
    });
}
function buildHoyListHtml(items, estado, scope, totalCount) {
    var st = ESTADOS[estado] || ESTADOS.no_recuperado;
    var label = st.nm;
    var isHoy = scope !== "total",
        totalItems = typeof totalCount === "number" ? totalCount : items.length,
        estadoHeader = estado === "no_recuperado" ? "Motivo" : "Estado",
        fechaHeader = estado === "facturado" ? "Fecha Factura" : "Fecha Gesti&oacute;n",
        showFechaCol = estado !== "contabilizado",
        showGestorCol = estado !== "contabilizado" && estado !== "facturado",
        showFacturaCol = estado === "facturado",
        titleSuffix = isHoy ? " Hoy" : "",
        modalSub = totalItems + ' item' + (totalItems !== 1 ? "s" : "") + (isHoy ? ' gestionado' + (totalItems !== 1 ? "s" : "") + ' hoy' : ' en estado actual'),
        footerExtra = totalItems > items.length ? ' <span class="hoy-modal-limit">Mostrando ' + items.length + '</span>' : "";
    var iconMap = {
        no_recuperado: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
        recuperado: '<polyline points="20 6 9 17 4 12"/>',
        contabilizado: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
        facturado: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M9 15l2 2 4-5"/>'
    };
    var iconSvg = iconMap[estado] || iconMap.no_recuperado,
        modalTitle = estado === "recuperado" ? "Pedidos recuperados pendientes" + titleSuffix : "Items " + label + titleSuffix;
    var rows = items.map(function(w, i) {
        var estilo = "color:var(--text-muted);font-weight:500;";
        var rowEstado = w.estado || estado;
        var motivoKey = rowEstado === "sin_stock" ? "Sin Stock"
            : rowEstado === "items_borrado" ? ("Borrado " + String(w.borrado_num || 1).padStart(3, "0"))
            : (getIncidenciaName(w.incidencia) || w.motivo_rechazo || w.descr_mot_rech || "Sin motivo");
        var motivo = rowEstado === "sin_stock" ? '<span class="status-badge" style="background:rgba(120,113,108,.10);color:#57534E;white-space:nowrap">⊘ Sin Stock</span>'
            : rowEstado === "items_borrado" ? '<span class="status-badge" style="background:rgba(220,38,38,.10);color:#B91C1C;white-space:nowrap">Borrado ' + String(w.borrado_num || 1).padStart(3, "0") + '</span>'
            : rowEstado === "no_recuperado" ? '<span class="status-badge" style="background:var(--status-error-bg);color:var(--status-error);white-space:normal;text-align:left;line-height:1.2">' + esc(getIncidenciaName(w.incidencia) || w.motivo_rechazo || w.descr_mot_rech || "-") + '</span>'
            : '<span style="color:var(--text-light)">—</span>';
        var fechaCell = showFechaCol ? '<td><span class="hoy-status-dot ' + (w.estado || estado) + '"></span>' + fmtDate(estado === "facturado" ? w.fecha_fact : w.fecha_gestion) + '</td>' : "";
        var gestorCell = showGestorCol ? '<td><strong>' + esc(w.recuperado_por || "-") + '</strong></td>' : "";
        var facturaCell = showFacturaCol ? '<td>' + copyChip(w.factura || "-") + '</td>' : "";
        return '<tr data-fecha="' + (estado === "facturado" ? (w.fecha_fact||"") : (w.fecha_gestion||"")) + '" data-monto="' + (Number(w.total_importe)||0) + '" data-search="' + esc((w.nombre||"") + " " + (w.material||"") + " " + (w.doc_vtas||"")) + '" data-motivo="' + esc(motivoKey) + '" style="' + (i < 15 ? 'animation-delay:' + (i * 0.04) + 's' : 'animation:none') + '">' + fechaCell + gestorCell + '<td>' + esc(w.nombre || "") + '</td><td>' + copyChip(w.material || "-") + '</td><td>' + copyChip(w.doc_vtas || "-") + facturaCell + '<td style="text-align:left;max-width:200px">' + (estado === "no_recuperado" ? motivo : buildEstadoBadge(w.estado || estado)) + '</td><td>' + fmtGs(w.total_importe) + '</td></tr>'
    }).join("");
    // Select de motivos para el modal no_recuperado
    var motivoSelect = "";
    if (estado === "no_recuperado" && items.length > 0) {
        var _mSet = {}, _mKeys = [];
        items.forEach(function(w) {
            var re = w.estado || estado;
            var mk = re === "sin_stock" ? "Sin Stock"
                : re === "items_borrado" ? ("Borrado " + String(w.borrado_num || 1).padStart(3, "0"))
                : (getIncidenciaName(w.incidencia) || w.motivo_rechazo || w.descr_mot_rech || "Sin motivo");
            if (!_mSet[mk]) { _mSet[mk] = true; _mKeys.push(mk); }
        });
        if (_mKeys.length > 1) {
            var _opts = _mKeys.map(function(mk) {
                return '<option value="' + esc(mk) + '">' + esc(mk) + '</option>';
            }).join("");
            motivoSelect = '<select class="hoy-filter-input" id="hoyMotivoFilter" onchange="filterHoyMotivoModal(this)" style="width:auto;max-width:185px"><option value="">Todos los motivos</option>' + _opts + '</select>';
        }
    }
    var headerCells = (showFechaCol ? '<th>' + fechaHeader + '</th>' : "") + (showGestorCol ? '<th>Gestor</th>' : "") + '<th>Cliente</th><th>Material</th><th>Doc Venta</th>' + (showFacturaCol ? '<th>Factura</th>' : "") + '<th>' + estadoHeader + '</th><th style="text-align:right">Monto</th>';
    var emptyHtml = '<div class="hoy-modal-empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg><br>Sin items ' + label.toLowerCase() + (isHoy ? ' hoy' : '') + '</div>';
    return '<div class="hoy-modal-overlay" id="hoyModalOverlay" onclick="if(event.target===this)closeHoyListModal()"><div class="hoy-modal-box"><div class="hoy-modal-head"><div class="hoy-modal-head-left"><div class="hoy-modal-head-icon ' + estado + '"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' + iconSvg + '</svg></div><div class="hoy-modal-head-text"><h3>' + modalTitle + '</h3><p>' + modalSub + '</p></div></div><button class="hoy-modal-close" onclick="closeHoyListModal()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button></div><div class="hoy-modal-body">' + (items.length ? '<div class="hoy-sort-bar"><span class="hoy-sort-lbl">Ordenar:</span><button class="hoy-sort-btn" data-sort="fecha" onclick="sortHoyModal(this.dataset.sort)">Fecha <span class="hoy-sort-arrow">&#8645;</span></button><button class="hoy-sort-btn" data-sort="monto" onclick="sortHoyModal(this.dataset.sort)">Monto <span class="hoy-sort-arrow">&#8645;</span></button>' + (motivoSelect ? '<div style="width:1px;height:16px;background:var(--border-color);flex-shrink:0"></div>' + motivoSelect : '') + '<div style="flex:1"></div><input class="hoy-filter-input" type="text" placeholder="Buscar cliente, material, doc…" oninput="filterHoyModal(this)"></div><table class="hoy-modal-table"><thead><tr>' + headerCells + '</tr></thead><tbody>' + rows + '</tbody></table>' : emptyHtml) + '</div><div class="hoy-modal-footer"><span>Total: <strong class="hoy-modal-count">' + totalItems + ' item' + (totalItems !== 1 ? "s" : "") + '</strong>' + footerExtra + '</span><button class="hoy-modal-close-btn" onclick="closeHoyListModal()">Cerrar</button></div></div></div>'
}

function buildRecuperadosFlujoListHtml(items, scope, totalCount) {
    var isHoy = scope === "hoy",
        title = isHoy ? "Recuperados hoy" : "Pedidos recuperados total",
        totalItems = typeof totalCount === "number" ? totalCount : items.length,
        modalSub = totalItems + ' item' + (totalItems !== 1 ? "s" : "") + (isHoy ? ' gestionado' + (totalItems !== 1 ? "s" : "") + ' hoy' : ' dentro del flujo recuperado'),
        footerExtra = totalItems > items.length ? ' <span class="hoy-modal-limit">Mostrando ' + items.length + '</span>' : "";
    function flujoFecha(w) {
        return w.estado === "facturado" ? w.fecha_fact : w.fecha_gestion
    }
    var rows = items.map(function(w, i) {
        var estado = w.estado || "recuperado";
        return '<tr data-fecha="' + (flujoFecha(w)||"") + '" data-monto="' + (Number(w.total_importe)||0) + '" data-estado="' + estado + '" data-search="' + esc((w.nombre||"") + " " + (w.material||"") + " " + (w.doc_vtas||"")) + '" style="' + (i < 15 ? 'animation-delay:' + (i * 0.04) + 's' : 'animation:none') + '"><td><span class="hoy-status-dot ' + estado + '"></span>' + fmtDate(flujoFecha(w)) + '</td><td>' + esc(w.nombre || "") + '</td><td>' + copyChip(w.material || "-") + '</td><td>' + copyChip(w.doc_vtas || "-") + '</td><td style="text-align:left">' + buildEstadoBadge(estado) + '</td><td>' + copyChip(w.factura || "-") + '</td><td>' + fmtGs(w.total_importe) + '</td></tr>'
    }).join("");
    var headerCells = '<th>Fecha</th><th>Cliente</th><th>Material</th><th>Doc Venta</th><th>Estado</th><th>Factura</th><th style="text-align:right">Monto</th>';
    var emptyHtml = '<div class="hoy-modal-empty"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg><br>Sin pedidos recuperados' + (isHoy ? ' hoy' : '') + '</div>';
    return '<div class="hoy-modal-overlay" id="hoyModalOverlay" onclick="if(event.target===this)closeHoyListModal()"><div class="hoy-modal-box is-recuperado-flow"><div class="hoy-modal-head"><div class="hoy-modal-head-left"><div class="hoy-modal-head-icon recuperado_total"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></div><div class="hoy-modal-head-text"><h3>' + title + '</h3><p>' + modalSub + '</p></div></div><button class="hoy-modal-close" onclick="closeHoyListModal()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button></div><div class="hoy-modal-body">' + (items.length ? '<div class="hoy-sort-bar"><div class="hoy-filter-chips"><button class="hoy-filter-chip active" onclick="filterFlujoModal(this,\'\')">Todos</button><button class="hoy-filter-chip" onclick="filterFlujoModal(this,\'recuperado\')">Recuperado</button><button class="hoy-filter-chip" onclick="filterFlujoModal(this,\'contabilizado\')">Contabilizado</button><button class="hoy-filter-chip" onclick="filterFlujoModal(this,\'facturado\')">Facturado</button></div><span class="hoy-sort-lbl" style="margin-left:8px">Ordenar:</span><button class="hoy-sort-btn" data-sort="fecha" onclick="sortHoyModal(this.dataset.sort)">Fecha <span class="hoy-sort-arrow">&#8645;</span></button><button class="hoy-sort-btn" data-sort="monto" onclick="sortHoyModal(this.dataset.sort)">Monto <span class="hoy-sort-arrow">&#8645;</span></button><div style="flex:1"></div><input class="hoy-filter-input" type="text" placeholder="Buscar cliente, material, doc…" oninput="filterFlujoSearch(this)"></div><table class="hoy-modal-table"><thead><tr>' + headerCells + '</tr></thead><tbody>' + rows + '</tbody></table>' : emptyHtml) + '</div><div class="hoy-modal-footer"><span>Total: <strong class="hoy-modal-count">' + totalItems + ' item' + (totalItems !== 1 ? "s" : "") + '</strong>' + footerExtra + '</span><button class="hoy-modal-close-btn" onclick="closeHoyListModal()">Cerrar</button></div></div></div>'
}

function showHoyListModal(estado) {
    var existing = document.getElementById("hoyModalOverlay");
    if (existing) existing.remove();
    var placeholder = document.createElement("div");
    placeholder.innerHTML = buildHoyListHtml([], estado);
    var overlay = placeholder.firstElementChild;
    overlay.style.display = "flex";
    document.body.appendChild(overlay);
    requestAnimationFrame(function() {
        overlay.classList.add("is-open");
    });
    db_getHoyItems(estado).then(function(items) {
        var liveOverlay = document.getElementById("hoyModalOverlay");
        if (!liveOverlay) return;
        var newPlaceholder = document.createElement("div");
        newPlaceholder.innerHTML = buildHoyListHtml(items, estado);
        var newOverlay = newPlaceholder.firstElementChild;
        newOverlay.style.display = "flex";
        requestAnimationFrame(function() {
            newOverlay.classList.add("is-open");
        });
        liveOverlay.replaceWith(newOverlay);
    }).catch(function(e) {
        var liveOverlay = document.getElementById("hoyModalOverlay");
        if (!liveOverlay) return;
        var body = liveOverlay.querySelector(".hoy-modal-body");
        if (body) body.innerHTML = '<div class="hoy-modal-empty" style="color:#ef4444"><svg viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg><br>Error al cargar: ' + esc(e.message) + '</div>'
    })
}

function showRecuperadosFlujoModal(scope) {
    scope = scope === "hoy" ? "hoy" : "total";
    var existing = document.getElementById("hoyModalOverlay");
    if (existing) existing.remove();
    var placeholder = document.createElement("div");
    placeholder.innerHTML = buildRecuperadosFlujoListHtml([], scope, 0);
    var overlay = placeholder.firstElementChild;
    overlay.style.display = "flex";
    document.body.appendChild(overlay);
    requestAnimationFrame(function() {
        overlay.classList.add("is-open");
    });
    db_getRecuperadosFlujoItems(scope, 500).then(function(result) {
        var liveOverlay = document.getElementById("hoyModalOverlay");
        if (!liveOverlay) return;
        var newPlaceholder = document.createElement("div");
        newPlaceholder.innerHTML = buildRecuperadosFlujoListHtml(result.items, scope, result.count);
        var newOverlay = newPlaceholder.firstElementChild;
        newOverlay.style.display = "flex";
        requestAnimationFrame(function() {
            newOverlay.classList.add("is-open");
        });
        liveOverlay.replaceWith(newOverlay);
    }).catch(function(e) {
        var liveOverlay = document.getElementById("hoyModalOverlay");
        if (!liveOverlay) return;
        var body = liveOverlay.querySelector(".hoy-modal-body");
        if (body) body.innerHTML = '<div class="hoy-modal-empty" style="color:#ef4444"><svg viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg><br>Error al cargar: ' + esc(e.message) + '</div>'
    })
}

function showEstadoListModal(estado) {
    var existing = document.getElementById("hoyModalOverlay");
    if (existing) existing.remove();
    var placeholder = document.createElement("div");
    placeholder.innerHTML = buildHoyListHtml([], estado, "total", 0);
    var overlay = placeholder.firstElementChild;
    overlay.style.display = "flex";
    document.body.appendChild(overlay);
    requestAnimationFrame(function() {
        overlay.classList.add("is-open");
    });
    db_getEstadoItems(estado, 500).then(function(result) {
        var liveOverlay = document.getElementById("hoyModalOverlay");
        if (!liveOverlay) return;
        var newPlaceholder = document.createElement("div");
        newPlaceholder.innerHTML = buildHoyListHtml(result.items, estado, "total", result.count);
        var newOverlay = newPlaceholder.firstElementChild;
        newOverlay.style.display = "flex";
        requestAnimationFrame(function() {
            newOverlay.classList.add("is-open");
        });
        liveOverlay.replaceWith(newOverlay);
    }).catch(function(e) {
        var liveOverlay = document.getElementById("hoyModalOverlay");
        if (!liveOverlay) return;
        var body = liveOverlay.querySelector(".hoy-modal-body");
        if (body) body.innerHTML = '<div class="hoy-modal-empty" style="color:#ef4444"><svg viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg><br>Error al cargar: ' + esc(e.message) + '</div>'
    })
}

function closeHoyListModal() {
    var overlay = document.getElementById("hoyModalOverlay");
    if (!overlay) return;
    overlay.classList.remove("is-open");
    setTimeout(function() { overlay.remove(); }, 350)
}

function sortHoyModal(field) {
    var overlay = document.getElementById("hoyModalOverlay");
    if (!overlay) return;
    var tbody = overlay.querySelector(".hoy-modal-table tbody");
    if (!tbody) return;
    var rows = Array.prototype.slice.call(tbody.querySelectorAll("tr"));
    if (!rows.length) return;
    if (!overlay._sort) overlay._sort = { field: null, dir: -1 };
    var st = overlay._sort;
    if (st.field === field) { st.dir *= -1; } else { st.field = field; st.dir = -1; }
    rows.sort(function(a, b) {
        var va = field === "monto" ? Number(a.getAttribute("data-monto") || 0) : (a.getAttribute("data-fecha") || "");
        var vb = field === "monto" ? Number(b.getAttribute("data-monto") || 0) : (b.getAttribute("data-fecha") || "");
        return (va < vb ? -1 : va > vb ? 1 : 0) * st.dir;
    });
    rows.forEach(function(r) { tbody.appendChild(r); });
    overlay.querySelectorAll(".hoy-sort-btn").forEach(function(btn) {
        var arrow = btn.querySelector(".hoy-sort-arrow");
        btn.classList.remove("is-asc", "is-desc");
        if (arrow) arrow.textContent = "⇅";
        if (btn.getAttribute("data-sort") === field) {
            btn.classList.add(st.dir === -1 ? "is-desc" : "is-asc");
            if (arrow) arrow.textContent = st.dir === -1 ? "↓" : "↑";
        }
    });
}

function filterHoyModal(input) {
    var overlay = document.getElementById("hoyModalOverlay");
    if (!overlay) return;
    var term = (input.value || "").toLowerCase().trim();
    var motivoEl = overlay.querySelector("#hoyMotivoFilter");
    var motivo = motivoEl ? motivoEl.value : "";
    var rows = Array.prototype.slice.call(overlay.querySelectorAll(".hoy-modal-table tbody tr"));
    var visible = 0;
    rows.forEach(function(r) {
        var matchSearch = !term || (r.getAttribute("data-search") || "").toLowerCase().indexOf(term) !== -1;
        var matchMotivo = !motivo || (r.getAttribute("data-motivo") || "") === motivo;
        var show = matchSearch && matchMotivo;
        r.style.display = show ? "" : "none";
        if (show) visible++;
    });
    var countEl = overlay.querySelector(".hoy-modal-count");
    if (countEl) countEl.textContent = visible + " item" + (visible !== 1 ? "s" : "");
}

function filterHoyMotivoModal(select) {
    var overlay = document.getElementById("hoyModalOverlay");
    if (!overlay) return;
    var motivo = select.value || "";
    var searchInput = overlay.querySelector(".hoy-filter-input[type='text']");
    var term = searchInput ? (searchInput.value || "").toLowerCase().trim() : "";
    var rows = Array.prototype.slice.call(overlay.querySelectorAll(".hoy-modal-table tbody tr"));
    var visible = 0;
    rows.forEach(function(r) {
        var matchMotivo = !motivo || (r.getAttribute("data-motivo") || "") === motivo;
        var matchSearch = !term || (r.getAttribute("data-search") || "").toLowerCase().indexOf(term) !== -1;
        var show = matchMotivo && matchSearch;
        r.style.display = show ? "" : "none";
        if (show) visible++;
    });
    var countEl = overlay.querySelector(".hoy-modal-count");
    if (countEl) countEl.textContent = visible + " item" + (visible !== 1 ? "s" : "");
}

function filterFlujoModal(btn, estado) {
    var overlay = document.getElementById("hoyModalOverlay");
    if (!overlay) return;
    overlay._flujoEstado = estado;
    overlay.querySelectorAll(".hoy-filter-chip").forEach(function(c) { c.classList.remove("active"); });
    btn.classList.add("active");
    _applyFlujoFilters(overlay);
}

function filterFlujoSearch(input) {
    var overlay = document.getElementById("hoyModalOverlay");
    if (!overlay) return;
    overlay._flujoSearch = (input.value || "").toLowerCase().trim();
    _applyFlujoFilters(overlay);
}

function _applyFlujoFilters(overlay) {
    var estado = overlay._flujoEstado || "";
    var term = overlay._flujoSearch || "";
    var rows = Array.prototype.slice.call(overlay.querySelectorAll(".hoy-modal-table tbody tr"));
    var visible = 0;
    rows.forEach(function(r) {
        var matchEstado = !estado || (r.getAttribute("data-estado") || "") === estado;
        var matchSearch = !term || (r.getAttribute("data-search") || "").toLowerCase().indexOf(term) !== -1;
        var show = matchEstado && matchSearch;
        r.style.display = show ? "" : "none";
        if (show) visible++;
    });
    var countEl = overlay.querySelector(".hoy-modal-count");
    if (countEl) countEl.textContent = visible + " item" + (visible !== 1 ? "s" : "");
}

var DATE_FILTER_CONFIG = {
    items: {
        desdeId: "itemsFilterFechaDesde",
        hastaId: "itemsFilterFechaHasta",
        buttonId: "dateFilterBtn_items",
        textId: "dateFilterText_items",
        emptyText: "Fechas"
    },
    dash: {
        desdeId: "dashFilterFechaDesde",
        hastaId: "dashFilterFechaHasta",
        buttonId: "dateFilterBtn_dash",
        textId: "dateFilterText_dash",
        emptyText: "Filtrar por fecha"
    },
    recup: {
        desdeId: "recupFilterDesde",
        hastaId: "recupFilterHasta",
        buttonId: "dateFilterBtn_recup",
        textId: "dateFilterText_recup",
        emptyText: "Fechas"
    },
    incid: {
        desdeId: "incidFilterDesde",
        hastaId: "incidFilterHasta",
        buttonId: "dateFilterBtn_incid",
        textId: "dateFilterText_incid",
        emptyText: "Fechas"
    }
};
var ITEMS_FILTER_IDS = ["itemsSearch", "itemsFilterVendedor", "itemsFilterStock", "itemsFilterGrupo", "itemsFilterMarca", "itemsFilterAlmacen", "itemsFilterFechaDesde", "itemsFilterFechaHasta"];
var RECUP_FILTER_IDS = ["recupSearch", "recupFilterEstado", "recupFilterVendedor", "recupFilterGrupo", "recupFilterMarca", "recupFilterAlmacen", "recupFilterDesde", "recupFilterHasta"];
var INCID_FILTER_IDS = ["incidSearch", "incidFilterVendedor", "incidFilterGrupo", "incidFilterMarca", "incidFilterDesde", "incidFilterHasta"];

function getDateFilterConfig(tab) {
    return DATE_FILTER_CONFIG[tab] || null
}

function readControlValue(id) {
    var el = document.getElementById(id);
    return el ? el.value || "" : ""
}

function writeControlValue(id, value) {
    var el = document.getElementById(id);
    if (el) el.value = value || ""
}

function captureControlValues(ids) {
    var state = {};
    ids.forEach(function(id) {
        var el = document.getElementById(id);
        if (el) state[id] = el.value || ""
    });
    return state
}

function restoreControlValues(state) {
    Object.keys(state || {}).forEach(function(id) {
        writeControlValue(id, state[id])
    })
}

function captureItemsFilterState() {
    return captureControlValues(ITEMS_FILTER_IDS)
}

function captureRecupFilterState() {
    return captureControlValues(RECUP_FILTER_IDS)
}

function captureIncidFilterState() {
    return captureControlValues(INCID_FILTER_IDS)
}

function restoreItemsFilterState(state) {
    restoreControlValues(state);
    syncDateTriggerUI("items")
}

function restoreRecupFilterState(state) {
    restoreControlValues(state);
    syncDateTriggerUI("recup")
}

function restoreIncidFilterState(state) {
    restoreControlValues(state);
    syncDateTriggerUI("incid")
}

function normalizeSearchValue(value) {
    return String(value == null ? "" : value).toLowerCase()
}

function matchesSearch(value, term) {
    return normalizeSearchValue(value).includes(term)
}

function cacheUiRow(row) {
    var fecha = row.fecha_carga ? parseDateLocal(row.fecha_carga) : null;
    row._fechaCargaTs = fecha ? fecha.getTime() : 0;
    row._sortVendor = (row.vendedor_externo || "Sin Vendedor").toUpperCase();
    row._vendorLabel = row.vendedor_externo || "Sin Vendedor Asignado";
    row._montoNum = Number(row.total_importe) || 0;
    row._cantidadPedidoNum = Number(row.cantidad_pedido) || 0;
    row._stockLdalNum = Number(row.stock_ldal) || 0;
    row._stockLdfaNum = Number(row.stock_ldfa) || 0;
    row._stockLdlqNum = Number(row.stock_ldlq) || 0;
    row._stockLftdNum = Number(row.stock_lftd) || 0;
    row._stockTotalNum = Number(row.stock_total) || 0;
    row._itemsSearch = [
        normalizeSearchValue(row.nombre),
        normalizeSearchValue(row.material),
        normalizeSearchValue(row.doc_vtas),
        normalizeSearchValue(row.denominacion),
        normalizeSearchValue(row.solic)
    ];
    row._recupSearch = [
        normalizeSearchValue(row.nombre),
        normalizeSearchValue(row.material),
        normalizeSearchValue(row.doc_vtas),
        normalizeSearchValue(row.denominacion),
        normalizeSearchValue(row.recuperado_por)
    ];
    row._incidSearch = [
        normalizeSearchValue(row.nombre),
        normalizeSearchValue(row.material),
        normalizeSearchValue(row.doc_vtas),
        normalizeSearchValue(row.denominacion),
        normalizeSearchValue(row.obs_gestion)
    ];
    return row
}

function cacheUiRows(rows) {
    (rows || []).forEach(cacheUiRow);
    return rows || []
}

function cachedSearchIncludes(fields, term) {
    if (!term) return !0;
    for (var i = 0; i < fields.length; i++) {
        if (fields[i].includes(term)) return !0
    }
    return !1
}

function getDateBounds(desde, hasta) {
    var min = desde ? (parseDateLocal(desde) || new Date(0)).getTime() : null,
        max = hasta ? (parseDateLocal(hasta) || new Date(0)).getTime() + 86400000 - 1 : null;
    return { min: min, max: max }
}

function rowInDateBounds(row, bounds) {
    if (bounds.min === null && bounds.max === null) return !0;
    var value = row._fechaCargaTs || 0;
    if (bounds.min !== null && value < bounds.min) return !1;
    if (bounds.max !== null && value > bounds.max) return !1;
    return !0
}

function sortByVendorMonto(a, b) {
    if (a._sortVendor < b._sortVendor) return -1;
    if (a._sortVendor > b._sortVendor) return 1;
    return b._montoNum - a._montoNum
}

function getTableSortValue(row, key) {
    if (!row) return 0;
    if (key === "fecha_carga") return row._fechaCargaTs || 0;
    if (key === "stock_ldal") return row._stockLdalNum || 0;
    if (key === "stock_ldfa") return row._stockLdfaNum || 0;
    if (key === "stock_ldlq") return row._stockLdlqNum || 0;
    if (key === "stock_lftd") return row._stockLftdNum || 0;
    if (key === "stock_total") return row._stockTotalNum || 0;
    if (key === "cantidad_pedido") return row._cantidadPedidoNum || 0;
    if (key === "total_importe") return row._montoNum || 0;
    return normalizeSearchValue(row[key])
}

function sortTableRows(state) {
    if (!state || !state.filtered) return;
    if (!state.sortKey) {
        state.filtered.sort(sortByVendorMonto);
        return
    }
    var key = state.sortKey,
        dir = state.sortDir === "asc" ? 1 : -1;
    state.filtered.sort(function(a, b) {
        if (a._sortVendor < b._sortVendor) return -1;
        if (a._sortVendor > b._sortVendor) return 1;
        var va = getTableSortValue(a, key),
            vb = getTableSortValue(b, key),
            cmp = typeof va === "string" || typeof vb === "string" ? String(va).localeCompare(String(vb)) : va - vb;
        if (cmp === 0) return b._montoNum - a._montoNum;
        return cmp * dir
    })
}

function tableSortButton(table, key, labelHtml, state, cls) {
    var active = state && state.sortKey === key,
        dir = active ? state.sortDir : "",
        icon = active ? (dir === "asc" ? "↑" : "↓") : "↕";
    return '<button class="table-sort-btn ' + (cls || "") + (active ? " is-active is-" + dir : "") + '" type="button" data-sort-table="' + table + '" data-sort-key="' + key + '" onclick="setTableSort(\'' + table + '\',\'' + key + '\')" title="Ordenar ' + escAttr(String(labelHtml).replace(/<[^>]*>/g, "")) + '"><span class="sort-label">' + labelHtml + '</span><span class="sort-indicator">' + icon + '</span></button>'
}

function syncTableSortButtons(table, state) {
    document.querySelectorAll('.table-sort-btn[data-sort-table="' + table + '"]').forEach(function(btn) {
        var active = state && state.sortKey === btn.getAttribute("data-sort-key"),
            dir = active ? state.sortDir : "",
            indicator = btn.querySelector(".sort-indicator");
        btn.classList.toggle("is-active", !!active);
        btn.classList.toggle("is-asc", dir === "asc");
        btn.classList.toggle("is-desc", dir === "desc");
        if (indicator) indicator.textContent = active ? (dir === "asc" ? "↑" : "↓") : "↕"
    })
}

function setTableSort(table, key) {
    var state = table === "items" ? itemsState : table === "recup" ? recupState : incidState;
    if (!state) return;
    if (state.sortKey === key) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
    else {
        state.sortKey = key;
        state.sortDir = "desc"
    }
    state.page = 0;
    sortTableRows(state);
    if (table === "items") renderItemsTable();
    else if (table === "recup") renderRecupTable();
    else renderIncidTable()
}

function clampTablePage(state) {
    var totalPages = Math.max(1, Math.ceil(state.filtered.length / state.pageSize));
    if (state.page >= totalPages) state.page = totalPages - 1;
    if (state.page < 0) state.page = 0;
    return totalPages
}

function getPageSlice(state) {
    clampTablePage(state);
    var start = state.page * state.pageSize;
    return state.filtered.slice(start, start + state.pageSize)
}

function buildVendorTotals(rows) {
    var totals = {};
    rows.forEach(function(row) {
        var vendor = row._vendorLabel || "Sin Vendedor Asignado";
        if (!totals[vendor]) totals[vendor] = { count: 0, monto: 0 };
        totals[vendor].count++;
        totals[vendor].monto += row._montoNum
    });
    return totals
}

function renderTablePagination(state, fnName) {
    var total = state.filtered.length,
        pageSize = state.pageSize,
        totalPages = clampTablePage(state);
    if (totalPages <= 1) return "";
    var current = state.page,
        start = current * pageSize + 1,
        end = Math.min(total, (current + 1) * pageSize),
        from = Math.max(0, current - 2),
        to = Math.min(totalPages - 1, current + 2),
        prevIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
        nextIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>',
        html = '<div class="page-info">Mostrando <strong>' + fmtInt(start) + '-' + fmtInt(end) + '</strong> de <strong>' + fmtInt(total) + '</strong></div><div class="page-actions" role="navigation" aria-label="Paginacion de tabla">';
    function btn(label, page, disabled, active, cls, ariaLabel) {
        html += '<button class="page-btn ' + (cls || "") + (active ? " active" : "") + '" type="button" onclick="' + fnName + '(' + page + ')" aria-label="' + (ariaLabel || label) + '"' + (disabled ? " disabled" : "") + '>' + label + '</button>'
    }
    btn(prevIcon + '<span>Anterior</span>', Math.max(0, current - 1), current === 0, !1, "page-btn-nav page-btn-prev", "Anterior");
    if (from > 0) {
        btn("1", 0, !1, current === 0, "page-btn-number");
        if (from > 1) html += '<span class="page-ellipsis">...</span>'
    }
    for (var i = from; i <= to; i++) btn(String(i + 1), i, !1, i === current, "page-btn-number");
    if (to < totalPages - 1) {
        if (to < totalPages - 2) html += '<span class="page-ellipsis">...</span>';
        btn(String(totalPages), totalPages - 1, !1, current === totalPages - 1, "page-btn-number")
    }
    btn('<span>Siguiente</span>' + nextIcon, Math.min(totalPages - 1, current + 1), current === totalPages - 1, !1, "page-btn-nav page-btn-next", "Siguiente");
    return html + "</div>"
}

function openModalFrame(modal) {
    modal.classList.remove("is-closing");
    modal.style.display = "flex";
    requestAnimationFrame(function() {
        modal.classList.add("is-open")
    })
}

function scrollTableToTop(bodyId) {
    var body = document.getElementById(bodyId),
        wrap = body ? body.closest(".items-table-wrap") : null;
    if (wrap) requestAnimationFrame(function() { wrap.scrollTop = 0 })
}


let itemsState = {
        all: [],
        filtered: [],
        page: 0,
        pageSize: 50,
        sortKey: "",
        sortDir: "desc"
    },
    itemsFilterTimeout = null;
async function renderItemsView() {
    const l = document.getElementById("vwItems"),
        prevFilters = captureItemsFilterState();
    document.querySelectorAll(".vw").forEach(g => g.classList.remove("on")), l.classList.add("on"), document.querySelectorAll(".sidebar-nav .tab").forEach(g => g.classList.remove("on")), document.getElementById("btnItems").classList.add("on"), updateTopBrand("Items Borrados"), updateTopTime();
    l.innerHTML = buildItemsHtml();
    document.getElementById("itemsBody").innerHTML = buildTableLoader('Cargando items...');
    try {
        const g = await db_getItems({
            estado: "pendiente",
            limit: 0
        });
        itemsState.all = g.data || [];
        try {
            var sup = getSupabase();
            // Extraer materiales únicos de los items para no traer las 17k filas
            var matsUniqSet = {}, matsUniq = [];
            itemsState.all.forEach(function(item) {
                var m = String(item.material || "").trim();
                if (m && !matsUniqSet[m]) { matsUniqSet[m] = true; matsUniq.push(m); }
            });
            var stockMap = {};
            for (var _mi = 0; _mi < matsUniq.length; _mi += 500) {
                var _batch = matsUniq.slice(_mi, _mi + 500);
                var { data: stockRows } = await sup.from("stock").select("material, almacen, cantidad").in("material", _batch);
                if (stockRows) {
                    stockRows.forEach(function(s) {
                        if (!stockMap[s.material]) stockMap[s.material] = {};
                        stockMap[s.material][s.almacen] = s.cantidad;
                    });
                }
            }
            itemsState.all.forEach(function(item) {
                var matStock = stockMap[item.material] || {};
                item.stock_ldal  = matStock["LDAL"]  != null ? matStock["LDAL"]  : (item.stock_ldal  || 0);
                item.stock_ldfa  = matStock["LDFA"]  != null ? matStock["LDFA"]  : (item.stock_ldfa  || 0);
                item.stock_ldlq  = matStock["LDLQ"]  != null ? matStock["LDLQ"]  : (item.stock_ldlq  || 0);
                item.stock_lftd  = matStock["LFTD"]  != null ? matStock["LFTD"]  : (item.stock_lftd  || 0);
                // Sumar los cuatro campos ya resueltos (no desde matStock vacío)
                item.stock_total = (Number(item.stock_ldal) || 0) + (Number(item.stock_ldfa) || 0)
                                 + (Number(item.stock_ldlq) || 0) + (Number(item.stock_lftd) || 0);
                item._stockLdalNum  = Number(item.stock_ldal)  || 0;
                item._stockLdfaNum  = Number(item.stock_ldfa)  || 0;
                item._stockLdlqNum  = Number(item.stock_ldlq)  || 0;
                item._stockLftdNum  = Number(item.stock_lftd)  || 0;
                item._stockTotalNum = item.stock_total;
            });
        } catch (stockErr) {
            console.warn("Could not load stock data:", stockErr);
        }
        itemsState.filtered = [...itemsState.all]; itemsState.page = 0;
        var h = document.getElementById("itemsFilterVendedor");
        if (h) {
            var d = [...new Set(itemsState.all.map(function(b) { return b.vendedor_externo }).filter(Boolean))].sort();
            h.innerHTML = '<option value="">Todos los vendedores</option>' + d.map(function(b) {
                return '<option value="' + esc(b) + '">' + esc(b) + "</option>"
            }).join("")
        }
        try {
            var catRows = await db_getCatalogo();
            var grupos = [...new Set(catRows.map(function(c) { return c.grupo }).filter(Boolean))].sort();
            var marcas = [...new Set(catRows.map(function(c) { return c.marca }).filter(Boolean))].sort();
            var catMap = {};
            catRows.forEach(function(c) { catMap[c.material] = { marca: c.marca, grupo: c.grupo } });
            itemsState.all.forEach(function(item) {
                var m = catMap[item.material] || {};
                item._grupo = m.grupo || '';
                item._marca = m.marca || '';
            });
            var gEl = document.getElementById("itemsFilterGrupo");
            if (gEl) { gEl.innerHTML = '<option value="">Todos los grupos</option>' + grupos.map(function(g) { return '<option value="' + esc(g) + '">' + esc(g) + "</option>" }).join("") }
            var mEl = document.getElementById("itemsFilterMarca");
            if (mEl) { mEl.innerHTML = '<option value="">Todas las marcas</option>' + marcas.map(function(m) { return '<option value="' + esc(m) + '">' + esc(m) + "</option>" }).join("") }
        } catch (catErr) { console.warn("Could not load catalogo:", catErr) }
        var alEl = document.getElementById("itemsFilterAlmacen");
        if (alEl) {
            var _rawAlm = itemsState.all.map(function(b) { return String(b.almacen || "").trim() });
            var almacenes = [...new Set(_rawAlm.filter(Boolean))].sort();
            var _hasBlank = _rawAlm.some(function(a) { return a === "" });
            alEl.innerHTML = '<option value="">Todos los almacenes</option>' + almacenes.map(function(a) { return '<option value="' + esc(a) + '">' + esc(a) + "</option>" }).join("") + (_hasBlank ? '<option value="__SIN__">Sin almacén</option>' : "");
        }
        var _noAlm = itemsState.all.filter(function(b) { return String(b.almacen || "").trim() === "" }).length;
        var _ban = document.getElementById("itemsNoAlmBanner");
        if (_ban) {
            if (_noAlm > 0) { _ban.style.display = ""; _ban.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg><span><b>' + fmtInt(_noAlm) + '</b> items sin almacén asignado</span><button type="button" onclick="_openSinAlmModal()">Ver lista</button><button type="button" class="nab-exp" onclick="exportItemsSinAlmacen()"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>Exportar</button><button type="button" class="nab-imp" onclick="_pickAlmacenExcel()"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>Importar</button>'; _animNoAlmBanner(_ban); }
            else _ban.style.display = "none";
        }
        cacheUiRows(itemsState.all);
        restoreItemsFilterState(prevFilters);
        enhanceSelect("itemsFilterGrupo");
        enhanceSelect("itemsFilterMarca");
        enhanceSelect("itemsFilterVendedor");
        enhanceSelect("itemsFilterStock");
        enhanceSelect("itemsFilterAlmacen");
        applyItemsFilters();
        updateStockFilterColor();
        if (!document.getElementById("itemsBody")._delegated) { document.getElementById("itemsBody")._delegated = true;
            document.getElementById("itemsBody").addEventListener("click", function(e) {
                var btn = e.target.closest("[data-action]"); if (!btn) return;
                var id = btn.getAttribute("data-id"), action = btn.getAttribute("data-action");
                if (action === "recuperar") gestionarItem(id, "recuperado");
                else if (action === "no-recuperar") showNoRecuperadoModal(id);
                else if (action === "detalle") openItemDetail(id)
            }) }
    } catch (g) {
        l.innerHTML = `<div class="error-state"><div class="error-msg">Error: ${g.message}</div></div>`
    }
}

function buildItemsHtml() {
    const l = ESTADOS.recuperado.nm,
        h = ESTADOS.no_recuperado.nm;
    return `
    <div class="pro-toolbar">
      <div class="pro-search-box">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input type="text" id="itemsSearch" placeholder="Buscar por cliente, material, documento..." oninput="onItemsSearch()">
      </div>
      <div class="pro-filters-group">
        <div class="items-select-wrap" style="display:none">
          <select id="itemsFilterEstado"><option value="pendiente"></option></select>
        </div>
        <input type="hidden" id="itemsFilterFechaDesde">
        <input type="hidden" id="itemsFilterFechaHasta">
        <button class="date-btn-trigger" id="dateFilterBtn_items" onclick="openDateModal('items')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          <span id="dateFilterText_items">Fechas</span>
        </button>
        <div class="pro-filter-pill vendor-filter">
          <select id="itemsFilterVendedor" onchange="onItemsFilter()">
            <option value="">Todos los vendedores</option>
          </select>
        </div>
        <div class="pro-filter-pill stock-filter">
          <select id="itemsFilterStock" onchange="onItemsFilter()">
            <option value="">Todo Stock</option>
            <option value="ok">Stock OK</option>
            <option value="bajo">Stock Bajo</option>
            <option value="cero">Stock 0</option>
          </select>
        </div>
        <div class="pro-filter-pill">
          <select id="itemsFilterGrupo" onchange="onItemsFilter()">
            <option value="">Todos los grupos</option>
          </select>
        </div>
        <div class="pro-filter-pill">
          <select id="itemsFilterMarca" onchange="onItemsFilter()">
            <option value="">Todas las marcas</option>
          </select>
        </div>
        <div class="pro-filter-pill">
          <select id="itemsFilterAlmacen" onchange="onItemsFilter()">
            <option value="">Todos los almacenes</option>
          </select>
        </div>
      </div>
    </div>

    <div class="no-alm-banner" id="itemsNoAlmBanner" style="display:none"></div>
    <div class="items-count" id="itemsCount"></div>
    <div id="itemsBulkBar">
      <span id="itemsBulkCount">0 seleccionados</span>
      <button onclick="bulkAsignarAlmacen()" class="bulk-btn-alm">🏠 Asignar almacén</button>
      <button onclick="bulkMarcarSinStock()" class="bulk-btn-sinstock">⊘ Marcar Sin Stock</button>
      <button onclick="bulkDeselectAll()" class="bulk-btn-cancel">Cancelar</button>
    </div>
    <div class="items-table-wrap pro-table-wrap">
      <table class="items-table pro-table">
        <thead>
          <tr>
            <th style="width:36px;text-align:center"><input type="checkbox" id="itemsSelectAll" onchange="toggleSelectAllItems(this)" style="cursor:pointer;width:15px;height:15px"></th>
            <th style="width:88px">${tableSortButton("items", "fecha_carga", "Fecha Carga", itemsState)}</th>
            <th style="width:130px;max-width:130px">Cliente</th>
            <th style="width:110px">DOC. VENTA</th>
            <th style="width:165px">Material</th>
            <th class="th-principal" style="width:92px" title="Almacén Principal">${tableSortButton("items", "stock_ldal", '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:-1px"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg> LDAL', itemsState, "th-chip-blue")}</th>
            <th class="th-secundario" style="width:74px">${tableSortButton("items", "stock_ldfa", "LDFA", itemsState, "th-chip-gray")}</th>
            <th class="th-secundario" style="width:74px">${tableSortButton("items", "stock_ldlq", "LDLQ", itemsState, "th-chip-gray")}</th>
            <th class="th-secundario" style="width:74px">${tableSortButton("items", "stock_lftd", "LFTD", itemsState, "th-chip-gray")}</th>
            <th class="th-secundario" style="width:78px" title="Stock total en todos los almacenes">${tableSortButton("items", "stock_total", "Total", itemsState, "th-chip-gray")}</th>
            <th style="width:78px;text-align:right">${tableSortButton("items", "cantidad_pedido", "Cant.", itemsState)}</th>
            <th class="pro-col-monto" style="width:108px">${tableSortButton("items", "total_importe", "Monto Total", itemsState)}</th>
            <th class="pro-col-actions">Acciones</th>
          </tr>
        </thead>
        <tbody id="itemsBody"></tbody>
        <tfoot id="itemsFoot" style="display:none"></tfoot>
      </table>
    </div>
    <div class="items-pagination" id="itemsPagination"></div>
    <div class="modal-overlay" id="itemModal" style="display:none" onclick="if(event.target===this)closeItemModal()">
      <div class="modal-box" onclick="event.stopPropagation()">
        <div class="modal-head">
          <h3 id="itemModalTitle">Gestión del Ítem</h3>
          <button class="modal-close" onclick="closeItemModal()">✕</button>
        </div>
        <div class="modal-body" id="itemModalBody"></div>
      </div>
    </div>`
}

function renderItemsTable() {
    const { filtered: l } = itemsState, k = getPageSlice(itemsState), E = document.getElementById("itemsBody"), I = document.getElementById("itemsCount"), $ = document.getElementById("itemsPagination");
    updateTopBrand("Items Borrados", getRowsDateRangeLabel(l, function(w) {
        return w.fecha_carga
    }));
    if (I.innerHTML = `<strong>${l.length} items</strong>${l.length!==itemsState.all.length?` <span style="opacity:0.6">(filtrados de ${itemsState.all.length})</span>`:""}`, !l.length) {
        var emptyFoot = document.getElementById("itemsFoot");
        if (emptyFoot) emptyFoot.style.display = "none";
        E.innerHTML = '<tr><td colspan="12"><div class="empty-state">No se encontraron items</div></td></tr>', $.innerHTML = "";
        syncTableSortButtons("items", itemsState);
        return
    }

    const vendorTotals = itemsState._vendorTotals || buildVendorTotals(l);
    let lastVendor = null;
    let html = '';

    k.forEach(function(w) {
        const currentVendor = w._vendorLabel || 'Sin Vendedor Asignado';
        
        if (currentVendor !== lastVendor) {
            const g = vendorTotals[currentVendor] || { count: 0, monto: 0 };
            html += '<tr class="group-header-row"><td colspan="13"><div class="group-header-content"><div class="group-vendor-name"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>' + esc(currentVendor) + '</div><div class="group-vendor-stats"><span>' + g.count + ' \u00edtems</span><span class="dot-sep">&bull;</span><span class="tot-monto">Total: <strong>' + fmtGs(g.monto) + '</strong></span></div></div></td></tr>';
            lastVendor = currentVendor;
        }

        var pendBtns = '';
        if (w.estado === 'pendiente') {
            pendBtns = '<button class="pro-btn-action ok" data-action="recuperar" data-id="' + w.id + '" title="Marcar Recuperado"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></button><button class="pro-btn-action err" data-action="no-recuperar" data-id="' + w.id + '" title="Marcar No Recuperado"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>';
        }

        var stockTotal = w.stock_total != null ? w.stock_total : ((w.stock_ldal||0) + (w.stock_ldfa||0) + (w.stock_ldlq||0) + (w.stock_lftd||0));
        var stockClass = stockTotal >= (+(w.cantidad_pedido || 0)) ? 'stock-ok' : 'stock-low';

        html += '<tr class="items-row ' + w.estado + '">' +
            '<td style="text-align:center;width:36px"><input type="checkbox" class="item-row-check" data-id="' + w.id + '" onchange="onItemCheckChange()" style="cursor:pointer;width:15px;height:15px"></td>' +
            '<td class="pro-date" style="white-space: nowrap; font-size: 12px;">' + fmtDate(w.fecha_carga) + '</td>' +
            '<td class="pro-client" title="' + esc(w.nombre||"") + '">' + esc(w.nombre||"") + '</td>' +
            '<td>' + copyChip(w.doc_vtas||"-") + '</td>' +
            '<td>' + copyChip(w.material||"-") + '<br><span class="pro-desc-small">' + esc(w.denominacion||"-") + '</span></td>' +
            '<td class="stock-cell stock-principal ' + stockClass + '">' + fmtInt(w.stock_ldal) + '</td>' +
            '<td class="stock-cell stock-secundario">' + fmtInt(w.stock_ldfa) + '</td>' +
            '<td class="stock-cell stock-secundario">' + fmtInt(w.stock_ldlq) + '</td>' +
            '<td class="stock-cell stock-secundario">' + fmtInt(w.stock_lftd) + '</td>' +
            '<td class="stock-cell stock-secundario stock-total-cell ' + stockClass + '" title="Stock total en todos los almacenes"><strong>' + fmtInt(stockTotal) + '</strong></td>' +
            '<td class="qty-cell">' + fmtInt(w.cantidad_pedido) + '</td>' +
            '<td class="pro-monto-cell">' + fmtGs(w.total_importe) + '</td>' +
            '<td class="pro-actions-cell"><div class="pro-action-group">' + pendBtns + '</div></td></tr>';
    });
    
    E.innerHTML = html;

    var foot = document.getElementById("itemsFoot"), totItems = 0, totMonto = 0;
    l.forEach(function(w) { totItems++; totMonto += w._montoNum || 0 });
    if (foot) { foot.style.display = ""; foot.innerHTML = '<tr class="totals-row"><td colspan="4" class="totals-label">TOTALES</td><td style="font-weight:800;color:var(--brand-dark);font-size:12px">' + fmtInt(totItems) + ' items</td><td></td><td></td><td></td><td></td><td></td><td></td><td class="pro-monto-cell" style="font-weight:800;font-size:13px">' + fmtGs(totMonto) + '</td><td></td></tr>' }

    $.innerHTML = renderTablePagination(itemsState, "itemsPage");
    syncTableSortButtons("items", itemsState);
}


function itemsPage(l) {
    itemsState.page = l, renderItemsTable(), scrollTableToTop("itemsBody")
}

function onItemCheckChange() {
    var checks = document.querySelectorAll(".item-row-check:checked");
    var bar = document.getElementById("itemsBulkBar");
    var countEl = document.getElementById("itemsBulkCount");
    var selectAll = document.getElementById("itemsSelectAll");
    var allChecks = document.querySelectorAll(".item-row-check");
    if (bar) {
        if (checks.length > 0 && bar.style.display !== "flex") {
            bar.style.animation = "none";
            bar.style.display = "flex";
            void bar.offsetWidth; // reflow to restart animation
            bar.style.animation = "";
        } else if (checks.length === 0) {
            bar.style.display = "none";
        }
    }
    if (countEl) countEl.textContent = checks.length + " seleccionado" + (checks.length !== 1 ? "s" : "");
    if (selectAll) selectAll.indeterminate = checks.length > 0 && checks.length < allChecks.length;
    if (selectAll) selectAll.checked = checks.length > 0 && checks.length === allChecks.length;
}

function toggleSelectAllItems(cb) {
    var checks = document.querySelectorAll(".item-row-check");
    checks.forEach(function(c) { c.checked = cb.checked; });
    onItemCheckChange();
}

function bulkDeselectAll() {
    document.querySelectorAll(".item-row-check").forEach(function(c) { c.checked = false; });
    var selectAll = document.getElementById("itemsSelectAll");
    if (selectAll) { selectAll.checked = false; selectAll.indeterminate = false; }
    var bar = document.getElementById("itemsBulkBar");
    if (bar) bar.style.display = "none";
}

// Modal para elegir un almacén (bulk-assign). cb(valor) o cb(null) si cancela.
function _pickAlmacen(count, cb) {
    var alms = [...new Set((itemsState.all || []).map(function(b) { return String(b.almacen || "").trim() }).filter(Boolean))].sort();
    ["LDAL", "LDFA", "LDLQ", "LFTD"].forEach(function(k) { if (alms.indexOf(k) < 0) alms.push(k); });
    var old = document.getElementById("pickAlmModal"); if (old) old.remove();
    var ov = document.createElement("div"); ov.id = "pickAlmModal"; ov.className = "pickalm-ov";
    ov.innerHTML = '<div class="pickalm-box"><div class="pickalm-hd">Asignar almacén a <b>' + count + '</b> item(s)</div>' +
        '<div class="pickalm-opts">' + alms.map(function(a) { var c = typeof getAlmacenColor === "function" ? getAlmacenColor(a) : "#2563eb"; return '<button type="button" class="pickalm-opt" data-alm="' + esc(a) + '"><span class="pickalm-dot" style="background:' + c + '"></span>' + esc(a) + '</button>'; }).join("") + '</div>' +
        '<div class="pickalm-custom"><input type="text" id="pickAlmInput" placeholder="Otro código..." maxlength="20" autocomplete="off"><button type="button" id="pickAlmCustomBtn">Usar</button></div>' +
        '<div class="pickalm-foot"><button type="button" class="pickalm-cancel">Cancelar</button></div></div>';
    document.body.appendChild(ov);
    function close() { if (window.gsap) { gsap.to(ov, { opacity: 0, duration: .15, onComplete: function() { ov.remove() } }); } else ov.remove(); }
    ov.addEventListener("click", function(e) { if (e.target === ov) close(); });
    ov.querySelector(".pickalm-cancel").addEventListener("click", function() { close(); cb(null); });
    ov.querySelectorAll(".pickalm-opt").forEach(function(b) { b.addEventListener("click", function() { var v = b.dataset.alm; close(); cb(v); }); });
    ov.querySelector("#pickAlmCustomBtn").addEventListener("click", function() { var v = (document.getElementById("pickAlmInput").value || "").trim().toUpperCase(); if (!v) return; close(); cb(v); });
    if (window.gsap) { gsap.from(ov, { opacity: 0, duration: .2 }); gsap.from(ov.querySelector(".pickalm-box"), { y: 22, scale: .96, opacity: 0, duration: .38, ease: "back.out(1.5)" }); gsap.from(ov.querySelectorAll(".pickalm-opt"), { opacity: 0, y: 8, duration: .25, stagger: .03, delay: .12, ease: "power2.out", clearProps: "all" }); }
}
async function bulkAsignarAlmacen() {
    var checks = document.querySelectorAll(".item-row-check:checked");
    var ids = Array.prototype.slice.call(checks).map(function(c) { return c.getAttribute("data-id"); });
    if (ids.length === 0) return;
    _pickAlmacen(ids.length, async function(alm) {
        if (!alm) return;
        try {
            for (var i = 0; i < ids.length; i += 100) {
                var batch = ids.slice(i, i + 100);
                var { error } = await getSupabase().from("items_borrados").update({ almacen: alm }).in("id", batch);
                if (error) throw error;
            }
            var idSet = new Set(ids.map(String));
            (itemsState.all || []).forEach(function(r) { if (idSet.has(String(r.id))) r.almacen = alm; });
            bulkDeselectAll();
            showToast(ids.length + " item(s) asignados a " + alm, "success", 4000);
            renderItemsView();
        } catch (e) { showToast("Error: " + e.message, "error"); }
    });
}
// Animación de entrada del banner "sin almacén" (GSAP)
function _animNoAlmBanner(ban) {
    if (!ban || !window.gsap) return;
    gsap.killTweensOf(ban);
    gsap.from(ban, { opacity: 0, y: -10, duration: .42, ease: "power3.out", clearProps: "transform,opacity" });
    var ic = ban.querySelector("svg");
    if (ic) gsap.fromTo(ic, { scale: 0, rotate: -25 }, { scale: 1, rotate: 0, duration: .5, delay: .08, ease: "back.out(2.2)" });
    gsap.from(ban.querySelectorAll("button"), { opacity: 0, x: 10, duration: .34, stagger: .07, delay: .12, ease: "back.out(1.6)", clearProps: "all" });
}
// ===== Importar Excel actualizado (columna Almacén) y actualizar en masa =====
function _pickAlmacenExcel(scope) {
    _sinAlmScope = scope === "recup" ? "recup" : "items";
    var inp = document.createElement("input"); inp.type = "file"; inp.accept = ".xlsx,.xls,.csv";
    inp.onchange = function() { var f = inp.files && inp.files[0]; if (f) _importAlmacenExcel(f); };
    inp.click();
}
async function _importAlmacenExcel(file) {
    if (typeof XLSX === "undefined") { showToast("No se pudo leer el Excel (exportador no disponible)", "error"); return; }
    try {
        var buf = await file.arrayBuffer();
        var wb = XLSX.read(buf, { type: "array" });
        var ws = wb.Sheets[wb.SheetNames[0]];
        var rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
        if (rows.length < 2) { showToast("El Excel está vacío", "error"); return; }
        var hdr = rows[0];
        var norm = function(s) { return String(s).trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); };
        var known = ["fecha carga", "doc. ventas", "documento", "material", "denominacion", "cliente", "solic.", "solic", "vendedor externo", "cantidad", "total importe", "estado"];
        var almIdx = hdr.findIndex(function(h) { return known.indexOf(norm(h)) < 0; });               // la columna que NO es de las conocidas = almacén (tolera typos)
        var docIdx = hdr.findIndex(function(h) { return norm(h).indexOf("doc") >= 0; });
        var matIdx = hdr.findIndex(function(h) { return norm(h) === "material"; });
        var solIdx = hdr.findIndex(function(h) { return norm(h).indexOf("solic") >= 0; });
        if (almIdx < 0) { showToast("No encontré una columna de almacén en el Excel", "error"); return; }
        if (docIdx < 0 || matIdx < 0) { showToast("Faltan columnas Doc. Ventas / Material para cruzar", "error"); return; }
        // Índice de items SIN almacén por doc|material|solic
        var idx = {};
        (_sinAlmSt().all || []).forEach(function(it) {
            if (String(it.almacen || "").trim() !== "") return;
            var k = String(it.doc_vtas || "").trim() + "|" + String(it.material || "").trim() + "|" + String(it.solic || "").trim();
            (idx[k] = idx[k] || []).push(it);
        });
        var assign = {}, sinValor = 0, sinMatch = 0;
        for (var i = 1; i < rows.length; i++) {
            var r = rows[i]; if (!r || !r.length) continue;
            var alm = String(r[almIdx] || "").trim().toUpperCase(); if (!alm) { sinValor++; continue; }
            var k = String(r[docIdx] || "").trim() + "|" + String(r[matIdx] || "").trim() + "|" + String(solIdx >= 0 ? (r[solIdx] || "") : "").trim();
            var hit = idx[k];
            if (hit && hit.length) hit.forEach(function(it) { assign[it.id] = alm; });
            else sinMatch++;
        }
        var ids = Object.keys(assign);
        if (!ids.length) { showToast("No hubo coincidencias con items sin almacén", "error", 5000); return; }
        var ok = await showConfirm("Actualizar almacenes desde Excel", "Se van a actualizar <b>" + ids.length + "</b> items." + (sinMatch ? "<br>" + sinMatch + " filas del Excel no coincidieron con items sin almacén." : "") + (sinValor ? "<br>" + sinValor + " filas sin almacén cargado (se ignoran)." : ""), "Actualizar", "Cancelar");
        if (!ok) return;
        var byAlm = {}; ids.forEach(function(id) { var a = assign[id]; (byAlm[a] = byAlm[a] || []).push(id); });
        for (var a in byAlm) { var list = byAlm[a]; for (var j = 0; j < list.length; j += 100) { var batch = list.slice(j, j + 100); var { error } = await getSupabase().from("items_borrados").update({ almacen: a }).in("id", batch); if (error) throw error; } }
        (_sinAlmSt().all || []).forEach(function(it) { if (assign[it.id] != null) it.almacen = assign[it.id]; });
        showToast(ids.length + " items actualizados desde el Excel" + (sinMatch ? " · " + sinMatch + " sin match" : ""), "success", 5000);
        _sinAlmReRender();
    } catch (e) { showToast("Error al importar: " + e.message, "error"); }
}
// ===== Modal "Asignar almacén" — lista de items sin almacén, selección + asignación =====
var _sinAlmAssign = {};
var _sinAlmScope = "items"; // "items" (pendientes) | "recup" (gestionados)
function _sinAlmSt() { return _sinAlmScope === "recup" ? recupState : itemsState; }
function _sinAlmReRender() { if (_sinAlmScope === "recup") renderRecuperadosView(); else renderItemsView(); }
function _sinAlmRows() { return (_sinAlmSt().all || []).filter(function(b) { return String(b.almacen || "").trim() === "" }); }
function _sinAlmUpdateSel() { var n = document.querySelectorAll(".sam-row-check:checked").length; var el = document.getElementById("samSelCount"); if (el) el.textContent = n; }
function _sinAlmUpdatePend() { var n = Object.keys(_sinAlmAssign).length; var el = document.getElementById("samPend"); if (el) el.textContent = n + " asignados"; var s = document.getElementById("samSave"); if (s) { s.textContent = "Guardar" + (n ? " (" + n + ")" : ""); s.disabled = n === 0; } }
function _sinAlmAssignChecked(alm) {
    var cs = document.querySelectorAll(".sam-row-check:checked");
    if (!cs.length) { if (window.showToast) showToast("Seleccioná al menos un item"); return; }
    cs.forEach(function(c) {
        var id = c.getAttribute("data-id"); _sinAlmAssign[id] = alm;
        var row = c.closest(".sam-row"); if (row) { row.classList.add("is-asg"); var a = row.querySelector(".sam-c-asg"); if (a) a.innerHTML = '<span class="sam-chip">' + esc(alm) + '</span>'; }
    });
    _sinAlmUpdatePend();
}
function _sinAlmClearChecked() {
    document.querySelectorAll(".sam-row-check:checked").forEach(function(c) {
        var id = c.getAttribute("data-id"); delete _sinAlmAssign[id];
        var row = c.closest(".sam-row"); if (row) { row.classList.remove("is-asg"); var a = row.querySelector(".sam-c-asg"); if (a) a.innerHTML = '<span class="sam-none">—</span>'; }
    });
    _sinAlmUpdatePend();
}
function _sinAlmRenderList(term) {
    term = (term || "").toLowerCase().trim();
    var rows = _sinAlmRows();
    if (term) rows = rows.filter(function(r) { return ((r.nombre || "") + " " + (r.material || "") + " " + (r.denominacion || "") + " " + (r.doc_vtas || "")).toLowerCase().indexOf(term) >= 0; });
    var host = document.getElementById("samList"); if (!host) return;
    var MAX = 1200, shown = rows.slice(0, MAX);
    host.innerHTML = shown.map(function(r) {
        var asg = _sinAlmAssign[r.id];
        return '<label class="sam-row' + (asg ? " is-asg" : "") + '"><input type="checkbox" class="sam-row-check" data-id="' + esc(String(r.id)) + '">' +
            '<div class="sam-c sam-c-cli">' + esc(r.nombre || "—") + '</div>' +
            '<div class="sam-c sam-c-mat"><b>' + esc(r.material || "") + '</b> ' + esc(r.denominacion || "") + '</div>' +
            '<div class="sam-c sam-c-doc">' + esc(r.doc_vtas || "") + '</div>' +
            '<div class="sam-c sam-c-asg">' + (asg ? '<span class="sam-chip">' + esc(asg) + '</span>' : '<span class="sam-none">—</span>') + '</div>' +
        '</label>';
    }).join("") + (rows.length > MAX ? '<div class="sam-more">Mostrando ' + MAX + ' de ' + rows.length + '. Usá el buscador para acotar.</div>' : "");
    var sub = document.getElementById("samSub"); if (sub) sub.textContent = rows.length + " items sin almacén";
    var sa = document.getElementById("samSelAll"); if (sa) { sa.checked = false; sa.indeterminate = false; }
    _sinAlmUpdateSel();
}
async function _sinAlmSave() {
    var ids = Object.keys(_sinAlmAssign); if (!ids.length) return;
    var btn = document.getElementById("samSave"); if (btn) { btn.disabled = true; btn.textContent = "Guardando..."; }
    try {
        var byAlm = {}; ids.forEach(function(id) { var a = _sinAlmAssign[id]; (byAlm[a] = byAlm[a] || []).push(id); });
        for (var a in byAlm) { var list = byAlm[a]; for (var i = 0; i < list.length; i += 100) { var batch = list.slice(i, i + 100); var { error } = await getSupabase().from("items_borrados").update({ almacen: a }).in("id", batch); if (error) throw error; } }
        (_sinAlmSt().all || []).forEach(function(r) { if (_sinAlmAssign[r.id] != null) r.almacen = _sinAlmAssign[r.id]; });
        var n = ids.length; var m = document.getElementById("sinAlmModal"); if (m) m.remove();
        if (window.showToast) showToast(n + " item(s) asignados", "success", 4000);
        _sinAlmReRender();
    } catch (e) { if (btn) { btn.disabled = false; btn.textContent = "Guardar"; } if (window.showToast) showToast("Error: " + e.message, "error"); }
}
function _openSinAlmModal(scope) {
    _sinAlmScope = scope === "recup" ? "recup" : "items";
    _sinAlmAssign = {};
    var old = document.getElementById("sinAlmModal"); if (old) old.remove();
    var alms = [...new Set((_sinAlmSt().all || []).map(function(b) { return String(b.almacen || "").trim() }).filter(Boolean))].sort();
    ["LDAL", "LDFA", "LDLQ", "LFTD"].forEach(function(k) { if (alms.indexOf(k) < 0) alms.push(k); });
    var targets = alms.map(function(a) { var c = typeof getAlmacenColor === "function" ? getAlmacenColor(a) : "#2563eb"; return '<button type="button" class="sam-target" data-alm="' + esc(a) + '"><span style="background:' + c + '"></span>' + esc(a) + '</button>'; }).join("");
    var ov = document.createElement("div"); ov.id = "sinAlmModal"; ov.className = "sam-ov";
    ov.innerHTML = '<div class="sam-box">' +
        '<div class="sam-hd"><div><div class="sam-title">Asignar almacén</div><div class="sam-sub" id="samSub"></div></div><button class="sam-close" type="button" aria-label="Cerrar">×</button></div>' +
        '<div class="sam-tools"><div class="sam-search"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg><input id="samSearch" placeholder="Buscar cliente, material, documento..." autocomplete="off"></div><label class="sam-selall"><input type="checkbox" id="samSelAll"> Seleccionar todos</label></div>' +
        '<div class="sam-assignbar"><span class="sam-ab-lbl">Asignar a <b id="samSelCount">0</b> sel.:</span><span class="sam-targets">' + targets + '</span><input id="samCustom" placeholder="Otro" maxlength="20" autocomplete="off"><button id="samCustomBtn" type="button">Usar</button><button class="sam-clear" id="samClearAssign" type="button">Limpiar</button></div>' +
        '<div class="sam-list" id="samList"></div>' +
        '<div class="sam-foot"><span class="sam-pend" id="samPend">0 asignados</span><div class="sam-foot-btns"><button class="sam-cancel" type="button">Cancelar</button><button class="sam-save" id="samSave" type="button" disabled>Guardar</button></div></div>' +
    '</div>';
    document.body.appendChild(ov);
    function close() { if (window.gsap) gsap.to(ov, { opacity: 0, duration: .15, onComplete: function() { ov.remove() } }); else ov.remove(); }
    ov.querySelector(".sam-close").addEventListener("click", close);
    ov.querySelector(".sam-cancel").addEventListener("click", close);
    ov.addEventListener("click", function(e) { if (e.target === ov) close(); });
    document.getElementById("samSearch").addEventListener("input", function() { _sinAlmRenderList(this.value); });
    document.getElementById("samSelAll").addEventListener("change", function() { var v = this.checked; document.querySelectorAll(".sam-row-check").forEach(function(c) { c.checked = v; }); _sinAlmUpdateSel(); });
    document.getElementById("samList").addEventListener("change", function(e) { if (e.target.classList.contains("sam-row-check")) _sinAlmUpdateSel(); });
    ov.querySelectorAll(".sam-target").forEach(function(b) { b.addEventListener("click", function() { _sinAlmAssignChecked(b.dataset.alm); }); });
    document.getElementById("samCustomBtn").addEventListener("click", function() { var v = (document.getElementById("samCustom").value || "").trim().toUpperCase(); if (v) _sinAlmAssignChecked(v); });
    document.getElementById("samClearAssign").addEventListener("click", _sinAlmClearChecked);
    document.getElementById("samSave").addEventListener("click", _sinAlmSave);
    _sinAlmRenderList("");
    _sinAlmUpdatePend();
    if (window.gsap) { gsap.from(ov, { opacity: 0, duration: .2 }); gsap.from(ov.querySelector(".sam-box"), { y: 24, scale: .97, opacity: 0, duration: .4, ease: "back.out(1.4)" }); }
}
async function bulkMarcarSinStock() {
    var checks = document.querySelectorAll(".item-row-check:checked");
    var ids = Array.prototype.slice.call(checks).map(function(c) { return c.getAttribute("data-id"); });
    if (ids.length === 0) return;
    var ok = await showConfirm("Marcar Sin Stock", "¿Marcar " + ids.length + " item(s) como Sin Stock?", "Confirmar", "Cancelar");
    if (!ok) return;
    try {
        var nowSS = new Date().toISOString();
        for (var i = 0; i < ids.length; i += 100) {
            var batch = ids.slice(i, i + 100);
            var { error } = await getSupabase().from("items_borrados")
                .update({ estado: "sin_stock", fecha_gestion: nowSS })
                .in("id", batch);
            if (error) throw error;
        }
        // Quitar de la vista local
        var idSet = new Set(ids);
        itemsState.all = itemsState.all.filter(function(r) { return !idSet.has(r.id); });
        itemsState.filtered = itemsState.filtered.filter(function(r) { return !idSet.has(r.id); });
        bulkDeselectAll();
        renderItemsTable();
        showToast(ids.length + " item(s) marcados como Sin Stock", "success", 4000);
        checkNewNotifications();
    } catch(e) {
        showToast("Error: " + e.message, "error");
    }
}

function updateStockFilterColor() {
    var s = document.getElementById("itemsFilterStock");
    if (!s) return;
    var pill = s.closest(".stock-filter");
    if (!pill) return;
    var dt = pill.querySelector(".ssel-dt");
    if (dt) dt.style.color = s.value === "ok" ? "#10B981" : s.value === "bajo" ? "#EF4444" : ""
}

function onItemsSearch() {
    itemsState.page = 0, clearTimeout(itemsFilterTimeout), itemsFilterTimeout = setTimeout(applyItemsFilters, 220)
}

function onDashFilter() {
    renderDashboard(), checkNewNotifications()
}

function onItemsFilter() {
    itemsState.page = 0, applyItemsFilters(), updateStockFilterColor()
}

function applyItemsFilters() {
    var k, E, I, $, L;
    const l = (((k = document.getElementById("itemsSearch")) == null ? void 0 : k.value) || "").toLowerCase().trim(),
        h = ((E = document.getElementById("itemsFilterEstado")) == null ? void 0 : E.value) || "",
        d = ((I = document.getElementById("itemsFilterVendedor")) == null ? void 0 : I.value) || "",
        g = (($ = document.getElementById("itemsFilterFechaDesde")) == null ? void 0 : $.value) || "",
        b = ((L = document.getElementById("itemsFilterFechaHasta")) == null ? void 0 : L.value) || "";
    
    let stockFilter = ((L = document.getElementById("itemsFilterStock")) == null ? void 0 : L.value) || "";
    var grupoF = ((k = document.getElementById("itemsFilterGrupo")) == null ? void 0 : k.value) || "";
    var marcaF = ((E = document.getElementById("itemsFilterMarca")) == null ? void 0 : E.value) || "";
    var almacenF = ((I = document.getElementById("itemsFilterAlmacen")) == null ? void 0 : I.value) || "";

    var bounds = getDateBounds(g, b);
    let filtered = itemsState.all.filter(w => {
        if (!w._itemsSearch) cacheUiRow(w);
        if (h && w.estado !== h || d && (w.vendedor_externo || "") !== d) return !1;
        if (grupoF && (w._grupo || "") !== grupoF) return !1;
        if (marcaF && (w._marca || "") !== marcaF) return !1;
        if (almacenF) { var _wa = String(w.almacen || "").trim(); if (almacenF === "__SIN__" ? _wa !== "" : _wa !== almacenF) return !1; }
        if (!rowInDateBounds(w, bounds)) return !1;
        if (stockFilter === "ok" && w._stockLdalNum < w._cantidadPedidoNum) return !1;
        if (stockFilter === "bajo" && w._stockLdalNum >= w._cantidadPedidoNum) return !1;
        if (stockFilter === "cero" && w._stockTotalNum > 0) return !1;
        if (!cachedSearchIncludes(w._itemsSearch, l)) return !1;
        return !0
    });

    itemsState.filtered = filtered;
    sortTableRows(itemsState);
    itemsState._vendorTotals = buildVendorTotals(filtered);
    renderItemsTable();
}
async function openItemDetail(l) {
    const h = document.getElementById("itemModal"),
        d = document.getElementById("itemModalBody");
    openModalFrame(h);

    try {
        let U = function(B) { return '<div class="split-detail-sec"><div class="split-detail-sec-title">' + B + "</div><div class=\"split-detail-grid\">" },
            F = function() { return "</div></div>" },
            D = function(B, J) { return '<div class="split-detail-item"><span class="split-detail-lbl">' + B + '</span><span class="split-detail-val">' + J + "</span></div>" },
            x = function(B, J) { return '<div class="split-detail-item"><span class="split-detail-lbl">' + B + '</span><span class="split-detail-val num">' + J + "</span></div>" };
        
        const w = itemsState.all.find(B => B.id === l);
        if (!w) throw new Error("Item no encontrado");
        
        const v = ESTADOS[w.estado] || ESTADOS.pendiente,
            N = w.estado === "pendiente",
            q = window.currentUser && window.currentUser.rol === "admin";
        
        var g = "";
        if (!N || w.incidencia) {
            g += '<div class="split-detail-sec highlight"><div class="split-detail-sec-title">Gestión</div><div class="split-detail-grid">';
            g += D("Estado", `<span class="status-badge" style="background:${v.bg};color:${v.tc}">${v.nm}</span>`);
            if (!N) {
                g += D("Gestionado por", `<strong>${esc(w.recuperado_por || "-")}</strong>`);
                g += D("Fecha Gestión", fmtDate(w.fecha_gestion));
                if (w.estado === "facturado" && w.fecha_fact) g += D("Fecha Factura", fmtDate(w.fecha_fact));
            }
            if (w.incidencia) {
                g += D("Incidencia", `<span class="inc-badge">${esc(getIncidenciaName(w.incidencia) || w.incidencia)}</span>`);
            }
            if (w.motivo_rechazo) g += D("Motivo", esc(w.motivo_rechazo));
            g += "</div></div>";
        }

        var b = '<div class="split-detail-footer">';
        if (N) {
            b += `<div class="split-footer-actions">
              <button class="split-btn split-btn-recup" onclick="gestionarItem('${w.id}', 'recuperado')"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> Recuperado</button>
              <button class="split-btn split-btn-norecup" onclick="showNoRecuperadoModal('${w.id}')"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg> No Recuperado</button>
              <button class="split-btn" style="background:var(--bg-body); color:var(--text-main); border: 1px solid var(--border-color)" onclick="document.getElementById('detailEditFields').style.display='block'"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> Editar</button>
            </div>

            <div id="detailEditFields" class="split-norecup-fields" style="display:none;">
              <div class="split-norecup-inner" style="background: var(--bg-body); border: 1px solid var(--border-color);">
                <div class="split-norecup-field">
                  <label class="detail-label">Nueva Cantidad Pedida</label>
                  <input type="number" id="detailEditCant" class="form-input" style="width:100%; padding: 8px; border-radius:6px; border: 1px solid var(--border-color)" value="${w.cantidad_pedido || 0}">
                </div>
                <button class="split-btn-confirmar" style="background: var(--brand-main); color: white;" onclick="guardarEdicionPedido('${w.id}')">Guardar Cambios</button>
                <button class="split-btn" style="margin-top:8px; background:transparent; color:var(--text-main); width: 100%;" onclick="document.getElementById('detailEditFields').style.display='none'">Cancelar</button>
              </div>
            </div>`;
        } else {
            b += '<div class="split-footer-status solo">';
            if (q) b += `<button class="btn-revertir" onclick="gestionarItem('${w.id}', 'pendiente')">Revertir a Pendiente</button>`;
            b += "</div>";
        }
        b += "</div>";

        const getAlmacenColor = (alm) => {
            const str = alm || "VAR";
            let hash = 0;
            for (let i = 0; i < str.length; i++) { hash = str.charCodeAt(i) + ((hash << 5) - hash); }
            const hue = Math.abs(hash % 360);
            return `hsl(${hue}, 70%, 45%)`;
        };
        const almColor = getAlmacenColor(w.almacen);
        const almacBadge = `<span class="pro-badge-almacen" style="--alm-color: ${almColor}; border-color: ${almColor}44; color: ${almColor}; background: ${almColor}11;">${esc(w.almacen||"-")}</span>`;

        d.innerHTML = `
        <div class="split-detail-header">
            <h2>${esc(w.nombre || "-")}</h2>
            <div class="split-detail-header-meta">
                <span class="split-doc">${esc(w.doc_vtas || "-")}</span>
                <span class="status-badge" style="background:${v.bg};color:${v.tc}">${v.nm}</span>
            </div>
        </div>
        <div class="split-detail-content">
            ${U("Identificación")}
                ${D("Documento de Venta", esc(w.doc_vtas || "-"))}
                ${D("Solicitud", esc(w.solic || "-"))}
                ${D("Cliente", esc(w.nombre || "-"))}
                ${D("Fecha Carga", fmtDate(w.fecha_carga))}
            ${F()}
            ${U("Material y Logística")}
                ${D("Material", "<code>" + esc(w.material || "-") + "</code>")}
                ${D("Denominación", esc(w.denominacion || "-"))}
                ${D("Almacén", almacBadge)}
                ${D("Tipo Venta", esc(w.cond_exp || "-"))}
                ${D("Presentación", esc(w.presentacion || "-"))}
            ${F()}
            ${U("Cantidades y Montos")}
                ${x("Cantidad Pedido", fmtInt(w.cantidad_pedido))}
                ${x("Cant. Facturada", fmtInt(w.cant_fact))}
                ${x("Total Importe", "<strong style='color:#059669; font-size:18px;'>" + fmtGs(w.total_importe) + "</strong>")}
            ${F()}
            ${g}
        </div>
        ${b}
        `;

    } catch (L) {
        d.innerHTML = `<div class="error-msg">Error: ${L.message}</div>`;
    }
}

function closeItemModal() {
    const l = document.getElementById("itemModal");
    l.classList.remove("is-open"), l.classList.add("is-closing"), setTimeout(function() {
        l.classList.remove("is-closing"), l.style.display = "none"
    }, 400)
}
async function gestionarItem(l, h) {
    if (h === "recuperado") {
        var item = itemsState.all.find(function(x) { return x.id === l });
        var ok = await showConfirmRecuperado(item);
        if (!ok) return
    }
    if (h === "pendiente") {
        var g = await showConfirm("\u00BFEst\u00E1s seguro?", "\u00BFRevetir este item a Pendiente?");
        if (!g) return
    }
    try {
        const k = window.currentUser;
        await db_updateItem(l, {
            estado: h,
            recuperado_por: k ? k.nombre : "Sistema",
            incidencia: null,
            motivo_rechazo: null
        });
        var idx = itemsState.all.findIndex(function(I) { return I.id === l; });
        if (idx >= 0) {
            if (h === "pendiente") {
                itemsState.all[idx].estado = h;
            } else {
                itemsState.all.splice(idx, 1);
            }
        }
        closeItemModal();
        applyItemsFilters();
        checkNewNotifications();
        var label = h === "recuperado" ? "Recuperado" : "Pendiente";
        showCenteredCheck(label);
    } catch (k) {
        showToast("Error: " + k.message, "error")
    }
}

async function guardarEdicionPedido(l) {
    const cant = document.getElementById("detailEditCant").value;
    if (!cant) {
        showToast("Ingresa una cantidad válida", "error");
        return;
    }
    try {
        await db_updateItem(l, {
            cantidad_pedido: parseInt(cant, 10)
        });
        const E = itemsState.all.findIndex(I => I.id === l);
        if (E >= 0) {
            itemsState.all[E].cantidad_pedido = parseInt(cant, 10);
            cacheUiRow(itemsState.all[E]);
        }
        showToast("Cantidad actualizada correctamente", "success");
        closeItemModal();
        applyItemsFilters();
    } catch (k) {
        showToast("Error al guardar: " + k.message, "error");
    }
}
function editableIcon() {
    return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>'
}
var recupState = {
        all: [],
        filtered: [],
        page: 0,
        pageSize: 50,
        sortKey: "",
        sortDir: "desc"
    },
    recupFilterTimeout = null;
async function renderRecuperadosView() {
    var l = document.getElementById("vwRecuperados"),
        prevFilters = captureRecupFilterState();
    document.querySelectorAll(".vw").forEach(function(d) {
        d.classList.remove("on")
    }), l.classList.add("on"), document.querySelectorAll(".sidebar-nav .tab").forEach(function(d) {
        d.classList.remove("on")
    }), document.getElementById("btnRecuperados").classList.add("on"), updateTopBrand("Pedidos Gestionados"), updateTopTime();
    l.innerHTML = buildRecupHtml();
    document.getElementById("recupBody").innerHTML = buildTableLoader('Cargando pedidos...');
    try {
        var estadoResults = await Promise.all([
            db_getItems({ estado: "recuperado", limit: 0 }),
            db_getItems({ estado: "no_recuperado", limit: 0 }),
            db_getItems({ estado: "contabilizado", limit: 0 }),
            db_getItems({ estado: "facturado", limit: 0 }),
            db_getItems({ estado: "items_borrado", limit: 0 }),
            db_getItems({ estado: "sin_stock", limit: 0 })
        ]);
        var allRecup = [];
        estadoResults.forEach(function(res) {
            allRecup = allRecup.concat(res.data || [])
        });
        recupState.all = allRecup; recupState.filtered = [].concat(recupState.all); recupState.page = 0;
        var v = document.getElementById("recupFilterVendedor");
        if (v) {
            var vd = [...new Set(recupState.all.map(function(b) { return b.vendedor_externo }).filter(Boolean))].sort();
            v.innerHTML = '<option value="">Todos los vendedores</option>' + vd.map(function(b) {
                return '<option value="' + esc(b) + '">' + esc(b) + "</option>"
            }).join("")
        }
        try {
            var catRows = await db_getCatalogo();
            var catMap = {};
            catRows.forEach(function(c) { catMap[c.material] = { marca: c.marca, grupo: c.grupo } });
            recupState.all.forEach(function(item) {
                var m = catMap[item.material] || {};
                item._grupo = m.grupo || '';
                item._marca = m.marca || '';
            });
            var grupos = [...new Set(catRows.map(function(c) { return c.grupo }).filter(Boolean))].sort();
            var marcas = [...new Set(catRows.map(function(c) { return c.marca }).filter(Boolean))].sort();
            var gEl = document.getElementById("recupFilterGrupo");
            if (gEl) { gEl.innerHTML = '<option value="">Todos los grupos</option>' + grupos.map(function(g) { return '<option value="' + esc(g) + '">' + esc(g) + "</option>" }).join("") }
            var mEl = document.getElementById("recupFilterMarca");
            if (mEl) { mEl.innerHTML = '<option value="">Todas las marcas</option>' + marcas.map(function(m) { return '<option value="' + esc(m) + '">' + esc(m) + "</option>" }).join("") }
        } catch (catErr) { console.warn("Could not load catalogo:", catErr) }
        var alEl = document.getElementById("recupFilterAlmacen");
        if (alEl) {
            var _rawAlm = recupState.all.map(function(b) { return String(b.almacen || "").trim() });
            var almacenes = [...new Set(_rawAlm.filter(Boolean))].sort();
            var _hasBlank = _rawAlm.some(function(a) { return a === "" });
            alEl.innerHTML = '<option value="">Todos los almacenes</option>' + almacenes.map(function(a) { return '<option value="' + esc(a) + '">' + esc(a) + "</option>" }).join("") + (_hasBlank ? '<option value="__SIN__">Sin almacén</option>' : "");
        }
        var _noAlmR = recupState.all.filter(function(b) { return String(b.almacen || "").trim() === "" }).length;
        var _banR = document.getElementById("recupNoAlmBanner");
        if (_banR) {
            if (_noAlmR > 0) { _banR.style.display = ""; _banR.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg><span><b>' + fmtInt(_noAlmR) + '</b> pedidos sin almacén asignado</span><button type="button" onclick="_openSinAlmModal(\'recup\')">Ver lista</button><button type="button" class="nab-exp" onclick="exportRecupSinAlmacen()"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>Exportar</button><button type="button" class="nab-imp" onclick="_pickAlmacenExcel(\'recup\')"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>Importar</button>'; _animNoAlmBanner(_banR); }
            else _banR.style.display = "none";
        }
        cacheUiRows(recupState.all);
        restoreRecupFilterState(prevFilters);
        enhanceSelect("recupFilterEstado");
        enhanceSelect("recupFilterGrupo");
        enhanceSelect("recupFilterMarca");
        enhanceSelect("recupFilterVendedor");
        enhanceSelect("recupFilterAlmacen");
        applyRecupFilters()
    } catch (d) {
        l.innerHTML = '<div class="error-state"><div class="error-msg">Error: ' + esc(d.message) + "</div></div>"
    }
}

function buildRecupHtml() {
    return `
    <div class="pro-toolbar">
      <div class="pro-search-box">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input type="text" id="recupSearch" placeholder="Buscar por cliente, material, documento..." oninput="onRecupSearch()">
      </div>
      <div class="pro-filters-group">
        <input type="hidden" id="recupFilterDesde">
        <input type="hidden" id="recupFilterHasta">
        <button class="date-btn-trigger" id="dateFilterBtn_recup" onclick="openDateModal('recup')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          <span id="dateFilterText_recup">Fechas</span>
        </button>
        <div class="pro-filter-pill state-filter">
          <select id="recupFilterEstado" onchange="onRecupFilter()">
            <option value="">Todos los estados</option>
            <option value="recuperado">Recuperado</option>
            <option value="no_recuperado">No recuperado</option>
            <option value="contabilizado">Contabilizado</option>
            <option value="facturado">Facturado</option>
            <option value="items_borrado">Reborrado</option>
            <option value="sin_stock">Sin Stock</option>
          </select>
        </div>
        <div class="pro-filter-pill vendor-filter">
          <select id="recupFilterVendedor" onchange="onRecupFilter()">
            <option value="">Todos los vendedores</option>
          </select>
        </div>
        <div class="pro-filter-pill">
          <select id="recupFilterGrupo" onchange="onRecupFilter()">
            <option value="">Todos los grupos</option>
          </select>
        </div>
        <div class="pro-filter-pill">
          <select id="recupFilterMarca" onchange="onRecupFilter()">
            <option value="">Todas las marcas</option>
          </select>
        </div>
        <div class="pro-filter-pill">
          <select id="recupFilterAlmacen" onchange="onRecupFilter()">
            <option value="">Todos los almacenes</option>
          </select>
        </div>
      </div>
    </div>
    <div class="no-alm-banner" id="recupNoAlmBanner" style="display:none"></div>
    <div class="items-count" id="recupCount"></div>
    <div class="items-table-wrap pro-table-wrap">
      <table class="items-table pro-table">
        <thead>
          <tr>
            <th>${tableSortButton("recup", "fecha_carga", "Fecha Carga", recupState)}</th>
            <th>Gestor</th>
            <th>Cliente</th>
            <th>DOC. VENTA</th>
            <th>Material</th>
            <th>Almacén</th>
            <th style="text-align:right">${tableSortButton("recup", "cantidad_pedido", "Cant. Pedida", recupState)}</th>
            <th class="pro-col-monto">${tableSortButton("recup", "total_importe", "Monto Total", recupState)}</th>
            <th class="pro-col-actions">ESTADO</th>
          </tr>
        </thead>
        <tbody id="recupBody"></tbody>
      </table>
    </div>
    <div class="items-pagination" id="recupPagination"></div>`;
}

function renderRecupTable() {
    const l = recupState.filtered, pageRows = getPageSlice(recupState), E = document.getElementById("recupBody"), I = document.getElementById("recupCount"), $ = document.getElementById("recupPagination");
    updateTopBrand("Pedidos Gestionados", getRowsDateRangeLabel(l, function(w) {
        return w.fecha_carga
    }));
    if (I.innerHTML = `<strong>${l.length} pedidos gestionados</strong>${l.length!==recupState.all.length?` <span style="opacity:0.6">(filtrados de ${recupState.all.length})</span>`:""}`, !l.length) {
        E.innerHTML = '<tr><td colspan="9"><div class="empty-state">No se encontraron pedidos gestionados</div></td></tr>', $.innerHTML = "";
        syncTableSortButtons("recup", recupState);
        return
    }
    const vendorTotals = recupState._vendorTotals || buildVendorTotals(l);

    let lastVendor = null;
    let html = '';

    pageRows.forEach(w => {
        const currentVendor = w._vendorLabel || 'Sin Vendedor Asignado';
        
        if (currentVendor !== lastVendor) {
            html += `<tr class="group-header-row">
                <td colspan="9">
                    <div class="group-header-content">
                        <div class="group-vendor-name">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                            ${esc(currentVendor)}
                        </div>
                        <div class="group-vendor-stats">
                            <span>${vendorTotals[currentVendor].count} ítems</span>
                            <span class="dot-sep">&bull;</span>
                            <span class="tot-monto">Total: <strong>${fmtGs(vendorTotals[currentVendor].monto)}</strong></span>
                        </div>
                    </div>
                </td>
            </tr>`;
            lastVendor = currentVendor;
        }

        var estado = w.estado || "recuperado";
        var estadoExtra = estado === "no_recuperado" ? `<div class="pro-desc-small" style="margin-top:4px;white-space:normal;color:var(--status-error)">${esc(getIncidenciaName(w.incidencia) || w.motivo_rechazo || w.descr_mot_rech || "Sin motivo")}</div>` : "";
        var estadoBadge = estado === "items_borrado"
            ? `<span class="status-badge" style="background:rgba(220,38,38,.10);color:#B91C1C;font-weight:700;font-size:11px;padding:4px 10px;border-radius:6px;display:inline-flex;align-items:center">Borrado ${String(w.borrado_num || 1).padStart(3, "0")}</span>`
            : buildEstadoBadge(estado);
        html += `<tr class="items-row ${escAttr(estado)}">
      <td class="pro-date" style="white-space: nowrap; font-size: 12px;">${fmtDate(w.fecha_carga)}</td>
      <td style="font-size:12px;color:var(--text-muted)"><strong>${esc(w.recuperado_por || "-")}</strong></td>
      <td class="pro-client" title="${esc(w.nombre||"")}">${esc(w.nombre||"")}</td>
      <td>${copyChip(w.doc_vtas||"-")}</td>
      <td>
        ${copyChip(w.material||"-")}<br>
        <span class="pro-desc-small">${esc(w.denominacion||"-")}</span>
      </td>
      <td><span style="${getAlmacenStyle(w.almacen)}">${esc(w.almacen||"-")}</span></td>
      <td class="qty-cell">${fmtInt(w.cantidad_pedido)}</td>
      <td class="pro-monto-cell">${fmtGs(w.total_importe)}</td>
      <td class="pro-actions-cell">${estadoBadge}${estadoExtra}</td>
    </tr>`
    });
    
    E.innerHTML = html;
    $.innerHTML = renderTablePagination(recupState, "recupPage");
    syncTableSortButtons("recup", recupState);
}

function recupPage(l) {
    recupState.page = l, renderRecupTable(), scrollTableToTop("recupBody")
}

function onRecupSearch() {
    recupState.page = 0, clearTimeout(recupFilterTimeout), recupFilterTimeout = setTimeout(applyRecupFilters, 220)
}

function onRecupFilter() {
    recupState.page = 0, applyRecupFilters()
}

function applyRecupFilters() {
    var g, b, k, E;
    var l = (((g = document.getElementById("recupSearch")) == null ? void 0 : g.value) || "").toLowerCase().trim(),
        h = ((b = document.getElementById("recupFilterDesde")) == null ? void 0 : b.value) || "",
        d = ((k = document.getElementById("recupFilterHasta")) == null ? void 0 : k.value) || "",
        m = ((E = document.getElementById("recupFilterVendedor")) == null ? void 0 : E.value) || "";
    var estadoF = ((E = document.getElementById("recupFilterEstado")) == null ? void 0 : E.value) || "";
    var grupoF = ((g = document.getElementById("recupFilterGrupo")) == null ? void 0 : g.value) || "";
    var marcaF = ((b = document.getElementById("recupFilterMarca")) == null ? void 0 : b.value) || "";
    var almacenF = ((k = document.getElementById("recupFilterAlmacen")) == null ? void 0 : k.value) || "";
    var bounds = getDateBounds(h, d);
    recupState.filtered = recupState.all.filter(function(I) {
        if (!I._recupSearch) cacheUiRow(I);
        if (estadoF && (I.estado || "") !== estadoF) return !1;
        if (m && (I.vendedor_externo || "") !== m) return !1;
        if (grupoF && (I._grupo || "") !== grupoF) return !1;
        if (marcaF && (I._marca || "") !== marcaF) return !1;
        if (almacenF) { var _ia = String(I.almacen || "").trim(); if (almacenF === "__SIN__" ? _ia !== "" : _ia !== almacenF) return !1; }
        if (!rowInDateBounds(I, bounds)) return !1;
        if (!cachedSearchIncludes(I._recupSearch, l)) return !1;
        return !0
    }), sortTableRows(recupState), recupState._vendorTotals = buildVendorTotals(recupState.filtered), renderRecupTable()
}
async function renderUsersView() {
    const u = window.currentUser;
    if (!u || (u.rol !== "admin" && u.rol !== "supervisor")) { renderDashboard(); return }
    const l = document.getElementById("vwUsers");
    document.querySelectorAll(".vw").forEach(h => h.classList.remove("on")), l.classList.add("on"), document.querySelectorAll(".sidebar-nav .tab").forEach(h => h.classList.remove("on")), document.getElementById("btnAdminUsers").classList.add("on"), updateTopBrand("Usuarios");
    var launcherUrl = (window.Alas && window.Alas.launcherUrl && window.Alas.launcherUrl()) || (window.ALAS_SSO_CONFIG || {}).launcherUrl || "https://launcher-oficial-alas.vercel.app";
    window._allUsers = [];
    l.innerHTML = '<div class="empty-state" style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:48px 20px;text-align:center">' +
        '<h3 style="margin:0">Usuarios gestionados en ALAS</h3>' +
        '<p style="margin:0;max-width:460px;opacity:.8">' + USERS_MANAGED_MSG + ' Desde ahí se dan de alta las personas y se asigna el rol (admin, supervisor, operador, invitado).</p>' +
        '<a class="btn-primary" style="margin-top:8px" href="' + launcherUrl + '" target="_top">Ir al launcher</a>' +
        '</div>'
}

let usersSearchTimeout = null;
function onUsersSearch() {
    clearTimeout(usersSearchTimeout);
    usersSearchTimeout = setTimeout(applyUsersFilter, 250);
}
function applyUsersFilter() {
    const q = (document.getElementById('usersSearchInput').value || '').toLowerCase().trim();
    const cards = document.querySelectorAll('.user-card-item');
    const totalCards = cards.length;
    let visible = 0;
    cards.forEach(card => {
        const name = (card.dataset.name || '').toLowerCase();
        const rol = (card.dataset.rol || '').toLowerCase();
        const match = !q || name.includes(q) || rol.includes(q);
        card.style.display = match ? '' : 'none';
        if (match) visible++;
    });
    const empty = document.getElementById('usersEmptyState');
    if (empty) {
        const title = empty.querySelector('h3');
        const text = empty.querySelector('p');
        if (totalCards === 0) {
            if (title) title.textContent = "No hay usuarios";
            if (text) text.textContent = "Creá el primer usuario para empezar a trabajar.";
            empty.style.display = 'flex';
        } else if (q && visible === 0) {
            if (title) title.textContent = "Sin resultados";
            if (text) text.textContent = "No hay usuarios que coincidan con la búsqueda.";
            empty.style.display = 'flex';
        } else {
            empty.style.display = 'none';
        }
    }
}

function buildUsersHtml(l) {
    const current = window.currentUser || {};
    const canCreateUsers = current.rol === 'admin';
    const isSupervisorUser = current.rol === 'supervisor';
    const groups = {};
    const order = ['admin', 'supervisor', 'operario'];
    const groupLabels = { admin: 'Administradores', supervisor: 'Jefes / Supervisores', operario: 'Operarios' };
    const groupIcons = {
        admin: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
        supervisor: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-8 0v2"/><circle cx="12" cy="7" r="4"/><path d="M20 8v5"/><path d="M22 10h-4"/></svg>',
        operario: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>'
    };
    (l || []).forEach(u => {
        const r = u.rol || 'operario';
        if (!groups[r]) groups[r] = [];
        groups[r].push(u);
    });
    order.forEach(r => {
        if (groups[r]) groups[r].sort((a, b) => (a.nombre || '').localeCompare(b.nombre || ''));
    });
    const renderOrder = order.concat(Object.keys(groups).filter(r => !order.includes(r)).sort());
    return `
    <div class="users-view-container">
      <div class="users-header">
        <div class="users-header-left">
          <h2 class="users-title">Usuarios del Sistema</h2>
          <p class="users-subtitle">${l.length} usuario${l.length !== 1 ? 's' : ''} registrado${l.length !== 1 ? 's' : ''}</p>
        </div>
        ${canCreateUsers ? `<button class="users-btn-new" onclick="nuevoUsuario()">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Nuevo Usuario
        </button>` : ''}
      </div>

      <div class="users-search-bar">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input type="text" id="usersSearchInput" placeholder="Buscar por nombre o rol..." oninput="onUsersSearch()">
      </div>

      <div class="users-grid">
        ${renderOrder.filter(r => groups[r]).map(r => `
        <div class="users-group">
          <div class="users-group-header">
            ${groupIcons[r] || ''}
            <span>${groupLabels[r] || r}</span>
            <span class="users-group-count">${groups[r].length}</span>
          </div>
          ${groups[r].map(d => {
            const roleName = (ROLES[d.rol] && ROLES[d.rol].nm) || d.rol || 'Sin rol';
            const initial = (d.nombre || '?')[0].toUpperCase();
            let charSum = 0;
            for (let i = 0; i < (d.nombre || '').length; i++) charSum += d.nombre.charCodeAt(i);
            const avatarColor = USER_COLORS[charSum % USER_COLORS.length];
            const roleClass = d.rol === 'admin' ? 'badge-admin' : (d.rol === 'supervisor' ? 'badge-supervisor' : 'badge-operario');
            const roleIcon = d.rol === 'admin' 
                ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>'
                : d.rol === 'supervisor'
                ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-8 0v2"/><circle cx="12" cy="7" r="4"/><path d="M20 8v5"/><path d="M22 10h-4"/></svg>'
                : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
            const isOtherAdmin = d.rol === 'admin' && window.currentUser && window.currentUser.id !== d.id;
            const canEditUser = canCreateUsers ? !isOtherAdmin : (isSupervisorUser && current.id === d.id);
            return `
        <div class="user-card-item" data-name="${esc(d.nombre || '')}" data-rol="${roleName}">
          <div class="user-card-avatar" style="background:${avatarColor}">
            <span>${initial}</span>
            <span class="user-card-online ${d.activo ? 'is-active' : ''}"></span>
          </div>
          <div class="user-card-body">
            <div class="user-card-name">${esc(d.nombre || 'Sin nombre')}</div>
            <div class="user-card-role">
              <span class="user-role-badge ${roleClass}">${roleIcon} ${esc(roleName)}</span>
            </div>
            <div class="user-card-status">
              <span class="user-status-indicator ${d.activo ? 'active' : 'inactive'}"></span>
              <span>${d.activo ? 'Activo' : 'Inactivo'}</span>
            </div>
          </div>
          <div class="user-card-actions">
            ${canEditUser ? '<button class="user-card-btn" onclick="editarUsuario(\'' + d.id + '\')" title="' + (isSupervisorUser ? 'Cambiar PIN' : 'Editar Usuario') + '">\
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>\
            </button>' : ''}
          </div>
        </div>`
        }).join('') || ''}
        </div>`).join('') || ''}
      </div>

      <div class="users-empty-state" id="usersEmptyState" style="${l.length === 0 ? 'flex' : 'none'}">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        <h3>No hay usuarios</h3>
        <p>Creá el primer usuario para empezar a trabajar.</p>
      </div>
    </div>

    <!-- User Form Modal -->
    <div class="modal-overlay" id="userModal" style="display:none" onclick="if(event.target===this)document.getElementById('userModal').style.display='none'">
      <div class="modal-box user-form-modal" onclick="event.stopPropagation()">
        <div class="modal-head">
          <div class="modal-head-left">
            <div class="modal-head-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
            </div>
            <div>
              <h3 id="userModalTitle">Nuevo Usuario</h3>
              <p class="modal-head-sub">Completá los datos del usuario</p>
            </div>
          </div>
          <button class="modal-close" onclick="document.getElementById('userModal').style.display='none'">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
          </button>
        </div>
        <div class="modal-body user-form-body">
          <div class="user-form-avatar-preview" id="userFormAvatarPreview">
            <span id="userFormAvatarLetter">+</span>
          </div>

          <div class="user-form-group">
            <label class="user-form-label">Nombre Completo</label>
            <div class="user-form-input-wrap">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
              <input type="text" id="userFormNombre" placeholder="Ej: Juan Pérez">
            </div>
          </div>

          <div class="user-form-group">
            <label class="user-form-label">Rol del Sistema</label>
            <div class="user-form-input-wrap">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              <select id="userFormRol" onchange="onUserRolChange()">
                <option value="operario">Operario</option>
                <option value="supervisor">Jefe / Supervisor</option>
                <option value="admin">Administrador</option>
              </select>
            </div>
          </div>

          <div class="user-form-group" id="userFormPinGroup">
            <label class="user-form-label">Código / PIN de acceso</label>
            <div class="user-form-input-wrap">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              <input type="password" id="userFormPin" placeholder="Nuevo PIN" maxlength="6" inputmode="numeric">
              <button class="user-form-pin-toggle" type="button" onclick="togglePinVisibility()" title="Mostrar/ocultar PIN">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>
            </div>
            <p class="user-form-hint">C&oacute;digo que usar&aacute; el usuario para entrar. En edici&oacute;n pod&eacute;s dejarlo vac&iacute;o para conservar el actual.</p>
          </div>

          <div class="user-form-group">
            <label class="user-form-label" id="userAdminPinLabel">Confirmar como administrador</label>
            <div class="user-form-input-wrap">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg>
              <input type="password" id="userAdminPin" placeholder="Tu PIN de administrador" maxlength="6" inputmode="numeric" autocomplete="off">
            </div>
            <p class="user-form-hint" id="userAdminPinHint">Este PIN no se guarda en el usuario; solo autoriza la operaci&oacute;n</p>
          </div>

          <div class="user-form-divider"></div>

          <label class="user-form-toggle">
            <input type="checkbox" id="userFormActivo" checked>
            <span class="user-form-toggle-slider"></span>
            <span class="user-form-toggle-label">Usuario activo</span>
          </label>
          <p class="user-form-hint" style="margin: -4px 0 0 52px;">Los usuarios inactivos no pueden iniciar sesión</p>

          <div class="user-form-actions">
            <button class="user-form-btn user-form-btn-cancel" onclick="document.getElementById('userModal').style.display='none'">Cancelar</button>
            <button class="user-form-btn user-form-btn-save" onclick="guardarUsuario()">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              Guardar Usuario
            </button>
          </div>
        </div>
      </div>
    </div>`
}

let _pinVisible = false;
function togglePinVisibility() {
    _pinVisible = !_pinVisible;
    const input = document.getElementById('userFormPin');
    if (!input) return;
    input.type = _pinVisible ? 'text' : 'password';
}
function syncUserPinVisibility() {
    const rol = document.getElementById('userFormRol')?.value || 'operario';
    const pinGroup = document.getElementById('userFormPinGroup');
    const pinInput = document.getElementById('userFormPin');
    const current = window.currentUser || {};
    const isSupervisorSelf = current.rol === 'supervisor' && editUserId === current.id;
    if (pinGroup) pinGroup.style.display = '';
    if (pinInput) pinInput.type = _pinVisible ? 'text' : 'password';
    const preview = document.getElementById('userFormAvatarLetter');
    if (preview) preview.textContent = rol === 'admin' ? 'A' : (rol === 'supervisor' ? 'S' : 'O');
    const actorLabel = document.getElementById('userAdminPinLabel');
    const actorHint = document.getElementById('userAdminPinHint');
    const actorInput = document.getElementById('userAdminPin');
    if (actorLabel) actorLabel.textContent = isSupervisorSelf ? 'Confirmar PIN actual' : 'Confirmar como administrador';
    if (actorInput) actorInput.placeholder = isSupervisorSelf ? 'Tu PIN actual' : 'Tu PIN de administrador';
    if (actorHint) actorHint.textContent = isSupervisorSelf ? 'Requerido para cambiar tu PIN de acceso' : 'Este PIN no se guarda en el usuario; solo autoriza la operación';
    ['userFormNombre', 'userFormRol', 'userFormActivo'].forEach(function(id) {
        const el = document.getElementById(id);
        if (el) el.disabled = isSupervisorSelf;
    });
}
function onUserRolChange() {
    syncUserPinVisibility();
}
let editUserId = null;

function nuevoUsuario() {
    if (!window.currentUser || window.currentUser.rol !== 'admin') {
        showToast("Solo el administrador puede crear usuarios", "error");
        return;
    }
    editUserId = null;
    _pinVisible = false;
    document.getElementById("userModalTitle").textContent = "Nuevo Usuario";
    const sub = document.querySelector("#userModal .modal-head-sub");
    if (sub) sub.textContent = "Completá los datos del nuevo usuario";
    document.getElementById("userFormNombre").value = "";
    document.getElementById("userFormRol").value = "operario";
    document.getElementById("userFormPin").value = "";
    document.getElementById("userFormPin").type = "password";
    document.getElementById("userFormPin").placeholder = "Código de acceso";
    document.getElementById("userAdminPin").value = "";
    document.getElementById("userFormActivo").checked = true;
    syncUserPinVisibility();
    var um = document.getElementById("userModal");
    openModalFrame(um);
    requestAnimationFrame(function() { document.getElementById("userFormNombre").focus(); });
}

function editarUsuario(l) {
    const u = window.currentUser;
    const d = (window._allUsers || []).find(g => g.id === l);
    if (!d) return;
    const isAdminActor = u && u.rol === 'admin';
    const isSupervisorSelf = u && u.rol === 'supervisor' && u.id === l;
    if (!isAdminActor && !isSupervisorSelf) {
        showToast("Solo puedes editar tu propio PIN", "error");
        return;
    }
    if (d.rol === 'admin' && u && u.id !== l) {
        showToast("No puedes editar a otro administrador", "error");
        return;
    }
    editUserId = l;
    _pinVisible = false;
    document.getElementById("userModalTitle").textContent = isSupervisorSelf ? "Cambiar PIN" : "Editar Usuario";
    const sub = document.querySelector("#userModal .modal-head-sub");
    if (sub) sub.textContent = isSupervisorSelf ? "Actualizá tu código de ingreso" : "Editando: " + (d.nombre || '');
    document.getElementById("userFormNombre").value = d.nombre || "";
    document.getElementById("userFormRol").value = d.rol || "operario";
    document.getElementById("userFormPin").value = "";
    document.getElementById("userFormPin").type = "password";
    document.getElementById("userFormPin").placeholder = isSupervisorSelf ? "Nuevo PIN" : "Dejar vac\u00edo para conservar";
    document.getElementById("userAdminPin").value = "";
    document.getElementById("userFormActivo").checked = d.activo !== false;
    syncUserPinVisibility();
    var um = document.getElementById("userModal");
    openModalFrame(um);
    requestAnimationFrame(function() { document.getElementById("userFormNombre").focus(); });
}

async function guardarUsuario() {
    const l = document.getElementById("userFormNombre").value.trim(),
        h = document.getElementById("userFormRol").value,
        d = document.getElementById("userFormPin").value.trim(),
        g = document.getElementById("userFormActivo").checked,
        adminPin = document.getElementById("userAdminPin").value.trim();
    const current = window.currentUser || {};
    const isSupervisorSelf = current.rol === 'supervisor' && editUserId === current.id;
    if (current.rol !== 'admin' && !isSupervisorSelf) {
        showToast("No autorizado", "error");
        return;
    }
    if (!l) {
        showToast("El nombre es obligatorio", "error");
        document.getElementById("userFormNombre").focus();
        return
    }
    if (isSupervisorSelf && !d) {
        showToast("Ingresá el nuevo PIN de acceso", "error");
        document.getElementById("userFormPin").focus();
        return
    }
    if ((h === "admin" || h === "supervisor") && !editUserId && !d) {
        showToast("El PIN es obligatorio para Administrador o Supervisor", "error");
        document.getElementById("userFormPin").focus();
        return
    }
    if (!adminPin) {
        showToast(isSupervisorSelf ? "Ingres\u00e1 tu PIN actual para confirmar" : "Ingres\u00e1 tu PIN de administrador para guardar", "error");
        document.getElementById("userAdminPin").focus();
        return
    }
    const btn = document.querySelector('.user-form-btn-save');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="btn-spinner"></span> Guardando...'; }
    try {
        await db_saveUser({
            id: editUserId || "usr_" + Math.random().toString(36).slice(2, 8),
            nombre: l,
            rol: h,
            pin: d,
            activo: g,
            admin_pin: adminPin
        });
        document.getElementById("userModal").style.display = "none";
        showToast("Usuario guardado correctamente", "success");
        renderUsersView()
    } catch (b) {
        showToast("Error: " + b.message, "error")
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> Guardar Usuario'; }
    }
}

var xlsxLoadPromise = null;
var _prewarmedWorker = null;
function _prewarmXlsxWorker() {
    if (_prewarmedWorker || typeof Worker === "undefined") return;
    try {
        _prewarmedWorker = new Worker("xlsx-worker.js");
        _prewarmedWorker.onerror = function() { _prewarmedWorker = null; };
    } catch(_) {}
}

function ensureXlsxLoaded() {
    if (typeof XLSX != "undefined") return Promise.resolve(XLSX);
    if (xlsxLoadPromise) return xlsxLoadPromise;
    xlsxLoadPromise = new Promise(function(resolve, reject) {
        var existing = document.querySelector('script[data-xlsx-loader="1"]');
        if (existing) {
            if (typeof XLSX != "undefined") { resolve(XLSX); return }
            existing.addEventListener("load", function() {
                typeof XLSX != "undefined" ? resolve(XLSX) : reject(new Error("La librería XLSX no quedó disponible"))
            }, { once: !0 });
            existing.addEventListener("error", function() {
                xlsxLoadPromise = null;
                if (existing.parentNode) existing.parentNode.removeChild(existing);
                reject(new Error("No se pudo cargar la librería XLSX"))
            }, { once: !0 });
            return
        }
        var script = document.createElement("script");
        script.src = "xlsx.full.min.js";
        script.async = !0;
        script.dataset.xlsxLoader = "1";
        script.onload = function() {
            typeof XLSX != "undefined" ? resolve(XLSX) : (xlsxLoadPromise = null, reject(new Error("La librería XLSX no quedó disponible")))
        };
        script.onerror = function() {
            xlsxLoadPromise = null;
            if (script.parentNode) script.parentNode.removeChild(script);
            reject(new Error("No se pudo cargar la librería XLSX"))
        };
        document.head.appendChild(script)
    });
    return xlsxLoadPromise
}

function renderImportView() {
    var l = document.getElementById("vwImport");
    document.querySelectorAll(".vw").forEach(function(h) {
        h.classList.remove("on")
    });
    l.classList.add("on");
    document.querySelectorAll(".sidebar-nav .tab").forEach(function(h) {
        h.classList.remove("on")
    });
    document.getElementById("btnImport").classList.add("on");
    updateTopBrand("Cargar datos");
    updateTopTime();
    if (_importJob && !document.getElementById("importProgressInline")) { _importJob = null; _hideImportBanner(); }
    if (!_importJob) l.innerHTML = '<div class="import-wrap"><div class="import-card"><div class="import-card-icon"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></div><h3 class="import-card-title">Importar Excel</h3><p class="import-card-desc">Seleccion\xE1 el archivo Excel con la hoja <strong>"resumen"</strong> para importar los items borrados a la base de datos.</p><div class="import-card-info"><div class="import-info-row"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg> Los items ya gestionados no se sobrescriben</div><div class="import-info-row"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg> Las hojas pueden ser <strong>"resumen"</strong>, <strong>"stock"</strong>, <strong>"contabilizados"</strong> y <strong>"facturados"</strong></div><div class="import-info-row"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg> Formatos aceptados: .xlsx, .xls, .csv</div></div><button class="import-ref-btn" onclick="openFormatoHoja()" type="button"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>Formato de Excel</button><div style="margin:18px 0 4px;text-align:center"><label style="display:inline-flex;align-items:center;gap:10px;padding:13px 32px;background:#2563eb;color:#fff;border-radius:10px;cursor:pointer;font-weight:700;font-size:15px;box-shadow:0 2px 10px rgba(37,99,235,.3)" onmouseover="this.style.background=\'#1d4ed8\'" onmouseout="this.style.background=\'#2563eb\'"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>Seleccionar e Importar Excel<input type="file" accept=".xlsx,.xls,.csv" style="display:none" onchange="var f=this.files[0];if(f)startImportDirecto(f)"></label></div><div id="importProgressInline" style="display:none"><div class="import-progress-inline-bar"><div class="import-progress-inline-fill" id="importProgressBar"></div></div><div class="import-progress-inline-info"><span id="importProgressText">Preparando...</span><span id="importProgressPct">0%</span></div><div id="importExtra" class="import-progress-extra"></div></div><div id="importResult" class="import-result" style="display:none"></div></div></div>';
    ensureXlsxLoaded().catch(function(h) {
        console.warn("xlsx:", h)
    });
    _prewarmXlsxWorker();
}

function openFormatoHoja() {
    var l = document.getElementById("formatoHojaModal");
    openModalFrame(l)
}

function closeFormatoHoja() {
    var l = document.getElementById("formatoHojaModal");
    l.classList.remove("is-open"), l.classList.add("is-closing"), setTimeout(function() {
        l.classList.remove("is-closing"), l.style.display = "none"
    }, 400)
}(function() {
    document.addEventListener("change", function(l) {
        if (l.target.id === "importFileInput") {
            var h = l.target.files[0];
            h && startImport(h)
        }
    }), document.addEventListener("dragover", function(l) {
        var h = document.getElementById("importDropzone");
        h && h.contains(l.target) && (l.preventDefault(), h.classList.add("is-dragover"))
    }), document.addEventListener("dragleave", function(l) {
        var h = document.getElementById("importDropzone");
        h && h.contains(l.target) && (l.preventDefault(), h.classList.remove("is-dragover"))
    }), document.addEventListener("drop", function(l) {
        var h = document.getElementById("importDropzone");
        if (h && h.contains(l.target)) {
            l.preventDefault(), h.classList.remove("is-dragover");
            var d = l.dataTransfer.files[0];
            d && (document.getElementById("importFileInput").files = l.dataTransfer.files, startImport(d))
        }
    }), document.addEventListener("click", function(l) {
        var h = document.getElementById("importDropzone"),
            d = document.getElementById("importFileInput");
        h && d && h.contains(l.target) && l.target !== d && d.click()
    })
})();
async function startImportDirecto(file) {
    var progEl = document.getElementById("importProgressInline");
    var barEl  = document.getElementById("importProgressBar");
    var pctEl  = document.getElementById("importProgressPct");
    var txtEl  = document.getElementById("importProgressText");
    var resEl  = document.getElementById("importResult");
    var dropEl = document.getElementById("importDropzone");

    function ui(msg, pct) {
        if (txtEl) txtEl.textContent = msg;
        if (pctEl) pctEl.textContent = pct + "%";
        if (barEl) barEl.style.width = pct + "%";
    }
    if (progEl) progEl.style.display = "block";
    if (dropEl) dropEl.style.display = "none";
    if (resEl)  resEl.style.display  = "none";

    var numNull = function(v) { var n = Number(v); return isNaN(n) || v === "" ? null : n; };
    var strNull = function(v) { var s = String(v == null ? "" : v).trim(); return s || null; };
    var toISO   = function(v) {
        if (!v && v !== 0) return null;
        if (typeof v === "number") return new Date(Math.round((v - 25569) * 86400000)).toISOString();
        var p = String(v).trim().split("/");
        if (p.length === 3) { var d = new Date(+p[2], +p[1]-1, +p[0]); return isNaN(d) ? null : d.toISOString(); }
        return null;
    };

    try {
        ui("Leyendo archivo...", 5);
        var buf = await new Promise(function(ok, fail) {
            var fr = new FileReader();
            fr.onload  = function(e) { ok(e.target.result); };
            fr.onerror = function()  { fail(new Error("No se pudo leer el archivo")); };
            fr.readAsArrayBuffer(file);
        });

        ui("Analizando Excel...", 20);
        if (typeof XLSX === "undefined") throw new Error("La librería XLSX no está cargada. Recargá la página.");
        var wb = XLSX.read(new Uint8Array(buf), { type: "array", cellDates: false, cellNF: false, cellStyles: false });

        var sName = wb.SheetNames.find(function(n) { return n.trim().toLowerCase().indexOf("resumen") >= 0; });
        if (!sName) throw new Error('No se encontró hoja "resumen". Hojas disponibles: ' + wb.SheetNames.join(", "));

        var filas = XLSX.utils.sheet_to_json(wb.Sheets[sName], { header: 1, defval: "" });
        var hRow  = filas.findIndex(function(r) { return String(r[0]).trim() === "Fecha Carga"; });
        if (hRow < 0) throw new Error('No se encontró la fila de encabezado "Fecha Carga" en hoja ' + sName);

        ui("Preparando registros...", 35);
        var rows = [];
        for (var i = hRow + 1; i < filas.length; i++) {
            var v = filas[i];
            var doc = strNull(v[5]), mat = strNull(v[6]);
            if (!doc || !mat || doc.toLowerCase().startsWith("total")) continue;
            rows.push({
                fecha_carga:       toISO(v[0]),
                vendedor_externo:  strNull(v[1]),
                vendedor_interno:  strNull(v[2]),
                solic:             strNull(v[3]),
                nombre:            strNull(v[4]),
                doc_vtas:          doc,
                material:          mat,
                denominacion:      strNull(v[7]),
                status:            strNull(v[8]),
                motiv_rech:        strNull(v[9]),
                descr_mot_rech:    strNull(v[10]),
                almacen:           strNull(v[11]),
                fecha_recibido:    toISO(v[12]),
                cond_exp:          strNull(v[13]),
                presentacion:      strNull(v[14]),
                cantidad_recibida: numNull(v[15]),
                cantidad_pedido:   numNull(v[16]),
                cant_fact:         numNull(v[17]),
                total_importe:     numNull(v[18]),
                estado:            "pendiente"
            });
        }

        if (rows.length === 0) throw new Error("No se encontraron filas con Doc Venta y Material. Revisá que las columnas F y G sean Doc Venta y Material.");

        // ── Hojas adicionales: stock / contabilizados / facturados ─
        var stockData = [], contData = [], factData = [];
        var norm = function(v) { return String(v||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9]/g,""); };
        var findC = function(hdr, names) { var hn=hdr.map(norm); for(var ni=0;ni<names.length;ni++){var idx=hn.indexOf(names[ni]);if(idx!==-1)return idx;} return -1; };
        var parseEstSheet = function(ws, hasFechaFact) {
            var data=[], eRows=XLSX.utils.sheet_to_json(ws,{header:1,defval:""});
            if (!eRows.length) return data;
            var hdr=eRows[0]||[];
            var docI=findC(hdr,["docvtas","docventas","documentoventa"]);  if(docI===-1)docI=0;
            var matI=findC(hdr,["material"]);                               if(matI===-1)matI=1;
            var ctdI=findC(hdr,["ctdentr","ctdentrega","cantidad","cantidadentrada"]);
            var fecI=hasFechaFact?findC(hdr,["fechafact","fechafactura","fechafacturacion"]):-1;
            var facI=hasFechaFact?findC(hdr,["factura","nrofactura","numfactura","numerofactura"]):-1;
            for(var ri=1;ri<eRows.length;ri++){
                var row=eRows[ri], doc=strNull(row[docI]), mat=strNull(row[matI]);
                if(!doc||!mat||doc.toLowerCase().startsWith("total")) continue;
                data.push({ doc_vtas:doc, material:mat, ctd_entr:numNull(row[ctdI]),
                    fecha_fact:fecI>=0?toISO(row[fecI]):null, factura:facI>=0?strNull(row[facI]):null });
            }
            return data;
        };
        var findWS = function(kw) { var sn=wb.SheetNames.find(function(n){return n.trim().toLowerCase().indexOf(kw)>=0;}); return sn?wb.Sheets[sn]:null; };

        var stockWS = findWS("stock");
        if (stockWS) {
            var sRows = XLSX.utils.sheet_to_json(stockWS, {header:1, defval:""});
            var sHdr = 0;
            for (var si=0; si<Math.min(sRows.length,30); si++) {
                if (String(sRows[si][0]||"").trim().toLowerCase().startsWith("material")) { sHdr=si; break; }
            }
            for (var si=sHdr+1; si<sRows.length; si++) {
                var sr=sRows[si], mc=strNull(sr[0]);
                if (!mc||mc.toLowerCase().startsWith("total")||mc.toLowerCase().startsWith("subtotal")) continue;
                stockData.push({ material:mc, descripcion:strNull(sr[1]), almacen:strNull(sr[2])||"VAR", cantidad:numNull(sr[3])||0 });
            }
        }
        var contWS = findWS("contabilizados"); if (contWS) contData = parseEstSheet(contWS, false);
        var factWS = findWS("facturados");     if (factWS) factData = parseEstSheet(factWS, true);

        console.log("[IMPORT DIRECTO] Filas:", rows.length, "| Stock:", stockData.length, "| Cont:", contData.length, "| Fact:", factData.length);

        // ── Stock (con confirmación) ────────────────────────────────
        if (stockData.length > 0) {
            var sPreview = normalizeStockData(stockData);
            var sMsg = "Se encontraron " + stockData.length + " registros en la hoja 'stock'." +
                (sPreview.merged > 0 ? " " + sPreview.merged + " duplicado(s) se unificar\xE1n." : "") +
                " \xBFActualizar stock? Se borrar\xE1n los datos anteriores.";
            if (await showConfirm("Actualizar stock", sMsg, "SI", "NO")) {
                ui("Actualizando stock...", 38);
                await ensureStockTable();
                var sRes = await db_updateStock(stockData);
                if (sRes.errors && sRes.errors.length) showToast("Stock: " + sRes.errors[0], "warning", 4000);
            }
        }

        // ── Items con lógica completa (detección de conflictos, estados, borrado_num) ─
        ui(rows.length + " registros le\xEDdos. Importando...", 40);
        var LOTE = 500, inserted = 0, updated = 0, tStart = Date.now();
        for (var x = 0; x < rows.length; x += LOTE) {
            var lote = rows.slice(x, x + LOTE);
            var iRes = await db_importItems(lote);
            if (iRes.errors && iRes.errors.length) throw new Error(iRes.errors[0].error || JSON.stringify(iRes.errors[0]));
            inserted += iRes.inserted;
            updated  += iRes.updated;
            var done = x + lote.length;
            var rate = Date.now() > tStart ? Math.round(done / ((Date.now()-tStart)/1000)) : 0;
            ui("Importando " + done + " / " + rows.length + (rate ? " \xB7 " + rate + " reg/s" : "") + "...",
               Math.round(40 + (done / rows.length) * 55));
        }

        // ── Contabilizados / Facturados ────────────────────────────
        if (contData.length > 0 || factData.length > 0) {
            ui("Actualizando estados contabilizados/facturados...", 97);
            var eRes = await db_updateEstadoFromSheets(contData, factData, function(){});
            if (eRes && eRes.errors && eRes.errors.length) showToast("Estados: " + eRes.errors[0], "warning", 4000);
        }

        var elapsed = Math.round((Date.now()-tStart)/1000);
        ui("\xA1Completado! (" + elapsed + "s)", 100);
        if (typeof setLastImportTime === "function") setLastImportTime(Date.now());
        if (resEl) {
            resEl.innerHTML = '<div class="import-result-icon">✓</div>' +
                '<div class="import-result-title">Importaci\xF3n exitosa</div>' +
                '<div class="import-result-stats">' +
                '<div class="import-stat"><span class="import-stat-num">' + inserted + '</span><span class="import-stat-label">Insertados</span></div>' +
                '<div class="import-stat"><span class="import-stat-num">' + updated + '</span><span class="import-stat-label">Actualizados</span></div>' +
                (stockData.length ? '<div class="import-stat"><span class="import-stat-num">' + stockData.length + '</span><span class="import-stat-label">Stock</span></div>' : '') +
                '</div>' +
                '<button class="import-result-btn" onclick="renderImportView()">Cargar otro archivo</button>';
            resEl.style.display = "block";
        }
        showToast("Importaci\xF3n OK: " + inserted + " insertados, " + updated + " actualizados", "success", 5000);

    } catch(e) {
        console.error("[IMPORT DIRECTO]", e);
        if (progEl) progEl.style.display = "none";
        if (dropEl) dropEl.style.display = "block";
        if (resEl) {
            resEl.innerHTML = '<div class="import-result-icon" style="color:#ef4444">✕</div>' +
                '<div class="import-result-title" style="color:#ef4444">Error: ' + esc(e.message) + '</div>' +
                '<button class="import-result-btn" onclick="renderImportView()">Intentar de nuevo</button>';
            resEl.style.display = "block";
        }
        showToast("Error: " + e.message, "error", 8000);
    }
}

async function startImport(l) {
    if (_importJob) { showToast('Ya hay una importación en curso', 'warning', 3000); return }
    _importJob = { cancelled: false };
    var h = document.getElementById("importProgressInline"),
        d = document.getElementById("importProgressBar"),
        g = document.getElementById("importProgressPct"),
        b = document.getElementById("importProgressText"),
        k = document.getElementById("importResult"),
        E = document.getElementById("importDropzone"),
        I = document.querySelector(".import-ref-btn"),
        extra = document.getElementById("importExtra");
    k.style.display = "none", h.style.display = "block", E && (E.style.display = "none"), I && (I.style.display = "none");
    _createImportBanner();
    try {
        b.textContent = "Preparando importación...", d.style.width = "1%", g.textContent = "1%", setImportProgress(1), await ensureXlsxLoaded(), b.textContent = "Analizando Excel… (no cierres esta ventana)", d.style.width = "2%", g.textContent = "2%", setImportProgress(2);
        console.log("[IMPORT] Iniciando readExcelFileWithWorker, archivo:", l.name, "tamaño:", l.size, "bytes");
        var tStart = Date.now(),
            res = await readExcelFile(l),
            $ = res.valid,
            total = res.valid.length,
            valErrors = res.errors,
            BATCH = 500,
            CONC = 4,
            stats = { inserted: 0, updated: 0, errors: [] },
            done = 0,
            etaEl = extra || { textContent: "" };
        console.log("[IMPORT] Excel leído OK →", total, "válidos,", valErrors.length, "errores de formato, stock:", res.stock && res.stock.length);
        b.textContent = total + " registros le\xEDdos", d.style.width = "5%", g.textContent = "5%", setImportProgress(5);
        if (valErrors.length > 0) {
            var confirmed = await showImportValidationModal(valErrors, total);
            if (!confirmed) { _importJob = null; _hideImportBanner(); setImportProgress(-1); h.style.display = "none"; E && (E.style.display = "block"); I && (I.style.display = "inline-flex"); return }
        }
        var stockData = res.stock || [];
        var contData = res.contabilizados || [];
        var factData = res.facturados || [];


        if (stockData.length > 0) {
            var stockPreview = normalizeStockData(stockData);
            var stockMsg = "Se encontraron " + stockData.length + " registros en la hoja 'stock'.";
            if (stockPreview.merged > 0) stockMsg += " Hay " + stockPreview.merged + " duplicado(s) de material/almac\u00E9n que se unificar\u00E1n sumando cantidades.";
            stockMsg += " \u00BFDesea actualizar el stock? Se borrar\u00E1n los datos anteriores.";
            var updateStock = await showConfirm("Actualizar stock",
                stockMsg, "SI", "NO");
            if (updateStock) {
                b.textContent = "Actualizando stock...", d.style.width = "3%", g.textContent = "3%", setImportProgress(3);
                await ensureStockTable();
                var stockResult = await db_updateStock(stockData);
                if (stockResult.errors.length) {
                    showToast("Error al actualizar stock: " + stockResult.errors[0], "error", 5e3);
                } else if (stockResult.merged > 0) {
                    showToast("Stock actualizado: " + stockResult.inserted + " filas, " + stockResult.merged + " duplicado(s) unificados", "success", 5e3);
                }
            }
        }
        for (var i = 0; i < total; i += BATCH * CONC) {
            if (_importJob && _importJob.cancelled) throw new Error('__cancelled__');
            var batchGroup = [];
            for (var j = 0; j < CONC && i + j * BATCH < total; j++) {
                var from = i + j * BATCH,
                    chunk = $.slice(from, Math.min(from + BATCH, total));
                batchGroup.push(db_importItems(chunk))
            }
            var results = await Promise.all(batchGroup);
            for (var r = 0; r < results.length; r++) {
                var F = results[r];
                stats.inserted += F.inserted, stats.updated += F.updated, stats.errors = stats.errors.concat(F.errors);
                done += BATCH;
                var q = Math.min(done, total),
                    pct = Math.round(5 + q / total * 92),
                    elapsed = (Date.now() - tStart) / 1e3,
                    rate = elapsed > 0 ? Math.round(q / elapsed) : 0,
                    remaining = rate > 0 ? Math.round((total - q) / rate) : 0,
                    remStr = remaining > 60 ? Math.round(remaining / 60) + "m " + (remaining % 60) + "s" : remaining + "s";
                d.style.width = pct + "%", g.textContent = pct + "%", setImportProgress(pct);
                b.textContent = "Importando " + q + " de " + total + " \xB7 " + rate + " reg/s \xB7 resta " + remStr;
                etaEl && (etaEl.textContent = "")
            }
        }

        if (contData.length > 0 || factData.length > 0) {
            b.textContent = "Actualizando estados contabilizados/facturados...";
            var estadoResult = await db_updateEstadoFromSheets(contData, factData, function(msg, done, totalOps) {
                var pctEstado = totalOps ? Math.min(99, 97 + Math.round(done / Math.max(totalOps, 1) * 2)) : 98;
                b.textContent = msg + (totalOps ? " (" + fmtInt(done) + "/" + fmtInt(totalOps) + ")" : "...");
                d.style.width = pctEstado + "%";
                g.textContent = pctEstado + "%";
                setImportProgress(pctEstado);
            });
            if (estadoResult.errors.length) {
                estadoResult.errors.forEach(function(err) {
                    stats.errors.push({ item: "Estados", error: err });
                });
                showToast("Error al actualizar estados: " + estadoResult.errors[0], "warning", 5e3);
            }
        }
        d.style.width = "100%", g.textContent = "100%", b.textContent = "\xA1Completado! (" + Math.round((Date.now() - tStart) / 1e3) + "s)", setImportProgress(100), setTimeout(function() {
            setImportProgress(-1)
        }, 3e3);
        _importJob = null; _hideImportBanner();
        setLastImportTime(Date.now());
        h.classList.add("done");
        var estadoExtra = "";
        if (contData.length > 0 || factData.length > 0) {
            estadoExtra = '<div class="import-stat" style="background:#f0f4ff;border-color:#c7d2fe"><span class="import-stat-num" style="color:#4f46e5">' + (estadoResult ? estadoResult.contabilizados : 0) + '</span><span class="import-stat-label">Contabilizados</span></div>' +
                '<div class="import-stat" style="background:#ecfdf5;border-color:#bbf7d0"><span class="import-stat-num" style="color:#059669">' + (estadoResult ? estadoResult.facturados : 0) + '</span><span class="import-stat-label">Facturados</span></div>';
        }
        var sinStockExtra = stats.sinStock ? '<div class="import-stat" style="background:#fafaf9;border-color:#d6d3d1"><span class="import-stat-num" style="color:#78716c">' + stats.sinStock + '</span><span class="import-stat-label">Sin Stock</span></div>' : "";
        setLastImportTime(Date.now()), showToast("Importaci\xF3n completada: " + stats.inserted + " insertados, " + stats.updated + " actualizados" + (stats.sinStock ? ", " + stats.sinStock + " sin stock" : "") + (stats.errors.length ? " (" + stats.errors.length + " errores)" : ""), stats.errors.length ? "error" : "success", 5e3), k.innerHTML = '<div class="import-result-icon">' + (stats.errors.length ? "\u26A0" : "\u2713") + '</div><div class="import-result-title">' + (stats.errors.length ? "Importaci\xF3n completada con errores" : "Importaci\xF3n exitosa") + '</div><div class="import-result-stats"><div class="import-stat"><span class="import-stat-num">' + stats.inserted + '</span><span class="import-stat-label">Insertados</span></div><div class="import-stat"><span class="import-stat-num">' + stats.updated + '</span><span class="import-stat-label">Actualizados</span></div>' + sinStockExtra + estadoExtra + (stats.errors.length ? '<div class="import-stat is-error"><span class="import-stat-num">' + stats.errors.length + '</span><span class="import-stat-label">Errores</span></div>' : "") + "</div>" + (stats.errors.length ? '<details class="import-errors"><summary>Ver detalles de errores</summary>' + stats.errors.map(function(x) {
            return '<div class="import-error-row">' + esc(x.item) + ": " + esc(x.error) + "</div>"
        }).join("") + "</details>" : "") + '<button class="import-result-btn" onclick="renderImportView()">Cargar otro archivo</button>', k.style.display = "block"
    } catch (x) {
        _importJob = null; _hideImportBanner();
        if (x.message === '__cancelled__') {
            setImportProgress(-1); h.style.display = "none"; E && (E.style.display = "block"); I && (I.style.display = "inline-flex");
            k.innerHTML = '<div class="import-result-icon" style="color:#f59e0b">\u29b2</div><div class="import-result-title" style="color:#f59e0b">Importaci\xF3n cancelada</div><button class="import-result-btn" onclick="renderImportView()">Volver a intentar</button>'; k.style.display = "block";
            return
        }
        setImportProgress(-1), h.style.display = "none", E && (E.style.display = "block"), I && (I.style.display = "inline-flex"), k.innerHTML = '<div class="import-result-icon" style="color:#ef4444">\u2715</div><div class="import-result-title" style="color:#ef4444">Error: ' + esc(x.message) + '</div><button class="import-result-btn" onclick="renderImportView()">Volver a intentar</button>', k.style.display = "block", showToast("Error en importaci\xF3n: " + x.message, "error", 6e3)
    }
}

function readExcelFileWithWorker(l) {
    return new Promise(function(h, d) {
        if (typeof Worker === "undefined") { readExcelFile(l).then(h).catch(d); return }
        var reader = new FileReader();
        reader.onerror = function() { d(new Error("Error al leer el archivo")) };
        reader.onload = function(e) {
            var buf = e.target.result;
            var wDone = false;
            var w = _prewarmedWorker;
            _prewarmedWorker = null;
            if (!w) {
                try { w = new Worker("xlsx-worker.js"); } catch (_) { w = null; }
            }
            if (!w) { readExcelFile(l).then(h).catch(d); return }
            w.onmessage = function(msg) {
                if (wDone) return; wDone = true; w.terminate();
                if (msg.data && msg.data.error) d(new Error(msg.data.error)); else h(msg.data);
            };
            w.onerror = function() {
                if (wDone) return; wDone = true; w.terminate();
                readExcelFile(l).then(h).catch(d);
            };
            w.postMessage(buf);
        };
        reader.readAsArrayBuffer(l);
    })
}

function readExcelFile(l) {
    return new Promise(function(h, d) {
        if (typeof XLSX == "undefined") { d(new Error("La librer\xEDa XLSX no est\xE1 disponible. Intent\xE1 nuevamente en unos segundos.")); return }
        var g = new FileReader;
        g.onload = function(b) {
            try {
                var k = XLSX.read(b.target.result, { type: "array" });
                var getSheet = function(name) {
                    var wanted = String(name || "").trim().toLowerCase();
                    for (var sn = 0; sn < k.SheetNames.length; sn++) {
                        var sheetName = String(k.SheetNames[sn] || "").trim();
                        if (sheetName.toLowerCase() === wanted) return k.Sheets[k.SheetNames[sn]]
                    }
                    return null
                };
                var E = getSheet("resumen");
                if (!E) { d(new Error('No se encontr\xF3 la hoja "resumen" en el archivo.')); return }
                var I = XLSX.utils.sheet_to_json(E, { header: 1, defval: "" }), headerRow = -1;
                for (var L = 0; L < I.length; L++) { if (String(I[L][0]).trim() === "Fecha Carga") { headerRow = L; break } }
                if (headerRow === -1) { d(new Error('No se encontr\xF3 la fila "Fecha Carga" en la hoja resumen.')); return }
                var valid = [], errors = [];
                var le = function(te) { if (te === "" || te === null || te === void 0) return null; var be = Number(te); return isNaN(be) ? null : be };
                var Ye = function(te) { if (!te || te === "") return null; if (te instanceof Date && !isNaN(te.getTime())) return te.toISOString(); if (typeof te == "number") { var be = new Date(Math.round((te - 25569) * 86400 * 1e3)); return be.toISOString() } var Te = String(te).trim(), Re = Te.split("/"); if (Re.length === 3) { var Xe = new Date(Re[2], Re[1] - 1, Re[0]); return Xe.toISOString() } var iso = Te.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (iso) return new Date(iso[1], iso[2] - 1, iso[3]).toISOString(); return null };
                var normalizeHeader = function(value) {
                    return String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "")
                };
                var findColumn = function(headers, names) {
                    var normalized = (headers || []).map(normalizeHeader);
                    for (var ni = 0; ni < names.length; ni++) {
                        var idx = normalized.indexOf(names[ni]);
                        if (idx !== -1) return idx
                    }
                    return -1
                };
                var parseEstadoSheetRows = function(rows, hasFechaFact) {
                    var data = [];
                    if (!rows || !rows.length) return data;
                    var headers = rows[0] || [],
                        fechaIdx = hasFechaFact ? findColumn(headers, ["fechafact", "fechafactura", "fechafacturacion"]) : -1,
                        facturaIdx = hasFechaFact ? findColumn(headers, ["factura", "nrofactura", "numfactura", "numerofactura"]) : -1,
                        docIdx = findColumn(headers, ["docvtas", "docventas", "documentoventa"]),
                        matIdx = findColumn(headers, ["material"]),
                        ctdIdx = findColumn(headers, ["ctdentr", "ctdentrega", "cantidad", "cantidadentrada"]);
                    if (docIdx === -1 || matIdx === -1) {
                        if (hasFechaFact && normalizeHeader(headers[0]).indexOf("fecha") === 0) {
                            fechaIdx = 0;
                            docIdx = 1;
                            matIdx = 2;
                            facturaIdx = 3;
                            ctdIdx = -1
                        } else {
                            docIdx = 0;
                            matIdx = 1;
                            ctdIdx = 2
                        }
                    }
                    for (var ri = 1; ri < rows.length; ri++) {
                        var row = rows[ri],
                            doc = String(row[docIdx] || "").trim(),
                            mat = String(row[matIdx] || "").trim(),
                            docLower = doc.toLowerCase();
                        if (!doc || !mat || docLower.indexOf("total") === 0) continue;
                        data.push({ doc_vtas: doc, material: mat, ctd_entr: le(row[ctdIdx]), fecha_fact: hasFechaFact && fechaIdx >= 0 ? Ye(row[fechaIdx]) : null, factura: hasFechaFact && facturaIdx >= 0 ? String(row[facturaIdx] || "").trim() || null : null })
                    }
                    return data
                };
                // Detectar columnas dinámicamente desde la fila de encabezado
                var headerCols = I[headerRow] || [];
                var cFecha    = findColumn(headerCols, ["fechacarga","fecha"]);                              if (cFecha    === -1) cFecha    = 0;
                var cVendExt  = findColumn(headerCols, ["vendedorexterno","vendedorext","vendedor"]);        if (cVendExt  === -1) cVendExt  = 1;
                var cVendInt  = findColumn(headerCols, ["vendedorinterno","vendedorint"]);                   if (cVendInt  === -1) cVendInt  = 2;
                var cSolic    = findColumn(headerCols, ["solic","solicitante"]);                             if (cSolic    === -1) cSolic    = 3;
                var cCliente  = findColumn(headerCols, ["nombre","cliente","razonsocial","nombrecliente"]);  if (cCliente  === -1) cCliente  = 4;
                var cDoc      = findColumn(headerCols, ["docvtas","documentoventa","docventas","doc"]);      if (cDoc      === -1) cDoc      = 5;
                var cMat      = findColumn(headerCols, ["material"]);                                        if (cMat      === -1) cMat      = 6;
                var cDenom    = findColumn(headerCols, ["denominacion","descripcion","texto","denom"]);      if (cDenom    === -1) cDenom    = 7;
                var cStatus   = findColumn(headerCols, ["status","statusped"]);                              if (cStatus   === -1) cStatus   = 8;
                var cMotiv    = findColumn(headerCols, ["motivrech","motivorechazo","motiv"]);               if (cMotiv    === -1) cMotiv    = 9;
                var cDescrMot = findColumn(headerCols, ["descrmotrech","descrmot","descripcionmotivo"]);     if (cDescrMot === -1) cDescrMot = 10;
                var cAlmacen  = findColumn(headerCols, ["almacen"]);                                         if (cAlmacen  === -1) cAlmacen  = 11;
                var cFechaRec = findColumn(headerCols, ["fecharecibido","fecharecep","fechaentrada"]);       if (cFechaRec === -1) cFechaRec = 12;
                var cCondExp  = findColumn(headerCols, ["condexp","condicionexp","condicion"]);              if (cCondExp  === -1) cCondExp  = 13;
                var cPres     = findColumn(headerCols, ["presentacion"]);                                    if (cPres     === -1) cPres     = 14;
                var cCtdRec   = findColumn(headerCols, ["cantidadrecibida","ctdrecibida","ctdentr"]);        if (cCtdRec   === -1) cCtdRec   = 15;
                var cCtdPed   = findColumn(headerCols, ["cantidadpedido","cantped","ctdpedido"]);            if (cCtdPed   === -1) cCtdPed   = 16;
                var cCantFact = findColumn(headerCols, ["cantfact","cantidadfacturada","cantfacturada"]);    if (cCantFact === -1) cCantFact = 17;
                var cMonto    = findColumn(headerCols, ["totalimporte","importe","total"]);                  if (cMonto    === -1) cMonto    = 18;
                console.log("[RESUMEN] headerRow:", headerRow, "| cols →",
                    "fecha:", cFecha, "vendExt:", cVendExt, "solic:", cSolic, "cliente:", cCliente,
                    "doc:", cDoc, "mat:", cMat, "monto:", cMonto,
                    "| header:", JSON.stringify(headerCols));

                for (var L = headerRow + 1; L < I.length; L++) {
                    var v = I[L], excelRow = L + 1, rowErrors = [];
                    var rawFecha = String(v[cFecha] || "").trim();
                    var rawDoc   = String(v[cDoc]   || "").trim();
                    var rawMat   = String(v[cMat]   || "").trim();
                    var rawCliente = String(v[cCliente] || "").trim();
                    var rawMonto = v[cMonto];
                    if (!rawFecha) { rowErrors.push({ field: "Fecha Carga", value: rawFecha, issue: "Fecha vacía" }) }
                    if (rawFecha && rawFecha.toLowerCase().startsWith("total")) { rowErrors.push({ field: "Fecha Carga", value: rawFecha, issue: "Fila de totales/sumario" }) }
                    if (!rawDoc) { rowErrors.push({ field: "Doc Venta", value: rawDoc, issue: "Documento de venta vacío" }) }
                    if (rawDoc && rawDoc.toLowerCase().startsWith("total")) { rowErrors.push({ field: "Doc Venta", value: rawDoc, issue: "Fila de totales/sumario" }) }
                    if (!rawMat) { rowErrors.push({ field: "Material", value: rawMat, issue: "Material vacío" }) }
                    if (!rawCliente) { rowErrors.push({ field: "Cliente", value: rawCliente, issue: "Cliente vacío" }) }
                    if (rawMonto !== "" && rawMonto !== null && rawMonto !== void 0 && isNaN(Number(rawMonto))) { rowErrors.push({ field: "Total Importe", value: String(rawMonto), issue: "Monto no numérico" }) }
                    if (rowErrors.length > 0) {
                        errors.push({ row: excelRow, errors: rowErrors });
                        continue
                    }
                    var U = null;
                    if (rawFecha) {
                        if (typeof v[cFecha] == "number") { var F = new Date(Math.round((v[cFecha] - 25569) * 86400 * 1e3)); U = F.toISOString() }
                        else { var D = rawFecha.split("/"); if (D.length === 3) { var x = new Date(D[2], D[1] - 1, D[0]); U = x.toISOString() } }
                    }
                    valid.push({
                        fecha_carga: U,
                        vendedor_externo:  String(v[cVendExt]  || "").trim() || null,
                        vendedor_interno:  String(v[cVendInt]  || "").trim() || null,
                        solic:             String(v[cSolic]    || "").trim() || null,
                        nombre:            rawCliente || null,
                        doc_vtas:          rawDoc || null,
                        material:          rawMat || null,
                        denominacion:      String(v[cDenom]    || "").trim() || null,
                        status:            String(v[cStatus]   || "").trim() || null,
                        motiv_rech:        String(v[cMotiv]    || "").trim() || null,
                        descr_mot_rech:    String(v[cDescrMot] || "").trim() || null,
                        almacen:           String(v[cAlmacen]  || "").trim() || null,
                        fecha_recibido:    Ye(v[cFechaRec]),
                        cond_exp:          String(v[cCondExp]  || "").trim() || null,
                        presentacion:      String(v[cPres]     || "").trim() || null,
                        cantidad_recibida: le(v[cCtdRec]),
                        cantidad_pedido:   le(v[cCtdPed]),
                        cant_fact:         le(v[cCantFact]),
                        total_importe:     le(v[cMonto]),
                        estado: "pendiente"
                    })
                }
                var stockData = [], contData = [], factData = [];
                var stockSheet = getSheet("stock");
                if (stockSheet) {
                    var stockRows = XLSX.utils.sheet_to_json(stockSheet, { header: 1, defval: "" });
                    var stockHeaderRow = -1;
                    // Columnas fijas del reporte SAP: col0=Material, col1=Descripción, col2=Almacén, col3=Cantidad
                    var stockColMat = 0, stockColDesc = 1, stockColAlm = 2, stockColCant = 3;

                    // Solo detectar la fila de encabezado — las columnas son siempre fijas en el reporte SAP
                    // Buscar fila donde col0 contenga "material" (encabezado), o primera fila con código SAP real
                    for (var si = 0; si < Math.min(stockRows.length, 30); si++) {
                        var srow = stockRows[si];
                        var c0 = String(srow[0] || "").trim().toLowerCase();
                        // Fila de encabezado: col0 dice "material" o similar
                        if (c0 === "material" || c0 === "materi." || c0.startsWith("material")) {
                            stockHeaderRow = si;
                            break;
                        }
                    }
                    // Fallback: primera fila donde col0 parece un código de material SAP (solo dígitos o alfanum corto)
                    if (stockHeaderRow === -1) {
                        for (var si = 0; si < stockRows.length; si++) {
                            var srow = stockRows[si];
                            var c0 = String(srow[0] || "").trim();
                            if (c0 && /^\d{6,18}$/.test(c0)) {
                                // Esta fila ya es un dato, el header es la anterior
                                stockHeaderRow = Math.max(0, si - 1);
                                break;
                            }
                        }
                        if (stockHeaderRow === -1) stockHeaderRow = 0;
                    }

                    console.log("[STOCK IMPORT] Total filas:", stockRows.length, "| Header fila:", stockHeaderRow,
                        "| Cols → mat:", stockColMat, "desc:", stockColDesc, "alm:", stockColAlm, "cant:", stockColCant,
                        "| Header row:", JSON.stringify(stockRows[stockHeaderRow]));

                    for (var si = stockHeaderRow + 1; si < stockRows.length; si++) {
                        var srow = stockRows[si];
                        var matCode = String(srow[stockColMat] || "").trim();
                        if (!matCode) continue;
                        // Saltar filas de totales o subtotales
                        if (matCode.toLowerCase().startsWith("total") || matCode.toLowerCase().startsWith("subtotal")) continue;
                        var desc = String(srow[stockColDesc] || "").trim() || null;
                        var alm = String(srow[stockColAlm] || "").trim() || "VAR";
                        var cant = le(srow[stockColCant]);
                        stockData.push({ material: matCode, descripcion: desc, almacen: alm, cantidad: cant || 0 });
                    }
                    console.log("[STOCK IMPORT] Registros parseados:", stockData.length, "| Materiales únicos:", new Set(stockData.map(function(r){return r.material})).size);
                }
                var contSheet = getSheet("contabilizados");
                if (contSheet) {
                    var contRows = XLSX.utils.sheet_to_json(contSheet, { header: 1, defval: "" });
                    contData = parseEstadoSheetRows(contRows, false);
                }
                var factSheet = getSheet("facturados");
                if (factSheet) {
                    var factRows = XLSX.utils.sheet_to_json(factSheet, { header: 1, defval: "" });
                    factData = parseEstadoSheetRows(factRows, true);
                }
                h({ valid: valid, errors: errors, stock: stockData, contabilizados: contData, facturados: factData })
            } catch (ye) { d(ye) }
        }, g.onerror = function() { d(new Error("Error al leer el archivo")) }, g.readAsArrayBuffer(l)
    })
}(function() {
    async function l() {
        var g;
        // Loader canónico (alas-loader.js); solo mientras sigue a la vista.
        var h = window.ALASLoader;
        if (h && h.isVisible()) {
            // La sesión la resuelve alas-client.js (launcher ALAS) y la app la
            // arranca alas-bypass.js; acá solo se avisa si el cliente no cargó.
            if (!getSupabase()) {
                h.error("No se pudo conectar con ALAS. Recargá la página.", { action: "Reintentar", onAction: function() { location.reload() } });
                return
            }
            h.show("Verificando sesión…");
        }
    }
    document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", l) : l()
})();
let incidState = {
    all: [],
    filtered: [],
    page: 0,
    pageSize: 50,
    sortKey: "",
    sortDir: "desc"
},
incidFilterTimeout = null;

async function renderIncidenciasView() {
    var l = document.getElementById("vwIncidencias"),
        prevFilters = captureIncidFilterState();
    document.querySelectorAll(".vw").forEach(function(d) {
        d.classList.remove("on")
    });
    l.classList.add("on");
    document.querySelectorAll(".sidebar-nav .tab").forEach(function(d) {
        d.classList.remove("on")
    });
    var incidBtn = document.getElementById("btnIncidencias");
    if (incidBtn) incidBtn.classList.add("on");
    updateTopBrand("Items Incidencias");
    updateTopTime();
    l.innerHTML = buildIncidHtml();
    document.getElementById("incidBody").innerHTML = buildTableLoader('Cargando incidencias...');
    try {
        var h = await db_getItems({
            estado: "no_recuperado",
            limit: 0
        });
        incidState.all = h.data || [];
        incidState.filtered = [...incidState.all];
        incidState.page = 0;
        var v = document.getElementById("incidFilterVendedor");
        if (v) {
            var vd = [...new Set(incidState.all.map(function(b) { return b.vendedor_externo }).filter(Boolean))].sort();
            v.innerHTML = '<option value="">Todos los vendedores</option>' + vd.map(function(b) {
                return '<option value="' + esc(b) + '">' + esc(b) + "</option>"
            }).join("")
        }
        try {
            var catRows = await db_getCatalogo();
            var catMap = {};
            catRows.forEach(function(c) { catMap[c.material] = { marca: c.marca, grupo: c.grupo } });
            incidState.all.forEach(function(item) {
                var m = catMap[item.material] || {};
                item._grupo = m.grupo || '';
                item._marca = m.marca || '';
            });
            var grupos = [...new Set(catRows.map(function(c) { return c.grupo }).filter(Boolean))].sort();
            var marcas = [...new Set(catRows.map(function(c) { return c.marca }).filter(Boolean))].sort();
            var gEl = document.getElementById("incidFilterGrupo");
            if (gEl) { gEl.innerHTML = '<option value="">Todos los grupos</option>' + grupos.map(function(g) { return '<option value="' + esc(g) + '">' + esc(g) + "</option>" }).join("") }
            var mEl = document.getElementById("incidFilterMarca");
            if (mEl) { mEl.innerHTML = '<option value="">Todas las marcas</option>' + marcas.map(function(m) { return '<option value="' + esc(m) + '">' + esc(m) + "</option>" }).join("") }
        } catch (catErr) { console.warn("Could not load catalogo:", catErr) }
        cacheUiRows(incidState.all);
        restoreIncidFilterState(prevFilters);
        enhanceSelect("incidFilterGrupo");
        enhanceSelect("incidFilterMarca");
        enhanceSelect("incidFilterVendedor");
        applyIncidFilters();
    } catch (d) {
        l.innerHTML = '<div class="error-state"><div class="error-msg">Error: ' + esc(d.message) + "</div></div>"
    }
}

function buildIncidHtml() {
    return `
    <div class="pro-toolbar">
      <div class="pro-search-box">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input type="text" id="incidSearch" placeholder="Buscar por cliente, material, documento..." oninput="onIncidSearch()">
      </div>
      <div class="pro-filters-group">
        <input type="hidden" id="incidFilterDesde">
        <input type="hidden" id="incidFilterHasta">
        <button class="date-btn-trigger" id="dateFilterBtn_incid" onclick="openDateModal('incid')">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          <span id="dateFilterText_incid">Fechas</span>
        </button>
        <div class="pro-filter-pill vendor-filter">
          <select id="incidFilterVendedor" onchange="onIncidFilter()">
            <option value="">Todos los vendedores</option>
          </select>
        </div>
        <div class="pro-filter-pill">
          <select id="incidFilterGrupo" onchange="onIncidFilter()">
            <option value="">Todos los grupos</option>
          </select>
        </div>
        <div class="pro-filter-pill">
          <select id="incidFilterMarca" onchange="onIncidFilter()">
            <option value="">Todas las marcas</option>
          </select>
        </div>
      </div>
    </div>
    <div class="items-count" id="incidCount"></div>
    <div class="items-table-wrap pro-table-wrap">
      <table class="items-table pro-table">
        <thead>
          <tr>
            <th>${tableSortButton("incid", "fecha_carga", "Fecha Carga", incidState)}</th>
            <th>Gestor</th>
            <th>Cliente</th>
            <th>DOC. VENTA</th>
            <th>Material</th>
            <th>Almacén</th>
            <th style="text-align:right">${tableSortButton("incid", "cantidad_pedido", "Cant. Pedida", incidState)}</th>
            <th class="pro-col-monto">${tableSortButton("incid", "total_importe", "Monto Total", incidState)}</th>
            <th class="pro-col-actions">Motivo</th>
          </tr>
        </thead>
        <tbody id="incidBody"></tbody>
      </table>
    </div>
    <div class="items-pagination" id="incidPagination"></div>`;
}

function renderIncidTable() {
    const l = incidState.filtered, pageRows = getPageSlice(incidState), E = document.getElementById("incidBody"), I = document.getElementById("incidCount"), $ = document.getElementById("incidPagination");
    updateTopBrand("Items Incidencias", getRowsDateRangeLabel(l, function(w) {
        return w.fecha_carga
    }));
    if (I.innerHTML = `<strong>${l.length} incidencias</strong>${l.length!==incidState.all.length?` <span style="opacity:0.6">(filtrados de ${incidState.all.length})</span>`:""}`, !l.length) {
        E.innerHTML = '<tr><td colspan="9"><div class="empty-state">No se encontraron incidencias</div></td></tr>', $.innerHTML = "";
        syncTableSortButtons("incid", incidState);
        return
    }
    const vendorTotals = incidState._vendorTotals || buildVendorTotals(l);

    let lastVendor = null;
    let html = '';

    pageRows.forEach(w => {
        const currentVendor = w._vendorLabel || 'Sin Vendedor Asignado';
        
        if (currentVendor !== lastVendor) {
            html += `<tr class="group-header-row">
                <td colspan="9">
                    <div class="group-header-content">
                        <div class="group-vendor-name">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                            ${esc(currentVendor)}
                        </div>
                        <div class="group-vendor-stats">
                            <span>${vendorTotals[currentVendor].count} ítems</span>
                            <span class="dot-sep">&bull;</span>
                            <span class="tot-monto">Total: <strong>${fmtGs(vendorTotals[currentVendor].monto)}</strong></span>
                        </div>
                    </div>
                </td>
            </tr>`;
            lastVendor = currentVendor;
        }

        html += `<tr class="items-row no_recuperado">
      <td class="pro-date" style="white-space: nowrap; font-size: 12px;">${fmtDate(w.fecha_carga)}</td>
      <td style="font-size:12px;color:var(--text-muted)"><strong>${esc(w.recuperado_por || "-")}</strong></td>
      <td class="pro-client" title="${esc(w.nombre||"")}">${esc(w.nombre||"")}</td>
      <td>${copyChip(w.doc_vtas||"-")}</td>
      <td>
        ${copyChip(w.material||"-")}<br>
        <span class="pro-desc-small">${esc(w.denominacion||"-")}</span>
      </td>
      <td><span style="${getAlmacenStyle(w.almacen)}">${esc(w.almacen||"-")}</span></td>
      <td class="qty-cell">${fmtInt(w.cantidad_pedido)}</td>
      <td class="pro-monto-cell">${fmtGs(w.total_importe)}</td>
      <td class="pro-actions-cell" style="max-width: 150px;">
        <span class="status-badge" style="background:var(--status-error-bg);color:var(--status-error); white-space: normal; text-align: left; line-height: 1.2;">${esc(getIncidenciaName(w.incidencia) || w.motivo_rechazo || "No recuperado")}</span>
      </td>
    </tr>`
    });
    
    E.innerHTML = html;
    $.innerHTML = renderTablePagination(incidState, "incidPage");
    syncTableSortButtons("incid", incidState);
}

function incidPage(l) {
    incidState.page = l, renderIncidTable(), scrollTableToTop("incidBody")
}

function onIncidSearch() {
    incidState.page = 0, clearTimeout(incidFilterTimeout), incidFilterTimeout = setTimeout(applyIncidFilters, 220)
}

function onIncidFilter() {
    incidState.page = 0, applyIncidFilters()
}

function applyIncidFilters() {
    var g, b, k, E;
    var l = (((g = document.getElementById("incidSearch")) == null ? void 0 : g.value) || "").toLowerCase().trim(),
        h = ((b = document.getElementById("incidFilterDesde")) == null ? void 0 : b.value) || "",
        d = ((k = document.getElementById("incidFilterHasta")) == null ? void 0 : k.value) || "",
        m = ((E = document.getElementById("incidFilterVendedor")) == null ? void 0 : E.value) || "";
    var grupoF = ((g = document.getElementById("incidFilterGrupo")) == null ? void 0 : g.value) || "";
    var marcaF = ((b = document.getElementById("incidFilterMarca")) == null ? void 0 : b.value) || "";
    var bounds = getDateBounds(h, d);
    incidState.filtered = incidState.all.filter(function(I) {
        if (!I._incidSearch) cacheUiRow(I);
        if (m && (I.vendedor_externo || "") !== m) return !1;
        if (grupoF && (I._grupo || "") !== grupoF) return !1;
        if (marcaF && (I._marca || "") !== marcaF) return !1;
        if (!rowInDateBounds(I, bounds)) return !1;
        if (!cachedSearchIncludes(I._incidSearch, l)) return !1;
        return !0
    }), sortTableRows(incidState), incidState._vendorTotals = buildVendorTotals(incidState.filtered), renderIncidTable()
}

// --- DATE MODAL LOGIC ---
let currentDateTab = 'items'; // 'items', 'dash', 'recup', or 'incid'

function populateQuickDateLabels() {
    const today = new Date();
    const fmt = (d) => {
        const opts = { day: '2-digit', month: '2-digit' };
        return d.toLocaleDateString('es-AR', opts);
    };
    const setLabel = (id, d) => {
        const el = document.getElementById('quickLabel_' + id);
        if (el) el.textContent = d ? fmt(d) : '';
    };
    setLabel('hoy', today);
    const ayer = new Date(today); ayer.setDate(ayer.getDate() - 1);
    setLabel('ayer', ayer);
    const semDesde = new Date(today); semDesde.setDate(semDesde.getDate() - 6);
    const semEl = document.getElementById('quickLabel_semana');
    if (semEl) semEl.textContent = fmt(semDesde) + ' - ' + fmt(today);
    const mesDesde = new Date(today.getFullYear(), today.getMonth(), 1);
    const mesEl = document.getElementById('quickLabel_mes');
    if (mesEl) mesEl.textContent = fmt(mesDesde) + ' - ' + fmt(today);
}

function updateDateFooterInfo(desde, hasta) {
    const info = document.getElementById('dateFooterInfo');
    const text = document.getElementById('dateFooterText');
    if (!info || !text) return;
    if (desde || hasta) {
        let lbl = '';
        if (desde && hasta) lbl = 'Filtrando desde ' + fmtDate(desde + 'T00:00:00') + ' hasta ' + fmtDate(hasta + 'T00:00:00');
        else if (desde) lbl = 'Filtrando desde ' + fmtDate(desde + 'T00:00:00');
        else lbl = 'Filtrando hasta ' + fmtDate(hasta + 'T00:00:00');
        text.textContent = lbl;
        info.style.color = 'var(--brand-primary)';
    } else {
        text.textContent = 'Sin filtro aplicado';
        info.style.color = '';
    }
}

function openDateModal(tab) {
    currentDateTab = tab;
    const modal = document.getElementById('dateFilterModal');
    if (!modal) return;
    openModalFrame(modal);
    
    const tabNames = { items: 'Items', dash: 'Dashboard', recup: 'Pedidos Gestionados', incid: 'Incidencias' };
    const titleEl = document.getElementById('dateModalTitle');
    if (titleEl) titleEl.textContent = 'Filtrar ' + (tabNames[tab] || '');
    
    const subEl = document.querySelector('#dateFilterModal .modal-head-sub');
    if (subEl) subEl.textContent = 'Seleccioná un rango para filtrar los resultados';
    
    const cfg = getDateFilterConfig(tab);
    if (!cfg) return;
    
    const dDesde = document.getElementById(cfg.desdeId);
    const dHasta = document.getElementById(cfg.hastaId);
    
    document.getElementById('customDateDesde').value = dDesde ? dDesde.value : '';
    document.getElementById('customDateHasta').value = dHasta ? dHasta.value : '';
    
    updateDateFooterInfo(dDesde ? dDesde.value : '', dHasta ? dHasta.value : '');
    populateQuickDateLabels();
}

function closeDateModal() {
    const modal = document.getElementById('dateFilterModal');
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.classList.add('is-closing');
    setTimeout(function() {
        modal.classList.remove('is-closing');
        modal.style.display = 'none';
    }, 300);
}

function updateDateTriggerUI(tab, desde, hasta) {
    const cfg = getDateFilterConfig(tab);
    if (!cfg) return;
    const btn = document.getElementById(cfg.buttonId);
    const text = document.getElementById(cfg.textId);
    if (!btn || !text) return;
    if (desde || hasta) {
        btn.classList.add('active');
        let lbl = '';
        if (desde && hasta) lbl = fmtDate(desde + "T00:00:00") + ' - ' + fmtDate(hasta + "T00:00:00");
        else if (desde) lbl = 'Desde: ' + fmtDate(desde + "T00:00:00");
        else lbl = 'Hasta: ' + fmtDate(hasta + "T00:00:00");
        text.textContent = lbl;
    } else {
        btn.classList.remove('active');
        text.textContent = cfg.emptyText;
    }
}

function syncDateTriggerUI(tab) {
    const cfg = getDateFilterConfig(tab);
    if (!cfg) return;
    updateDateTriggerUI(tab, readControlValue(cfg.desdeId), readControlValue(cfg.hastaId))
}

function triggerCurrentTabFilter() {
    if (currentDateTab === 'items' && typeof onItemsFilter === 'function') onItemsFilter();
    else if (currentDateTab === 'dash' && typeof onDashFilter === 'function') onDashFilter();
    else if (currentDateTab === 'recup' && typeof onRecupFilter === 'function') onRecupFilter();
    else if (currentDateTab === 'incid' && typeof onIncidFilter === 'function') onIncidFilter();
}

function applyCustomDate() {
    const desde = document.getElementById('customDateDesde').value;
    const hasta = document.getElementById('customDateHasta').value;
    
    if (desde > hasta && hasta) {
        showToast("La fecha desde no puede ser mayor", "error");
        return;
    }
    
    const cfg = getDateFilterConfig(currentDateTab);
    if (!cfg) return;
    const hiddenDesde = document.getElementById(cfg.desdeId);
    const hiddenHasta = document.getElementById(cfg.hastaId);
    
    if(hiddenDesde) hiddenDesde.value = desde;
    if(hiddenHasta) hiddenHasta.value = hasta;
    
    updateDateTriggerUI(currentDateTab, desde, hasta);
    updateDateFooterInfo(desde, hasta);
    closeDateModal();
    triggerCurrentTabFilter();
}

function showImportValidationModal(errors, validCount) {
    return new Promise(function(resolve) {
        var totalRows = errors.reduce(function(s, e) { return s + e.errors.length }, 0);
        var errRows = errors.map(function(e) {
            return e.errors.map(function(er) {
                return '<tr><td style="text-align:center;font-weight:600;color:var(--text-muted);font-size:12px">' + e.row + '</td><td style="font-size:12px;color:var(--text-main)">' + esc(er.field) + '</td><td style="font-size:12px;color:var(--text-muted);max-width:160px;overflow:hidden;text-overflow:ellipsis">' + esc(er.value || "(vacío)") + '</td><td style="font-size:12px;color:var(--status-error)">' + esc(er.issue) + '</td></tr>'
            }).join("")
        }).join("");
        var overlay = document.createElement("div");
        overlay.className = "modal-overlay", overlay.style.display = "flex", overlay.style.opacity = "1", overlay.style.pointerEvents = "auto";
        overlay.onclick = function(ev) { if (ev.target === overlay) { cleanup(); resolve(false) } };
        var cleanup = function() { document.body.removeChild(overlay) };
        overlay.innerHTML = '<div class="modal-box" style="max-width:720px;padding:0;overflow:hidden" onclick="event.stopPropagation()"><div style="padding:18px 22px 14px;border-bottom:1px solid var(--border-color);display:flex;align-items:center;gap:14px"><div style="width:38px;height:38px;border-radius:50%;background:var(--status-error-bg);display:flex;align-items:center;justify-content:center;flex-shrink:0"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#EF4444" stroke-width="2.5" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg></div><div style="min-width:0"><h3 style="margin:0;font-size:16px;font-weight:700;color:var(--text-main)">Se encontraron ' + totalRows + ' error(es) en ' + errors.length + ' fila(s)</h3><p style="margin:2px 0 0;font-size:13px;color:var(--text-muted)">' + validCount + ' filas v\xE1lidas listas para importar</p></div></div><div style="overflow-y:auto;max-height:380px;padding:0"><table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr style="position:sticky;top:0;background:var(--bg-surface-hover)"><th style="padding:10px 14px;text-align:left;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:var(--text-muted);border-bottom:1px solid var(--border-color);width:60px">Fila</th><th style="padding:10px 14px;text-align:left;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:var(--text-muted);border-bottom:1px solid var(--border-color)">Campo</th><th style="padding:10px 14px;text-align:left;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:var(--text-muted);border-bottom:1px solid var(--border-color)">Valor</th><th style="padding:10px 14px;text-align:left;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:var(--text-muted);border-bottom:1px solid var(--border-color)">Problema</th></tr></thead><tbody>' + errRows + '</tbody></table></div><div style="padding:14px 22px 18px;border-top:1px solid var(--border-color);display:flex;gap:10px;justify-content:flex-end"><button class="btn-revertir" id="valCancelBtn" style="padding:10px 20px;font-size:13px;font-weight:600">Cancelar</button><button id="valProceedBtn" style="padding:10px 20px;font-size:13px;font-weight:700;background:var(--brand-primary);color:#fff;border:none;border-radius:var(--radius-md);cursor:pointer;font-family:inherit">Importar de todas formas (' + validCount + ' v\xE1lidas)</button></div></div>';
        document.body.appendChild(overlay);
        document.getElementById("valCancelBtn").onclick = function() { cleanup(); resolve(false) };
        document.getElementById("valProceedBtn").onclick = function() { cleanup(); resolve(true) }
    })
}

function applyQuickDate(type) {
    let desde = '', hasta = '';
    const today = new Date();
    
    const formatDateObj = (d) => {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    };
    
    if (type === 'hoy') {
        desde = hasta = formatDateObj(today);
    } else if (type === 'ayer') {
        const d = new Date(today);
        d.setDate(d.getDate() - 1);
        desde = hasta = formatDateObj(d);
    } else if (type === 'semana') {
        const d = new Date(today);
        d.setDate(d.getDate() - 6);
        desde = formatDateObj(d);
        hasta = formatDateObj(today);
    } else if (type === 'mes') {
        const start = new Date(today.getFullYear(), today.getMonth(), 1);
        desde = formatDateObj(start);
        hasta = formatDateObj(today);
    } else if (type === 'todos') {
        desde = '';
        hasta = '';
    }
    
    document.getElementById('customDateDesde').value = desde;
    document.getElementById('customDateHasta').value = hasta;
    applyCustomDate();
}

/* ============================================================
   SKELETON LOADING — filas de carga instantánea
   ============================================================ */
function buildTableLoader(text) {
    return '<tr><td colspan="99" style="padding:0;border:none"><div class="table-loader-wrap">' +
        '<div class="table-loader-ring"></div>' +
        '<span class="table-loader-text">' + (text || 'Cargando...') + '</span>' +
        '</div></td></tr>';
}

function buildSkeletonRows(count, cols) {
    var widths = ['w-sm', 'w-lg', 'w-md', 'w-xl', 'w-xs', 'w-xs', 'w-xs', 'w-md', 'w-md', 'w-xs'];
    var html = '';
    for (var i = 0; i < count; i++) {
        html += '<tr class="skeleton-row">';
        for (var c = 0; c < cols; c++) {
            html += '<td><span class="skeleton-cell ' + widths[c % widths.length] + '"></span></td>';
        }
        html += '</tr>';
    }
    return html;
}

/* ============================================================
   TTL CACHE — evita requests duplicados al dashboard
   ============================================================ */
var _qCache = Object.create(null);

function _cGet(key) {
    var e = _qCache[key];
    if (!e) return null;
    if (Date.now() - e.ts > e.ttl) { delete _qCache[key]; return null; }
    return e.v;
}
function _cSet(key, value, ttlMs) {
    _qCache[key] = { v: value, ts: Date.now(), ttl: ttlMs || 60000 };
}
function _cDel(prefix) {
    Object.keys(_qCache).forEach(function(k) {
        if (!prefix || k.indexOf(prefix) === 0) delete _qCache[k];
    });
}

// Wrappers con cache de 60s para queries costosas del dashboard
var _db_getStats_orig = db_getStats;
db_getStats = async function(vendedor, desde, hasta, almacen) {
    var key = 'stats\x01' + (vendedor || '') + '\x01' + (desde || '') + '\x01' + (hasta || '') + '\x01' + (almacen || '');
    var hit = _cGet(key);
    if (hit !== null) return hit;
    var result = await _db_getStats_orig(vendedor, desde, hasta, almacen);
    _cSet(key, result, 60000);
    return result;
};

var _db_getChartData_orig = db_getChartData;
db_getChartData = async function(desde, hasta, almacen) {
    var key = 'chart\x01' + (desde || '') + '\x01' + (hasta || '') + '\x01' + (almacen || '');
    var hit = _cGet(key);
    if (hit !== null) return hit;
    var result = await _db_getChartData_orig(desde, hasta, almacen);
    _cSet(key, result, 60000);
    return result;
};

// Invalidar cache al modificar o importar items
var _db_updateItem_orig = db_updateItem;
db_updateItem = async function(id, data) {
    var result = await _db_updateItem_orig(id, data);
    _cDel('stats');
    _cDel('chart');
    return result;
};

var _db_importItems_orig = db_importItems;
db_importItems = async function(items) {
    var result = await _db_importItems_orig(items);
    _cDel();
    return result;
};

// ── Exportar Excel — Dashboard Gestión de Pedidos Recuperados ─────────────
async function exportarExcelDashboard() {
    var SVG_DOWN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
    var btn = document.getElementById('btnExportarExcel');
    if (btn) { btn.disabled = true; btn.innerHTML = SVG_DOWN + ' Generando...'; }
    try {
        // ExcelJS soporta colores/estilos (SheetJS CE no lo hace)
        if (typeof ExcelJS === 'undefined') {
            await new Promise(function(resolve, reject) {
                var s = document.createElement('script');
                s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
                s.onload = resolve;
                s.onerror = function() { reject(new Error('No se pudo cargar la librería. Verificá tu conexión.')); };
                document.head.appendChild(s);
            });
        }

        var dashState = getDashFilterState();
        var desde = dashState.desde ? dashState.desde + 'T00:00:00' : '';
        var hasta  = dashState.hasta  ? dashState.hasta  + 'T23:59:59' : '';

        // Cada estado lleva su color de encabezado y su tono claro para filas alternas
        var ESTADOS_EXPORT = [
            { key: 'pendiente',     label: 'Pendientes',     argb: 'FFFEF3C7', textArgb: 'FF92400E', light: 'FFFEF9C3' },
            { key: 'facturado',     label: 'Facturados',     argb: 'FFD1FAE5', textArgb: 'FF065F46', light: 'FFD1FAE5' },
            { key: 'contabilizado', label: 'Contabilizados', argb: 'FFE0E7FF', textArgb: 'FF3730A3', light: 'FFE0E7FF' },
            { key: 'no_recuperado', label: 'No Recuperados', argb: 'FFFEE2E2', textArgb: 'FF991B1B', light: 'FFFEE2E2' },
        ];

        var COLS = [
            { key: 'fecha_carga',      header: 'Fecha Carga',      type: 'date',   width: 14 },
            { key: 'doc_vtas',         header: 'Doc. Ventas',       type: 'text',   width: 16 },
            { key: 'material',         header: 'Material',          type: 'text',   width: 16 },
            { key: 'denominacion',     header: 'Denominación',      type: 'text',   width: 32 },
            { key: 'nombre',           header: 'Cliente',           type: 'text',   width: 30 },
            { key: 'solic',            header: 'Solic.',            type: 'text',   width: 14 },
            { key: 'vendedor_externo', header: 'Vendedor Externo',  type: 'text',   width: 22 },
            { key: 'vendedor_interno', header: 'Vendedor Interno',  type: 'text',   width: 22 },
            { key: 'almacen',          header: 'Almacén',           type: 'text',   width: 14 },
            { key: 'cantidad_pedido',  header: 'Cant. Pedido',      type: 'number', width: 14 },
            { key: 'cantidad_recibida', header: 'Cant. Recibida',   type: 'number', width: 14 },
            { key: 'cant_fact',        header: 'Cant. Fact.',       type: 'number', width: 14 },
            { key: 'total_importe',    header: 'Total Importe',     type: 'money',  width: 20 },
            { key: 'motiv_rech',       header: 'Motivo Rechazo',    type: 'text',   width: 24 },
            { key: 'estado',           header: 'Estado',            type: 'text',   width: 18 },
        ];

        // Helpers de estilo ExcelJS
        function fill(argb)    { return { type: 'pattern', pattern: 'solid', fgColor: { argb: argb } }; }
        function fnt(bold, sz, argb) { return { bold: !!bold, size: sz || 10, color: { argb: argb || 'FF1E293B' }, name: 'Calibri' }; }
        function aln(h, v)     { return { horizontal: h || 'left', vertical: v || 'middle', wrapText: false }; }
        function brd(argb)     { var s = { style: 'thin', color: { argb: argb || 'FFE2E8F0' } }; return { top: s, bottom: s, left: s, right: s }; }

        var results = await Promise.all(ESTADOS_EXPORT.map(function(e) {
            return db_getItems({ estado: e.key, limit: 0, fecha_desde: desde, fecha_hasta: hasta, almacen: _dashAlmacen || undefined });
        }));

        var wb  = new ExcelJS.Workbook();
        wb.creator  = 'ALAS Logística';
        wb.created  = new Date();
        var now = new Date();

        var periodoStr = dashState.desde && dashState.hasta
            ? dashState.desde.split('-').reverse().join('/') + ' — ' + dashState.hasta.split('-').reverse().join('/')
            : 'Todos los períodos';
        var nowStr = now.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

        // ── Hoja 1: Resumen ───────────────────────────────────────────────
        var wsR = wb.addWorksheet('Resumen');
        wsR.columns = [{ width: 26 }, { width: 20 }, { width: 26 }];

        // Título
        wsR.mergeCells('A1:C1');
        var tc = wsR.getCell('A1');
        tc.value = 'ALAS Logística — Reporte de Pedidos Recuperados';
        tc.fill = fill('FF0F172A');
        tc.font = fnt(true, 13, 'FFFFFFFF');
        tc.alignment = aln('center', 'middle');
        wsR.getRow(1).height = 34;

        // Período y Generado
        [['Período:', periodoStr], ['Generado:', nowStr]].forEach(function(pair, i) {
            var r = i + 2;
            wsR.getRow(r).height = 20;
            wsR.getCell('A' + r).value = pair[0];
            wsR.getCell('A' + r).font  = fnt(true, 10, 'FF475569');
            wsR.mergeCells('B' + r + ':C' + r);
            wsR.getCell('B' + r).value = pair[1];
            wsR.getCell('B' + r).font  = fnt(false, 10, 'FF1E293B');
        });

        wsR.getRow(4).height = 6;

        // Encabezados tabla resumen
        wsR.getRow(5).height = 24;
        ['Estado', 'Cantidad de Items', 'Total Importe (Gs.)'].forEach(function(h, ci) {
            var c = wsR.getRow(5).getCell(ci + 1);
            c.value = h; c.fill = fill('FF334155');
            c.font = fnt(true, 10, 'FFFFFFFF');
            c.alignment = aln(ci > 0 ? 'right' : 'left', 'middle');
            c.border = brd('FF1E293B');
        });

        // Filas de estado
        var totItems = 0, totMonto = 0;
        ESTADOS_EXPORT.forEach(function(e, idx) {
            var items = results[idx].data || [];
            var monto = items.reduce(function(a, r) { return a + (Number(r.total_importe) || 0); }, 0);
            totItems += items.length; totMonto += monto;
            var row = wsR.getRow(6 + idx);
            row.height = 22;
            [e.label, items.length, monto].forEach(function(val, ci) {
                var c = row.getCell(ci + 1);
                c.value = val; c.fill = fill(e.light);
                c.font = fnt(false, 10, 'FF1E293B');
                c.alignment = aln(ci > 0 ? 'right' : 'left', 'middle');
                c.border = brd('FFE2E8F0');
                if (ci > 0) c.numFmt = '#,##0';
            });
        });

        // Fila TOTAL
        wsR.getRow(10).height = 26;
        ['TOTAL', totItems, totMonto].forEach(function(val, ci) {
            var c = wsR.getRow(10).getCell(ci + 1);
            c.value = val; c.fill = fill('FF1E293B');
            c.font = fnt(true, 10, 'FFFFFFFF');
            c.alignment = aln(ci > 0 ? 'right' : 'left', 'middle');
            c.border = brd('FF0F172A');
            if (ci > 0) c.numFmt = '#,##0';
        });

        // ── Hoja 2: Por Vendedor ──────────────────────────────────────────
        var venMap = {};
        ESTADOS_EXPORT.forEach(function(e, idx) {
            (results[idx].data || []).forEach(function(item) {
                var ven = ((item.vendedor_externo || '').trim()) || 'Sin Vendedor';
                if (!venMap[ven]) venMap[ven] = {};
                if (!venMap[ven][e.key]) venMap[ven][e.key] = { items: 0, monto: 0 };
                venMap[ven][e.key].items++;
                venMap[ven][e.key].monto += Number(item.total_importe) || 0;
            });
        });
        // Ordenar por total importe descendente
        var venList = Object.keys(venMap).sort(function(a, b) {
            var tA = ESTADOS_EXPORT.reduce(function(s, e) { return s + ((venMap[a][e.key] || {}).monto || 0); }, 0);
            var tB = ESTADOS_EXPORT.reduce(function(s, e) { return s + ((venMap[b][e.key] || {}).monto || 0); }, 0);
            return tB - tA;
        });

        var wsV = wb.addWorksheet('Por Vendedor');
        // Columnas: Vendedor | (Items+Importe) x4 estados | Total Items | Total Importe
        wsV.columns = [
            { width: 28 },
            { width: 10 }, { width: 20 }, // Pendientes
            { width: 10 }, { width: 20 }, // Facturados
            { width: 10 }, { width: 20 }, // Contabilizados
            { width: 10 }, { width: 20 }, // No Recuperados
            { width: 10 }, { width: 20 }, // TOTAL
        ];

        // Fila 1: Título completo
        wsV.mergeCells('A1:K1');
        var vtc = wsV.getCell('A1');
        vtc.value = 'Resumen por Vendedor — ' + periodoStr;
        vtc.fill = fill('FF0F172A'); vtc.font = fnt(true, 12, 'FFFFFFFF');
        vtc.alignment = aln('center', 'middle'); wsV.getRow(1).height = 30;

        // Fila 2: Encabezados de estado (merged por par de columnas)
        wsV.getRow(2).height = 22;
        wsV.mergeCells('A2:A3');
        var vhA = wsV.getCell('A2');
        vhA.value = 'Vendedor'; vhA.fill = fill('FF334155');
        vhA.font = fnt(true, 10, 'FFFFFFFF');
        vhA.alignment = aln('left', 'middle'); vhA.border = brd('FF1E293B');

        var ECOLS = [
            { label: 'Pendientes',     argb: 'FFFEF3C7', textArgb: 'FF92400E', c1: 'B', c2: 'C' },
            { label: 'Facturados',     argb: 'FFD1FAE5', textArgb: 'FF065F46', c1: 'D', c2: 'E' },
            { label: 'Contabilizados', argb: 'FFE0E7FF', textArgb: 'FF3730A3', c1: 'F', c2: 'G' },
            { label: 'No Recuperados', argb: 'FFFEE2E2', textArgb: 'FF991B1B', c1: 'H', c2: 'I' },
            { label: 'TOTAL',          argb: 'FFF1F5F9', textArgb: 'FF475569', c1: 'J', c2: 'K' },
        ];
        ECOLS.forEach(function(ec) {
            wsV.mergeCells(ec.c1 + '2:' + ec.c2 + '2');
            var c = wsV.getCell(ec.c1 + '2');
            c.value = ec.label; c.fill = fill(ec.argb);
            c.font = fnt(true, 10, ec.textArgb);
            c.alignment = aln('center', 'middle'); c.border = brd('FFE2E8F0');
        });

        // Fila 3: Sub-encabezados Items / Importe (Gs.)
        wsV.getRow(3).height = 20;
        var subCols   = ['B','C','D','E','F','G','H','I','J','K'];
        var subArgbs  = ['FFFEF3C7','FFFEF3C7','FFD1FAE5','FFD1FAE5','FFE0E7FF','FFE0E7FF','FFFEE2E2','FFFEE2E2','FFF1F5F9','FFF1F5F9'];
        var subTexts  = ['FF92400E','FF92400E','FF065F46','FF065F46','FF3730A3','FF3730A3','FF991B1B','FF991B1B','FF475569','FF475569'];
        var subLabels = ['Items','Importe (Gs.)','Items','Importe (Gs.)','Items','Importe (Gs.)','Items','Importe (Gs.)','Items','Importe (Gs.)'];
        subCols.forEach(function(col, ci) {
            var c = wsV.getCell(col + '3');
            c.value = subLabels[ci]; c.fill = fill(subArgbs[ci]);
            c.font = fnt(false, 9, subTexts[ci]);
            c.alignment = aln('center', 'middle'); c.border = brd('FFE2E8F0');
        });

        // Acumuladores para fila TOTAL
        var totByE = {}; var grandItems = 0, grandMonto = 0;
        ESTADOS_EXPORT.forEach(function(e) { totByE[e.key] = { items: 0, monto: 0 }; });

        // Filas de datos por vendedor
        venList.forEach(function(ven, vi) {
            var row = wsV.getRow(vi + 4);
            row.height = 18;
            var rf = vi % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';

            var cv = row.getCell(1);
            cv.value = ven; cv.fill = fill(rf);
            cv.font = fnt(false, 10, 'FF1E293B');
            cv.alignment = aln('left', 'middle'); cv.border = brd('FFE2E8F0');

            var rowItems = 0, rowMonto = 0;
            ESTADOS_EXPORT.forEach(function(e, ei) {
                var d = venMap[ven][e.key] || { items: 0, monto: 0 };
                rowItems += d.items; rowMonto += d.monto;
                totByE[e.key].items += d.items; totByE[e.key].monto += d.monto;
                var cI = row.getCell(2 + ei * 2), cM = row.getCell(3 + ei * 2);
                cI.value = d.items; cI.numFmt = '#,##0';
                cM.value = d.monto; cM.numFmt = '#,##0';
                [cI, cM].forEach(function(c) {
                    c.fill = fill(rf); c.font = fnt(false, 10, 'FF1E293B');
                    c.alignment = aln('right', 'middle'); c.border = brd('FFE2E8F0');
                });
            });
            grandItems += rowItems; grandMonto += rowMonto;
            var cTI = row.getCell(10), cTM = row.getCell(11);
            cTI.value = rowItems; cTI.numFmt = '#,##0';
            cTM.value = rowMonto; cTM.numFmt = '#,##0';
            [cTI, cTM].forEach(function(c) {
                c.fill = fill(rf); c.font = fnt(true, 10, 'FF1E293B');
                c.alignment = aln('right', 'middle'); c.border = brd('FFE2E8F0');
            });
        });

        // Fila TOTAL final
        var vTot = wsV.getRow(venList.length + 4);
        vTot.height = 26;
        var cvt = vTot.getCell(1);
        cvt.value = 'TOTAL'; cvt.fill = fill('FF1E293B');
        cvt.font = fnt(true, 10, 'FFFFFFFF');
        cvt.alignment = aln('left', 'middle'); cvt.border = brd('FF0F172A');
        ESTADOS_EXPORT.forEach(function(e, ei) {
            var cI = vTot.getCell(2 + ei * 2), cM = vTot.getCell(3 + ei * 2);
            cI.value = totByE[e.key].items; cI.numFmt = '#,##0';
            cM.value = totByE[e.key].monto; cM.numFmt = '#,##0';
            [cI, cM].forEach(function(c) {
                c.fill = fill('FF1E293B'); c.font = fnt(true, 10, 'FFFFFFFF');
                c.alignment = aln('right', 'middle'); c.border = brd('FF0F172A');
            });
        });
        var cvtI = vTot.getCell(10), cvtM = vTot.getCell(11);
        cvtI.value = grandItems; cvtI.numFmt = '#,##0';
        cvtM.value = grandMonto; cvtM.numFmt = '#,##0';
        [cvtI, cvtM].forEach(function(c) {
            c.fill = fill('FF1E293B'); c.font = fnt(true, 10, 'FFFFFFFF');
            c.alignment = aln('right', 'middle'); c.border = brd('FF0F172A');
        });

        // Freeze las 3 filas de encabezado
        wsV.views = [{ state: 'frozen', ySplit: 3, topLeftCell: 'A4', activePane: 'bottomLeft' }];

        // ── Hojas por estado ──────────────────────────────────────────────
        ESTADOS_EXPORT.forEach(function(e, idx) {
            var items = results[idx].data || [];
            var ws = wb.addWorksheet(e.label);
            ws.columns = COLS.map(function(c) { return { width: c.width }; });

            // Encabezado coloreado
            var hdr = ws.getRow(1);
            hdr.height = 26;
            COLS.forEach(function(c, ci) {
                var cell = hdr.getCell(ci + 1);
                cell.value = c.header;
                cell.fill = fill(e.argb);
                cell.font = fnt(true, 10, e.textArgb || 'FF1E293B');
                cell.alignment = aln(c.type === 'money' || c.type === 'number' ? 'right' : 'left', 'middle');
                cell.border = brd('FFE2E8F0');
            });

            // Filas de datos con colores alternados blanco / tono suave del estado
            items.forEach(function(item, ri) {
                var row = ws.getRow(ri + 2);
                row.height = 18;
                var rowFill = ri % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';
                COLS.forEach(function(c, ci) {
                    var cell = row.getCell(ci + 1);
                    var v = item[c.key];
                    if (c.type === 'date') {
                        if (v) {
                            var d = new Date(v);
                            cell.value = isNaN(d.getTime()) ? (v || '') : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
                            cell.numFmt = 'dd/mm/yyyy';
                        }
                    } else if (c.type === 'money' || c.type === 'number') {
                        var n = Number(v);
                        cell.value = isNaN(n) ? '' : n;
                        cell.numFmt = '#,##0';
                        cell.alignment = aln('right', 'middle');
                    } else {
                        cell.value = v != null ? String(v) : '';
                    }
                    cell.fill = fill(rowFill);
                    cell.font = fnt(false, 10, 'FF1E293B');
                    cell.border = brd('FFE2E8F0');
                    if (!cell.alignment) cell.alignment = aln('left', 'middle');
                });
            });

            // Freeze + autofilter
            ws.views = [{ state: 'frozen', ySplit: 1, topLeftCell: 'A2', activePane: 'bottomLeft' }];
            ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLS.length } };
        });

        // ── Hojas Sin Stock / Con Stock agrupadas por vendedor ───────────
        // Helper: índice 1-based → letra de columna Excel
        function xlCol(n) {
            var r = '';
            while (n > 0) { var m = (n - 1) % 26; r = String.fromCharCode(65 + m) + r; n = Math.floor((n - 1) / 26); }
            return r;
        }

        // FIX #3 — Paso 1: traer items primero
        var sup = getSupabase();
        var itemFetch = await Promise.all([
            db_getItems({ estado: 'sin_stock', limit: 0, fecha_desde: desde, fecha_hasta: hasta }),
            db_getItems({ estado: 'pendiente', limit: 0, fecha_desde: desde, fecha_hasta: hasta }),
        ]);
        var marcadosSinStock = itemFetch[0].data || [];
        var pendienteItems   = itemFetch[1].data || [];

        // FIX #3 — Paso 2: recolectar materiales únicos (con .trim() igual que renderItemsView)
        // y traer stock solo para esos materiales en batches de 500
        var matsSet = {}, matsArr = [];
        marcadosSinStock.concat(pendienteItems).forEach(function(item) {
            var m = String(item.material || '').trim();
            if (m && !matsSet[m]) { matsSet[m] = true; matsArr.push(m); }
        });

        var stockMap = {};
        for (var _smi = 0; _smi < matsArr.length; _smi += 500) {
            var _batch = matsArr.slice(_smi, _smi + 500);
            var _sr = await sup.from('stock').select('material, almacen, cantidad').in('material', _batch);
            (_sr.data || []).forEach(function(s) {
                var skey = String(s.material || '').trim();
                if (!stockMap[skey]) stockMap[skey] = {};
                stockMap[skey][s.almacen] = Number(s.cantidad) || 0;
            });
        }

        // FIX #2 — enrichStock usa material con .trim() como clave
        // prioriza stock table actual, fallback a valor guardado en el item
        function enrichStock(item) {
            var mat = String(item.material || '').trim();
            var ms  = stockMap[mat] || {};
            var ldal = ms['LDAL'] != null ? ms['LDAL'] : (Number(item.stock_ldal) || 0);
            var ldfa = ms['LDFA'] != null ? ms['LDFA'] : (Number(item.stock_ldfa) || 0);
            var ldlq = ms['LDLQ'] != null ? ms['LDLQ'] : (Number(item.stock_ldlq) || 0);
            var lftd = ms['LFTD'] != null ? ms['LFTD'] : (Number(item.stock_lftd) || 0);
            return { ldal: ldal, ldfa: ldfa, ldlq: ldlq, lftd: lftd, total: ldal + ldfa + ldlq + lftd };
        }

        // Sin Stock: stock total = 0 (sin ninguna unidad disponible)
        var sinStockItems = marcadosSinStock.concat(pendienteItems).filter(function(item) {
            return enrichStock(item).total <= 0;
        });

        // Con Stock: tiene al menos 1 unidad (incluye parciales)
        // Filas con stock < pedido se resaltan en rojo suave en el render
        var conStockItems = marcadosSinStock.concat(pendienteItems).filter(function(item) {
            return enrichStock(item).total > 0;
        });

        var CFG_SHEETS = [
            { name: 'Sin Stock', items: sinStockItems, hdrBg: 'FFFEE2E2', hdrText: 'FF991B1B', showFaltante: true  },
            { name: 'Con Stock', items: conStockItems, hdrBg: 'FFD1FAE5', hdrText: 'FF065F46', showFaltante: true  },
        ];
        CFG_SHEETS.forEach(function(cfg) {

            var SCOLS = [
                { key: 'fecha_carga',  header: 'Fecha Carga',     type: 'date',   width: 14 },
                { key: 'doc_vtas',     header: 'Doc. Ventas',      type: 'text',   width: 16 },
                { key: 'material',     header: 'Material',         type: 'text',   width: 16 },
                { key: 'denominacion', header: 'Denominación',     type: 'text',   width: 32 },
                { key: 'nombre',       header: 'Cliente',          type: 'text',   width: 28 },
                { key: 'solic',        header: 'Solic.',           type: 'text',   width: 14 },
                { key: 'cantidad_pedido', header: 'Cant. Pedido',  type: 'number', width: 13 },
                { key: '__stock__',       header: 'Stock Total',   type: 'number', width: 12 },
                { key: '__ldal__',        header: 'LDAL',          type: 'number', width: 10 },
                { key: '__ldfa__',        header: 'LDFA',          type: 'number', width: 10 },
                { key: '__ldlq__',        header: 'LDLQ',          type: 'number', width: 10 },
                { key: '__lftd__',        header: 'LFTD',          type: 'number', width: 10 },
            ];
            if (cfg.showFaltante) SCOLS.push({ key: '__faltante__', header: 'Faltante', type: 'number', width: 14 });
            SCOLS.push({ key: 'total_importe', header: 'Total Importe', type: 'money', width: 20 });

            var NC = SCOLS.length;
            var lastColLtr = xlCol(NC);
            var ws = wb.addWorksheet(cfg.name);
            ws.columns = SCOLS.map(function(c) { return { width: c.width }; });
            var ri = 1;

            // Fila 1: Título (slate oscuro, minimalista)
            ws.mergeCells('A1:' + lastColLtr + '1');
            var tcell = ws.getCell('A1');
            tcell.value = cfg.name + ' — ' + periodoStr;
            tcell.fill = fill('FF1E293B'); tcell.font = fnt(true, 12, 'FFFFFFFF');
            tcell.alignment = aln('center', 'middle'); ws.getRow(1).height = 28;

            // Fila 2: Encabezados de columna (suaves)
            var hRow = ws.getRow(2); hRow.height = 20;
            SCOLS.forEach(function(c, ci) {
                var cell = hRow.getCell(ci + 1);
                cell.value = c.header;
                cell.fill = fill('FFF1F5F9'); cell.font = fnt(true, 10, 'FF475569');
                cell.alignment = aln(c.type === 'money' || c.type === 'number' ? 'right' : 'left', 'middle');
                cell.border = brd('FFE2E8F0');
            });
            ri = 3;

            // Freeze: título + encabezados siempre visibles al scrollear
            ws.views = [{ state: 'frozen', ySplit: 2, topLeftCell: 'A3', activePane: 'bottomLeft' }];

            // Agrupar por vendedor, ordenar mayor importe total primero
            var vGroups = {};
            cfg.items.forEach(function(item) {
                var v = (String(item.vendedor_externo || '').trim()) || 'Sin Vendedor';
                if (!vGroups[v]) vGroups[v] = [];
                vGroups[v].push(item);
            });
            var vNames = Object.keys(vGroups).sort(function(a, b) {
                var mA = vGroups[a].reduce(function(s, i) { return s + (Number(i.total_importe) || 0); }, 0);
                var mB = vGroups[b].reduce(function(s, i) { return s + (Number(i.total_importe) || 0); }, 0);
                return mB - mA;
            });

            var gItems = 0, gMonto = 0;

            vNames.forEach(function(ven) {
                var vitems = vGroups[ven];
                var vMonto = vitems.reduce(function(s, i) { return s + (Number(i.total_importe) || 0); }, 0);
                gItems += vitems.length; gMonto += vMonto;

                // Header vendedor: fondo suave, texto en color del estado
                ws.mergeCells(ri, 1, ri, NC);
                var vh = ws.getCell(ri, 1);
                vh.value = ven + '   ·   ' + vitems.length + ' items   ·   Gs. ' + vMonto.toLocaleString('es-PY');
                vh.fill = fill(cfg.hdrBg); vh.font = fnt(true, 10, cfg.hdrText);
                vh.alignment = aln('left', 'middle'); ws.getRow(ri).height = 20; ri++;

                // Filas de items
                vitems.forEach(function(item, idx) {
                    var dRow = ws.getRow(ri); dRow.height = 18;
                    var sk  = enrichStock(item);
                    var st  = sk.total;
                    var ped = Number(item.cantidad_pedido) || 0;
                    // Rojo suave si tiene stock pero no alcanza para cubrir el pedido
                    var rf = (st > 0 && st < ped) ? 'FFFEF2F2' : (idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC');

                    SCOLS.forEach(function(c, ci) {
                        var cell = dRow.getCell(ci + 1);
                        if (c.key === '__stock__') {
                            cell.value = st; cell.numFmt = '#,##0';
                            cell.alignment = aln('right', 'middle');
                        } else if (c.key === '__ldal__') {
                            cell.value = sk.ldal; cell.numFmt = '#,##0';
                            cell.alignment = aln('right', 'middle');
                        } else if (c.key === '__ldfa__') {
                            cell.value = sk.ldfa; cell.numFmt = '#,##0';
                            cell.alignment = aln('right', 'middle');
                        } else if (c.key === '__ldlq__') {
                            cell.value = sk.ldlq; cell.numFmt = '#,##0';
                            cell.alignment = aln('right', 'middle');
                        } else if (c.key === '__lftd__') {
                            cell.value = sk.lftd; cell.numFmt = '#,##0';
                            cell.alignment = aln('right', 'middle');
                        } else if (c.key === '__faltante__') {
                            var falt = Math.max(0, ped - st);
                            cell.value = falt; cell.numFmt = '#,##0';
                            cell.alignment = aln('right', 'middle');
                            if (falt > 0) { cell.font = fnt(false, 10, 'FF991B1B'); }
                        } else if (c.type === 'date') {
                            if (item[c.key]) {
                                var d = new Date(item[c.key]);
                                cell.value = isNaN(d.getTime()) ? '' : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
                                cell.numFmt = 'dd/mm/yyyy';
                            }
                        } else if (c.type === 'money' || c.type === 'number') {
                            var n = Number(item[c.key]);
                            cell.value = isNaN(n) ? 0 : n;
                            cell.numFmt = '#,##0'; cell.alignment = aln('right', 'middle');
                        } else {
                            cell.value = item[c.key] != null ? String(item[c.key]) : '';
                            cell.alignment = aln('left', 'middle');
                        }
                        cell.fill = fill(rf);
                        if (!cell.font) cell.font = fnt(false, 10, 'FF1E293B');
                        cell.border = brd('FFE2E8F0');
                    });
                    ri++;
                });

                // Separador entre vendedores
                ws.getRow(ri).height = 4; ri++;
            });

            // Sin datos para el período
            if (vNames.length === 0) {
                ws.mergeCells(ri, 1, ri, NC);
                var nd = ws.getCell(ri, 1);
                nd.value = 'Sin datos para el período seleccionado';
                nd.font = fnt(false, 10, 'FF94A3B8'); nd.alignment = aln('center', 'middle');
                ws.getRow(ri).height = 40; ri++;
            }

            // Total general (slate medio, suave)
            ws.mergeCells(ri, 1, ri, NC - 1);
            var totCell = ws.getCell(ri, 1);
            totCell.value = 'TOTAL GENERAL — ' + gItems + ' items';
            totCell.fill = fill('FF475569'); totCell.font = fnt(true, 10, 'FFFFFFFF');
            totCell.alignment = aln('left', 'middle'); totCell.border = brd('FF334155');
            ws.getRow(ri).height = 24;
            var totMonto = ws.getCell(ri, NC);
            totMonto.value = gMonto; totMonto.numFmt = '#,##0';
            totMonto.fill = fill('FF475569'); totMonto.font = fnt(true, 10, 'FFFFFFFF');
            totMonto.alignment = aln('right', 'middle'); totMonto.border = brd('FF0F172A');
        });

        // ── Descargar ─────────────────────────────────────────────────────
        var buffer = await wb.xlsx.writeBuffer();
        var blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        var url  = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        var fileDateLabel = dashState.desde && dashState.hasta
            ? dashState.desde + '_' + dashState.hasta
            : now.toISOString().slice(0, 10);
        a.download = 'pedidos_recuperados_' + fileDateLabel + '.xlsx';
        document.body.appendChild(a);
        a.click();
        setTimeout(function() { document.body.removeChild(a); URL.revokeObjectURL(url); }, 200);

    } catch (err) {
        alert('Error al exportar: ' + (err.message || 'Error desconocido'));
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = SVG_DOWN + ' Exportar Excel'; }
    }
}
