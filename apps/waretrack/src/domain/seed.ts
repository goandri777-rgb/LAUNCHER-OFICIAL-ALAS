/* Escenarios base configurables + dataset vacío (modo REAL) + dataset DEMO.
 * Las medidas son "unidades de escena", NO medidas reales: se reemplazan cuando existan planos. */
import type { Dataset, Location, Settings, Warehouse, ZoneLayout, WarehouseId, Product, Balance, SalesDoc, SalesItem, CostEntry, Snapshot, Employee, Truck, Forklift, WorkOrder, Transfer, User } from './types';
import { addDays, iso } from './calc';

export const DEFAULT_SETTINGS: Settings = {
  currency: 'PYG', valuation: 'promedio', monthDays: 30.4375,
  criticalDays: 7, highDays: 15, normalDays: 30, targetDays: 45, safetyDays: 7, minHistoryDays: 30,
  categoryOverrides: {},
};

export const WAREHOUSES: Warehouse[] = [
  { id: 'CEN', name: 'Depósito Central', short: 'Central', address: 'Escenario base — completar dirección',
    layout: { building: { w: 74, d: 40, h: 11 }, docks: 6, dockSpan: 53.76, showroom: 1, dockLevel: true, yard: { w: 74, d: 26 }, overview: { x: -48, z: 0 }, style: 'moderno' } },
  { id: 'LSB', name: 'Depósito Luque-Sanber', short: 'Luque-Sanber', address: 'Escenario base — completar dirección',
    layout: { building: { w: 58, d: 34, h: 10 }, docks: 4, dockSpan: 40.32, yard: { w: 58, d: 24 }, overview: { x: 48, z: 4 }, style: 'clasico' } },
];

export const DEFAULT_ZONES: ZoneLayout[] = [
  { id: 'CEN-A', warehouseId: 'CEN', name: 'Sector A · Racks', kind: 'rack', x: -16, z: -7, w: 26, d: 20, racks: 4, positions: 8, levels: 3 },
  { id: 'CEN-B', warehouseId: 'CEN', name: 'Sector B · Racks', kind: 'rack', x: 14, z: -7, w: 26, d: 20, racks: 4, positions: 8, levels: 3 },
  { id: 'CEN-C', warehouseId: 'CEN', name: 'Sector C · Piso', kind: 'piso', x: -16, z: 12, w: 26, d: 9, racks: 2, positions: 6, levels: 1 },
  { id: 'CEN-R', warehouseId: 'CEN', name: 'Recepción / Despacho', kind: 'muelle', x: 14, z: 12, w: 26, d: 9, racks: 1, positions: 6, levels: 1 },
  { id: 'LSB-A', warehouseId: 'LSB', name: 'Sector A · Racks', kind: 'rack', x: -9, z: -5, w: 24, d: 18, racks: 3, positions: 7, levels: 3 },
  { id: 'LSB-P', warehouseId: 'LSB', name: 'Sector P · Piso', kind: 'piso', x: 13, z: -5, w: 14, d: 18, racks: 3, positions: 4, levels: 1 },
  { id: 'LSB-R', warehouseId: 'LSB', name: 'Recepción / Despacho', kind: 'muelle', x: 0, z: 10, w: 38, d: 8, racks: 1, positions: 8, levels: 1 },
];

/** Genera las ubicaciones registradas a partir de la configuración de sectores. Código: SECTOR-RR-PP-N */
export function buildLocations(zones: ZoneLayout[]): Location[] {
  const out: Location[] = [];
  for (const z of zones) for (let r = 1; r <= z.racks; r++) for (let p = 1; p <= z.positions; p++) for (let l = 1; l <= z.levels; l++) {
    const code = `${z.id.split('-')[1]}-${String(r).padStart(2, '0')}-${String(p).padStart(2, '0')}-${l}`;
    out.push({ id: `${z.warehouseId}:${code}`, warehouseId: z.warehouseId, zoneId: z.id, code, rack: r, position: p, level: l });
  }
  return out;
}

const REAL_USERS: User[] = [{ id: 'u-admin', name: 'Administrador ALAS', role: 'admin', warehouses: ['CEN', 'LSB'] }];

export function emptyDataset(): Dataset {
  return {
    mode: 'real', updatedAt: new Date().toISOString(), warehouses: WAREHOUSES, zones: DEFAULT_ZONES, locations: buildLocations(DEFAULT_ZONES),
    categories: [], products: [], costs: [], balances: [], snapshots: [], movements: [], imports: [], salesDocs: [], salesItems: [],
    transfers: [], works: [], employees: [], trucks: [], forklifts: [], users: REAL_USERS, currentUserId: 'u-admin', audit: [], notifications: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

/* ───────── DEMO ───────── */
function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const CATS = ['Ferretería', 'Construcción', 'Eléctricos', 'Pinturas', 'Herramientas', 'Plomería'];
const NAMES: Record<string, string[]> = {
  'Ferretería': ['Tornillo autoperforante 1"', 'Clavo 2½" caja 1 kg', 'Bisagra 3" acero', 'Candado 40 mm', 'Tarugo Nº 8 x100', 'Cerradura de embutir', 'Alambre galvanizado Nº 14', 'Cadena 6 mm x metro'],
  'Construcción': ['Cemento 50 kg', 'Cal hidratada 25 kg', 'Varilla 8 mm x 12 m', 'Malla sima 15x15', 'Ladrillo hueco 6 agujeros', 'Arena lavada m³', 'Teja colonial', 'Membrana asfáltica 4 mm'],
  'Eléctricos': ['Cable 2,5 mm rollo 100 m', 'Tomacorriente doble', 'Llave termomagnética 20 A', 'Lámpara LED 12 W', 'Caño corrugado ¾"', 'Caja de luz rectangular', 'Reflector LED 50 W', 'Disyuntor 40 A'],
  'Pinturas': ['Látex interior 20 L', 'Esmalte sintético 4 L', 'Rodillo 23 cm', 'Pincel 2"', 'Enduido 25 kg', 'Thinner 1 L', 'Impermeabilizante 20 L', 'Fijador sellador 4 L'],
  'Herramientas': ['Taladro percutor 650 W', 'Amoladora 115 mm', 'Martillo carpintero', 'Juego destornilladores x6', 'Nivel 60 cm', 'Cinta métrica 5 m', 'Disco de corte 115 mm', 'Carretilla 90 L'],
  'Plomería': ['Caño PVC 100 mm x 4 m', 'Codo PVC 40 mm', 'Grifería monocomando', 'Tanque de agua 1000 L', 'Llave de paso ½"', 'Sifón flexible', 'Cinta teflón', 'Pegamento PVC 250 cc'],
};

export function demoDataset(today = iso(new Date())): Dataset {
  const R = rng(20261204); const ri = (a: number, b: number) => Math.floor(a + R() * (b - a + 1));
  const ds = emptyDataset(); ds.mode = 'demo';
  ds.categories = CATS.map((n, i) => ({ id: `cat${i + 1}`, name: n }));
  const prods: Product[] = []; let k = 0;
  CATS.forEach((c, ci) => NAMES[c].forEach(n => { k++; prods.push({ id: `p${k}`, code: `ART-${String(k).padStart(3, '0')}`, description: n, categoryId: `cat${ci + 1}`, uom: /m³|metro/.test(n) ? 'm' : 'un', price: null, safetyStock: null, targetDays: null }); }));
  ds.products = prods;

  // Perfil de demanda diaria por depósito + stock actual (escenarios variados para que el análisis muestre todos los estados)
  type Prof = { lam: Record<WarehouseId, number>; stock: Record<WarehouseId, number> };
  const prof: Record<string, Prof> = {};
  prods.forEach((p, i) => {
    const lc = R() < .85 ? ri(1, 18) : 0, ll = R() < .85 ? ri(1, 14) : 0;
    let sc = Math.round(lc * ri(10, 60)), sl = Math.round(ll * ri(8, 50));
    if (i % 9 === 4) sc = Math.round(lc * ri(110, 180));          // sobrestock en Central
    if (i % 11 === 7) sl = Math.round(ll * ri(2, 5));             // crítico en Luque-Sanber
    if (lc === 0) sc = ri(20, 260); if (ll === 0) sl = ri(0, 120); // sin movimiento
    prof[p.id] = { lam: { CEN: lc, LSB: ll }, stock: { CEN: sc, LSB: sl } };
  });
  // Caso del ejemplo: ART-001 — Central sobrestock, Luque-Sanber stock bajo
  prof['p1'] = { lam: { CEN: 10, LSB: 15 }, stock: { CEN: 800, LSB: 50 } };

  // Costos (3 ingresos en el año, ±6 %) — 4 productos SIN costo para mostrar "no valorizado"
  const costs: CostEntry[] = [];
  prods.forEach((p, i) => {
    const base = ri(8, 450) * 1000;
    if (i % 13 !== 12) for (let j = 0; j < 3; j++) costs.push({ productId: p.id, warehouseId: j % 2 ? 'LSB' : 'CEN', date: addDays(today, -300 + j * 120), qty: ri(50, 400), cost: Math.round(base * (0.94 + R() * 0.12)), source: 'demo' });
    p.price = i % 7 === 6 ? null : Math.round(base * 1.38 / 100) * 100;
  });
  ds.costs = costs;
  const costOf = (pid: string) => { const c = costs.filter(x => x.productId === pid); return c.length ? c.reduce((a, x) => a + x.cost * x.qty, 0) / c.reduce((a, x) => a + x.qty, 0) : null; };

  // Ventas de 365 días: 2 documentos por día y depósito, ~1 % devoluciones, algunos anulados
  const docs: SalesDoc[] = [], items: SalesItem[] = []; let dn = 1000;
  for (let d = 364; d >= 0; d--) {
    const date = addDays(today, -d);
    for (const wh of ['CEN', 'LSB'] as WarehouseId[]) for (let part = 0; part < 2; part++) {
      const id = `sd${dn}`; const anul = R() < .006;
      docs.push({ id, number: `${wh === 'CEN' ? '001' : '002'}-001-${String(dn++).padStart(7, '0')}`, date, warehouseId: wh, kind: 'venta', status: anul ? 'anulada' : 'valida', importId: 'demo' });
      prods.forEach((p, i) => {
        if ((i + part) % 2) return; const lam = prof[p.id].lam[wh] * 2; if (!lam) return;
        const q = Math.max(0, Math.round(lam * (0.55 + R() * 0.9) / 2 * (d > 300 && i % 5 === 0 ? 0.4 : 1))); if (!q) return;
        const pr = p.price ?? Math.round((costOf(p.id) ?? 50000) * 1.38); const disc = R() < .1 ? Math.round(q * pr * .05) : 0; const c = costOf(p.id);
        items.push({ docId: id, productId: p.id, code: p.code, qty: q, unitPrice: pr, discount: disc, net: q * pr - disc, cost: c !== null && i % 6 !== 5 ? Math.round(q * c) : null });
      });
    }
    if (d % 37 === 3) {
      const id = `sd${dn}`; const p = prods[ri(0, prods.length - 1)]; const pr = p.price ?? 60000; const q = ri(1, 4); const c = costOf(p.id);
      docs.push({ id, number: `NC-${String(dn++).padStart(7, '0')}`, date, warehouseId: R() < .5 ? 'CEN' : 'LSB', kind: 'devolucion', status: 'valida', importId: 'demo' });
      items.push({ docId: id, productId: p.id, code: p.code, qty: q, unitPrice: pr, discount: 0, net: q * pr, cost: c !== null ? Math.round(q * c) : null });
    }
  }
  ds.salesDocs = docs; ds.salesItems = items;

  // Saldos en ubicaciones registradas (1–3 ubicaciones por producto) + algo pendiente de ubicación
  const balances: Balance[] = []; const used = new Set<string>();
  const locsBy = (wh: WarehouseId) => ds.locations.filter(l => l.warehouseId === wh && !l.zoneId.endsWith('-R'));
  for (const wh of ['CEN', 'LSB'] as WarehouseId[]) {
    const free = locsBy(wh);
    prods.forEach((p, i) => {
      let left = prof[p.id].stock[wh]; if (!left) return;
      if (i % 10 === 3) { const q = Math.ceil(left * .2); balances.push({ id: `b${balances.length}`, warehouseId: wh, productId: p.id, locationId: null, qty: q, reserved: 0, blocked: 0 }); left -= q; }
      const parts = Math.min(ri(1, 3), Math.max(1, Math.ceil(left / 40)));
      for (let j = 0; j < parts && left > 0; j++) {
        let loc = free[ri(0, free.length - 1)]; let g = 0; while (used.has(loc.id) && g++ < 40) loc = free[ri(0, free.length - 1)]; used.add(loc.id);
        const q = j === parts - 1 ? left : Math.ceil(left / (parts - j)); left -= q;
        balances.push({ id: `b${balances.length}`, warehouseId: wh, productId: p.id, locationId: loc.id, qty: q, reserved: i % 8 === 1 && j === 0 ? Math.floor(q * .15) : 0, blocked: i % 17 === 2 && j === 0 ? Math.min(q, 6) : 0 });
      }
    });
  }
  ds.balances = balances;

  // Cortes de inventario mensuales (6 meses) para el inventario promedio
  const snaps: Snapshot[] = [];
  for (let m = 6; m >= 1; m--) for (const wh of ['CEN', 'LSB'] as WarehouseId[]) prods.forEach(p => { const s = prof[p.id].stock[wh]; if (s) snaps.push({ date: addDays(today, -30 * m), warehouseId: wh, productId: p.id, qty: Math.round(s * (0.85 + R() * 0.3)) }); });
  ds.snapshots = snaps;

  // Personal, camiones, autoelevadores (nombres ficticios)
  const NM = ['Carlos Benítez', 'María González', 'Luis Ramírez', 'Ana Duarte', 'Jorge Ortiz', 'Rosa Villalba', 'Diego Martínez', 'Laura Giménez', 'Pedro Acosta', 'Sofía Cabrera', 'Hugo Rojas', 'Elena Báez', 'Raúl Fernández', 'Nidia Cáceres'];
  const RL = ['Encargado de depósito', 'Operador de autoelevador', 'Auxiliar de depósito', 'Controlador', 'Preparador de pedidos', 'Chofer'];
  ds.employees = NM.map<Employee>((n, i) => ({ id: `e${i + 1}`, name: `${n} (demo)`, role: i % 7 === 0 ? RL[0] : RL[1 + (i % 5)], warehouseId: i < 8 ? 'CEN' : 'LSB', team: i % 2 ? 'Turno tarde' : 'Turno mañana', status: i === 11 ? 'licencia' : 'activo' }));
  ds.trucks = [
    { id: 't1', plate: 'AAEX 123', carrier: 'Transporte propio', driver: 'Pedro Acosta (demo)', status: 'en_muelle', warehouseId: 'CEN', dock: 1, operation: 'Carga TR-00001' },
    { id: 't2', plate: 'BCDE 456', carrier: 'Logística Norte', driver: 'Hugo Rojas (demo)', status: 'en_muelle', warehouseId: 'CEN', dock: 3, operation: 'Descarga proveedor' },
    { id: 't3', plate: 'FGHI 789', carrier: 'Transporte propio', driver: 'Raúl Fernández (demo)', status: 'en_ruta', warehouseId: 'CEN', dock: null, operation: 'TR-00002 hacia Luque-Sanber' },
    { id: 't4', plate: 'JKLM 012', carrier: 'Fletes del Este', driver: 'Diego Martínez (demo)', status: 'en_muelle', warehouseId: 'LSB', dock: 2, operation: 'Carga de pedidos' },
    { id: 't5', plate: 'NOPQ 345', carrier: 'Transporte propio', driver: 'Jorge Ortiz (demo)', status: 'disponible', warehouseId: 'LSB', dock: null, operation: '' },
  ] as Truck[];
  ds.forklifts = [
    { id: 'f1', code: 'AE-01', responsibleId: 'e2', status: 'en_uso', warehouseId: 'CEN', zoneId: 'CEN-R', activity: 'Carga TR-00001 en muelle 1' },
    { id: 'f2', code: 'AE-02', responsibleId: 'e3', status: 'en_uso', warehouseId: 'CEN', zoneId: 'CEN-A', activity: 'Reposición sector A' },
    { id: 'f3', code: 'AE-03', responsibleId: null, status: 'mantenimiento', warehouseId: 'CEN', zoneId: 'CEN-C', activity: 'Cambio de batería' },
    { id: 'f4', code: 'AE-04', responsibleId: 'e10', status: 'operativo', warehouseId: 'LSB', zoneId: 'LSB-A', activity: '' },
  ] as Forklift[];

  const W = (n: number, wh: WarehouseId, cat: string, desc: string, zone: string, st: WorkOrder['status'], pr: WorkOrder['priority'], resp: string, asg: string[]): WorkOrder =>
    ({ id: `w${n}`, number: `TA-${String(n).padStart(5, '0')}`, date: today, warehouseId: wh, category: cat, description: desc, zoneId: zone, responsibleId: resp, assignedIds: asg, priority: pr, start: st === 'proceso' || st === 'finalizado' ? '07:30' : null, end: st === 'finalizado' ? '10:15' : null, status: st, notes: '' });
  ds.works = [
    W(1, 'CEN', 'Recepción de mercadería', 'Recepción proveedor de cemento (muelle 3)', 'CEN-R', 'proceso', 'alta', 'e1', ['e4', 'e5']),
    W(2, 'CEN', 'Reposición', 'Reponer pinturas en sector A', 'CEN-A', 'asignado', 'media', 'e1', ['e3']),
    W(3, 'CEN', 'Limpieza', 'Limpieza pasillos sector B', 'CEN-B', 'pendiente', 'baja', 'e1', []),
    W(4, 'CEN', 'Carga de basura', 'Carga de cartón y film en patio', 'CEN-C', 'pendiente', 'media', 'e1', ['e6']),
    W(5, 'CEN', 'Arreglo y mantenimiento', 'Reparar luminaria sector C', 'CEN-C', 'finalizado', 'media', 'e1', ['e7']),
    W(6, 'LSB', 'Control de mercadería', 'Conteo cíclico sector A', 'LSB-A', 'proceso', 'alta', 'e9', ['e10', 'e12']),
    W(7, 'LSB', 'Ordenamiento', 'Ordenar estiba de piso sector P', 'LSB-P', 'asignado', 'media', 'e9', ['e13']),
    W(8, 'LSB', 'Carga de camiones', 'Carga pedidos zona Luque', 'LSB-R', 'proceso', 'urgente', 'e9', ['e11', 'e14']),
  ];

  // Traslados de ejemplo: uno en tránsito (ya descontado del origen), uno pendiente
  const tIn = prods[5].id;
  const tr: Transfer[] = [
    { id: 'tr2', number: 'TR-00002', origin: 'CEN', dest: 'LSB', date: addDays(today, -1), status: 'transito', items: [{ productId: tIn, qty: 40, received: null, damaged: null }], responsible: 'Carlos Benítez (demo)', truckId: 't3', driver: 'Raúl Fernández (demo)', notes: 'Demo', history: [{ status: 'pendiente', date: addDays(today, -1), user: 'demo' }, { status: 'transito', date: today, user: 'demo' }] },
    { id: 'tr1', number: 'TR-00001', origin: 'CEN', dest: 'LSB', date: today, status: 'preparacion', items: [{ productId: 'p1', qty: 120, received: null, damaged: null }], responsible: 'Carlos Benítez (demo)', truckId: 't1', driver: 'Pedro Acosta (demo)', notes: 'Equilibrio de ART-001 (demo)', history: [{ status: 'pendiente', date: today, user: 'demo' }, { status: 'preparacion', date: today, user: 'demo' }] },
  ];
  ds.transfers = tr;

  ds.users = [
    { id: 'u1', name: 'Admin ALAS (demo)', role: 'admin', warehouses: ['CEN', 'LSB'] },
    { id: 'u2', name: 'Gerencia Logística (demo)', role: 'gerencia', warehouses: ['CEN', 'LSB'] },
    { id: 'u3', name: 'Encargado Central (demo)', role: 'encargado', warehouses: ['CEN'] },
    { id: 'u4', name: 'Operador Luque-Sanber (demo)', role: 'operador', warehouses: ['LSB'] },
  ];
  ds.currentUserId = 'u1';
  ds.notifications = [{ id: 'n1', date: new Date().toISOString(), text: 'Modo DEMO: los datos son de ejemplo y no se mezclan con los reales.', read: false }];
  return ds;
}
