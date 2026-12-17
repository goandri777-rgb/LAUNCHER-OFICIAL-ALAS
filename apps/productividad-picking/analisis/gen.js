// gen.js — arma los datos del informe "Por qué no llegamos al 85 %" desde la vista otif_v_pedidos
// Reglas = las de la página por defecto: desde que se crea la entrega, hasta la 1ª entrega al cliente,
// horas hábiles del calendario configurado, "sin cerrar" (salió sin entrega registrada) se toma a tiempo.
const fs = require('fs'), path = require('path');
const C = require(process.argv[2] || path.join(__dirname, '..', 'otif-calc.js'));
const SRC = fs.readFileSync(__filename, 'utf8');
const { cfg, rows: todas } = require(path.join(__dirname, 'rows.json'));
const rows = todas.filter(r => r.fecha_carga && r.fecha_carga < '2026-12');   // enero a noviembre 2026 (diciembre recién empieza)
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const META = 85;
const r1 = x => Math.round(x * 10) / 10, pct = (a, b) => b ? a / b * 100 : null;
const med = a => { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const mk = (o) => C.crear(Object.assign({}, cfg, { medir_desde: 'creacion', sin_cerrar_a_tiempo: true, medir_hasta: 'primera' }, o || {}));
const evaluar = (c) => rows.map(r => c.evaluar(r)).filter(o => o && o.estado === 'evaluado');
const ev = evaluar(mk()), evU = evaluar(mk({ medir_hasta: 'ultima' })), evA = evaluar(mk({ medir_desde: 'carga' }));
const COND = { '01': 'Entrega capital', '14': 'Entrega interior', '08': 'Salón (espera)', '09': 'Retira el cliente', '02': 'Terminal / encomiendas', '26': 'Herrería', '27': 'Zona Chaco', '29': 'Empresas', '10': 'Sin definir', '13': 'Sin definir' };
const meta = [
  { label: 'gen.js', value: SRC, type: 'code', lang: 'javascript' },
  { label: 'Input', value: 'Vista otif_v_pedidos (Supabase del Reporte OTIF), pedidos cargados del 1/1 al 30/11/2026, motor otif-calc.js' },
  { label: 'Reglas', value: 'Desde que se crea la entrega hasta la 1ª entrega al cliente, en horas hábiles; sin cerrar = a tiempo; meta 85 %' }
];
const save = (n, rows) => fs.writeFileSync(path.join(OUT, n + '.json'), JSON.stringify({ rows, meta }));
const okDe = l => l.filter(o => o.ot).length;

// 1) Resumen general
const sup = ev.filter(o => o.supuesto).length, med_ = ev.filter(o => !o.supuesto);
const tardes = ev.filter(o => !o.ot);
const ult3 = ev.filter(o => o.p.fecha_carga >= '2026-09');
save('general', [{
  evaluados: ev.length, a_tiempo: okDe(ev), a_tiempo_pct: r1(pct(okDe(ev), ev.length)),
  tardes: tardes.length, meta_pct: META,
  sin_cerrar: sup, sin_cerrar_pct: r1(pct(sup, ev.length)),
  a_tiempo_medido_pct: r1(pct(okDe(med_), med_.length)),
  a_tiempo_ultima_pct: r1(pct(okDe(evU), evU.length)),
  a_tiempo_desde_carga_pct: r1(pct(okDe(evA), evA.length)),
  sep_nov_pct: r1(pct(okDe(ult3), ult3.length)), sep_nov_faltan: Math.max(0, Math.ceil(META / 100 * ult3.length - okDe(ult3)))
}]);

// 2) Por mes
const grp = (l, f) => { const m = new Map(); l.forEach(o => { const k = f(o); if (!m.has(k)) m.set(k, []); m.get(k).push(o); }); return m; };
const mU = grp(evU, o => o.p.fecha_carga.slice(0, 7));
save('mes', Array.from(grp(ev, o => o.p.fecha_carga.slice(0, 7))).sort((a, b) => a[0] < b[0] ? -1 : 1).map(([k, l]) => {
  const c1 = l.filter(o => o.p.cond_exp === '01'), resto = l.filter(o => o.p.cond_exp !== '01'), m2 = l.filter(o => !o.supuesto);
  return { mes: k, evaluados: l.length, a_tiempo_pct: r1(pct(okDe(l), l.length)), a_tiempo_ultima_pct: r1(pct(okDe(mU.get(k)), mU.get(k).length)),
    a_tiempo_medido_pct: r1(pct(okDe(m2), m2.length)), entrega_capital_pct: r1(pct(okDe(c1), c1.length)), resto_pct: r1(pct(okDe(resto), resto.length)),
    faltan_para_meta: Math.max(0, Math.ceil(META / 100 * l.length - okDe(l))) };
}));

// 3) Por condición de envío
save('condicion', Array.from(grp(ev, o => o.p.cond_exp || '—')).filter(e => e[1].length >= 400).map(([k, l]) => {
  const t = l.length - okDe(l);
  return { cond: k, nombre: COND[k] || 'Sin definir', evaluados: l.length, a_tiempo_pct: r1(pct(okDe(l), l.length)), tardes: t, pct_de_tardes: r1(pct(t, tardes.length)), plazo_dias: med(l.map(o => o.sla)) };
}).sort((a, b) => b.tardes - a.tardes));

// 4) Tramos: mediana a tiempo vs tarde, y en cuántos tardes es el tramo más largo
const okC = ev.filter(o => o.ot && o.ciclo != null), tC = ev.filter(o => !o.ot && o.ciclo != null);
const TR = [['pre', 'Preparación (entrega creada → control)'], ['fac', 'Facturación (control → factura)'], ['tra', 'Espera de salida (factura → sale en transporte)'], ['rep', 'Viaje (sale → llega al cliente)']];
const dom = {}; tC.forEach(o => { let mx = -1, k2 = null; TR.forEach(([k]) => { const v = o.tramos[k]; if (v != null && v > mx) { mx = v; k2 = k; } }); if (k2) dom[k2] = (dom[k2] || 0) + 1; });
save('tramos', TR.map(([k, n]) => ({ tramo: n, mediana_a_tiempo_dias: r1(med(okC.map(o => o.tramos[k]).filter(x => x != null)) || 0), mediana_tarde_dias: r1(med(tC.map(o => o.tramos[k]).filter(x => x != null)) || 0), tardes_donde_es_el_mayor: dom[k] || 0, pct_de_tardes: r1(pct(dom[k] || 0, tC.length)) })));

// 5) Por cuánto se pasan
const cub = [['Hasta medio día', 0, .5], ['Medio a 1 día', .5, 1], ['1 a 2 días', 1, 2], ['2 a 5 días', 2, 5], ['Más de 5 días', 5, Infinity]];
save('exceso', cub.map(([n, a, b]) => { const c = tC.filter(o => { const e = o.ciclo - o.sla; return e > a && e <= b; }).length; return { rango: n, tardes: c, pct_de_tardes: r1(pct(c, tC.length)) }; }));

// 6) Departamentos con más tardes
save('departamento', Array.from(grp(ev, o => o.p.departamento)).filter(e => e[1].length >= 1000).map(([k, l]) => { const t = l.length - okDe(l); return { departamento: k, zona: l[0].p.zona, evaluados: l.length, a_tiempo_pct: r1(pct(okDe(l), l.length)), tardes: t, pct_de_tardes: r1(pct(t, tardes.length)), plazo_dias: med(l.map(o => o.sla)) }; }).sort((a, b) => b.tardes - a.tardes).slice(0, 10));

// 7) Simulaciones: cuánto daría si se corrige una sola cosa
const m0 = k => med(okC.map(o => o.tramos[k]).filter(x => x != null));
const baja = (o, k) => { const m = m0c[k]; return o.ciclo != null && o.tramos[k] != null && o.ciclo - Math.max(0, o.tramos[k] - m) <= o.sla + 1e-9; };
const m0c = { pre: m0('pre'), tra: m0('tra'), rep: m0('rep') };
const resto = ev.filter(o => o.p.cond_exp !== '01'), c01 = ev.filter(o => o.p.cond_exp === '01'), tasaResto = okDe(resto) / resto.length;
const simu = (n, fix) => ({ escenario: n, a_tiempo_pct: r1(pct(ev.filter(o => o.ot || fix(o)).length, ev.length)) });
save('simulaciones', [
  { escenario: 'Hoy', a_tiempo_pct: r1(pct(okDe(ev), ev.length)) },
  simu('La espera de salida de los tardes baja a la habitual de los que llegan a tiempo', o => baja(o, 'tra')),
  { escenario: 'Entrega capital (01) llega al nivel del resto de condiciones', a_tiempo_pct: r1(pct(okDe(resto) + c01.length * tasaResto, ev.length)) },
  simu('La preparación de los tardes baja a la habitual de los que llegan a tiempo', o => baja(o, 'pre')),
  simu('El viaje de los tardes baja al habitual de los que llegan a tiempo', o => baja(o, 'rep')),
  simu('Los que se pasan por medio día o menos llegan a tiempo', o => o.ciclo != null && o.ciclo - o.sla <= .5)
]);
console.log('OK', ev.length, fs.readdirSync(OUT).join(' '));
