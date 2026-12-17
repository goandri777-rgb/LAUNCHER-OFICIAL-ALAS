/* Operaciones que modifican el Dataset. Cada una devuelve un Dataset NUEVO (o lanza un error
 * sin tocar nada): así la operación es atómica — o se aplica completa o no se aplica.
 * Toda operación deja registro en movements y audit. */
import type { Balance, Dataset, Movement, Transfer, TransferItem, TransferStatus, WarehouseId, WorkOrder } from './types';
import { TRANSFER_STATUS } from './types';
import { committedOut, iso, stockOf } from './calc';

let seq = 0;
export const uid = (p: string) => `${p}_${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const nowIso = () => new Date().toISOString();
export const userName = (ds: Dataset) => ds.users.find(u => u.id === ds.currentUserId)?.name || 'Sistema';

export function withAudit(ds: Dataset, action: string, entity: string, detail: string): Dataset {
  return { ...ds, updatedAt: nowIso(), audit: [{ id: uid('aud'), date: nowIso(), user: userName(ds), action, entity, detail }, ...ds.audit].slice(0, 5000) };
}
const mv = (ds: Dataset, m: Omit<Movement, 'id' | 'date' | 'user'>): Movement => ({ id: uid('mov'), date: nowIso(), user: userName(ds), ...m });

/** Descuenta `qty` del stock disponible de un producto en un depósito, recorriendo sus saldos.
 *  Lanza error si no alcanza el disponible (nunca deja saldos negativos). */
export function takeAvailable(balances: Balance[], wh: WarehouseId, productId: string, qty: number): Balance[] {
  const st = stockOf(balances, productId, wh);
  if (qty > st.available) throw new Error(`Stock disponible insuficiente: hay ${st.available} y se piden ${qty}.`);
  let left = qty;
  const out = balances.map(b => ({ ...b }));
  const mine = out.filter(b => b.warehouseId === wh && b.productId === productId).sort((a, b) => (b.qty - b.reserved - b.blocked) - (a.qty - a.reserved - a.blocked));
  for (const b of mine) { if (!left) break; const av = Math.max(0, b.qty - b.reserved - b.blocked); const t = Math.min(av, left); b.qty -= t; left -= t; }
  return out.filter(b => b.qty > 0 || b.reserved > 0 || b.blocked > 0);
}
/** Suma stock en un depósito (por defecto en "pendiente de ubicación"). */
export function addStock(balances: Balance[], wh: WarehouseId, productId: string, qty: number, blocked = 0, locationId: string | null = null): Balance[] {
  const out = balances.map(b => ({ ...b }));
  const b = out.find(x => x.warehouseId === wh && x.productId === productId && x.locationId === locationId);
  if (b) { b.qty += qty; b.blocked += blocked; } else out.push({ id: uid('bal'), warehouseId: wh, productId, locationId, qty, reserved: 0, blocked });
  return out;
}

/* ───────── Traslados ───────── */
export const FLOW: TransferStatus[] = ['pendiente', 'preparacion', 'listo', 'despachado', 'transito', 'recepcion'];

export function createTransfer(ds: Dataset, t: { origin: WarehouseId; dest: WarehouseId; items: { productId: string; qty: number }[]; responsible: string; truckId: string | null; driver: string; notes: string; date?: string }): Dataset {
  if (t.origin === t.dest) throw new Error('El origen y el destino deben ser distintos.');
  const items = t.items.filter(i => i.qty > 0);
  if (!items.length) throw new Error('Agregá al menos un producto con cantidad.');
  for (const i of items) {
    if (!Number.isInteger(i.qty)) throw new Error('Las cantidades deben ser números enteros.');
    const free = stockOf(ds.balances, i.productId, t.origin).available - committedOut(ds, i.productId, t.origin);
    const p = ds.products.find(x => x.id === i.productId);
    if (i.qty > free) throw new Error(`${p?.code ?? i.productId}: se piden ${i.qty} y hay ${Math.max(0, free)} libres en origen.`);
  }
  const n = ds.transfers.length + 1;
  const tr: Transfer = {
    id: uid('trf'), number: `TR-${String(n).padStart(5, '0')}`, origin: t.origin, dest: t.dest, date: t.date || iso(new Date()), status: 'pendiente',
    items: items.map<TransferItem>(i => ({ productId: i.productId, qty: i.qty, received: null, damaged: null })),
    responsible: t.responsible, truckId: t.truckId, driver: t.driver, notes: t.notes, history: [{ status: 'pendiente', date: nowIso(), user: userName(ds) }],
  };
  return withAudit({ ...ds, transfers: [tr, ...ds.transfers] }, 'crear', 'traslado', `${tr.number} ${t.origin}→${t.dest} · ${items.length} productos`);
}

/** Avanza el estado de un traslado. Al pasar a "Despachado" descuenta el stock del origen
 *  (queda en tránsito). La recepción se registra con receiveTransfer. */
export function advanceTransfer(ds: Dataset, id: string, to: TransferStatus): Dataset {
  const t = ds.transfers.find(x => x.id === id); if (!t) throw new Error('Traslado inexistente.');
  const fi = FLOW.indexOf(t.status), ti = FLOW.indexOf(to);
  const dispatched = !['pendiente', 'preparacion', 'listo'].includes(t.status);
  if (['cancelado', 'finalizado'].includes(t.status)) throw new Error('El traslado ya está cerrado.');
  if (to === 'cancelado') { if (dispatched) throw new Error('No se puede cancelar un traslado ya despachado: registrá la recepción con diferencias.'); }
  else if (to === 'finalizado') { if (!['recibido', 'diferencias'].includes(t.status)) throw new Error('Solo se finaliza un traslado recibido.'); }
  else if (ti < 0 || fi < 0 || ti !== fi + 1) throw new Error(`No se puede pasar de "${TRANSFER_STATUS[t.status]}" a "${TRANSFER_STATUS[to]}".`);
  let balances = ds.balances; const movements = [...ds.movements];
  if (to === 'despachado') {
    for (const i of t.items) { balances = takeAvailable(balances, t.origin, i.productId, i.qty); movements.unshift(mv(ds, { type: 'traslado_salida', warehouseId: t.origin, productId: i.productId, qty: -i.qty, ref: t.number })); }
  }
  const nt: Transfer = { ...t, status: to, history: [...t.history, { status: to, date: nowIso(), user: userName(ds) }] };
  return withAudit({ ...ds, balances, movements, transfers: ds.transfers.map(x => (x.id === id ? nt : x)) }, 'estado', 'traslado', `${t.number}: ${TRANSFER_STATUS[t.status]} → ${TRANSFER_STATUS[to]}`);
}

/** Confirma la recepción en destino: lo recibido en buen estado entra como disponible en
 *  "pendiente de ubicación"; lo averiado entra bloqueado. Faltantes/sobrantes quedan registrados. */
export function receiveTransfer(ds: Dataset, id: string, lines: { productId: string; received: number; damaged: number }[], note = ''): Dataset {
  const t = ds.transfers.find(x => x.id === id); if (!t) throw new Error('Traslado inexistente.');
  if (!['transito', 'recepcion', 'despachado'].includes(t.status)) throw new Error('El traslado no está en tránsito ni en recepción.');
  let balances = ds.balances; const movements = [...ds.movements]; let diff = false;
  const items = t.items.map(i => {
    const l = lines.find(x => x.productId === i.productId) || { received: 0, damaged: 0 };
    if (l.received < 0 || l.damaged < 0 || l.damaged > l.received || !Number.isInteger(l.received) || !Number.isInteger(l.damaged)) throw new Error('Cantidades de recepción inválidas.');
    const good = l.received - l.damaged;
    balances = addStock(balances, t.dest, i.productId, good + l.damaged, l.damaged);
    if (good) movements.unshift(mv(ds, { type: 'traslado_entrada', warehouseId: t.dest, productId: i.productId, qty: good, ref: t.number }));
    if (l.damaged) movements.unshift(mv(ds, { type: 'averia', warehouseId: t.dest, productId: i.productId, qty: l.damaged, ref: t.number, note: 'Recibido averiado (bloqueado)' }));
    if (l.received !== i.qty) { diff = true; movements.unshift(mv(ds, { type: 'diferencia', warehouseId: t.dest, productId: i.productId, qty: l.received - i.qty, ref: t.number, note: l.received < i.qty ? 'Faltante' : 'Sobrante' })); }
    if (l.damaged) diff = true;
    return { ...i, received: l.received, damaged: l.damaged };
  });
  const st: TransferStatus = diff ? 'diferencias' : 'recibido';
  const nt: Transfer = { ...t, items, status: st, history: [...t.history, { status: st, date: nowIso(), user: userName(ds), note }] };
  return withAudit({ ...ds, balances, movements, transfers: ds.transfers.map(x => (x.id === id ? nt : x)) }, 'recepcion', 'traslado', `${t.number}: ${diff ? 'recibido con diferencias' : 'recibido completo'}`);
}

/* ───────── Ubicación ───────── */
export function relocate(ds: Dataset, balanceId: string, locationId: string, qty: number): Dataset {
  const b = ds.balances.find(x => x.id === balanceId); if (!b) throw new Error('Saldo inexistente.');
  const loc = ds.locations.find(l => l.id === locationId); if (!loc || loc.warehouseId !== b.warehouseId) throw new Error('Ubicación inválida para este depósito.');
  if (qty <= 0 || qty > b.qty - b.reserved - b.blocked) throw new Error('Cantidad a ubicar inválida.');
  let balances = ds.balances.map(x => (x.id === balanceId ? { ...x, qty: x.qty - qty } : x));
  balances = addStock(balances, b.warehouseId, b.productId, qty, 0, locationId).filter(x => x.qty > 0 || x.reserved || x.blocked);
  const m = mv(ds, { type: 'reubicacion', warehouseId: b.warehouseId, productId: b.productId, qty, ref: loc.code });
  return withAudit({ ...ds, balances, movements: [m, ...ds.movements] }, 'ubicar', 'inventario', `${qty} u. → ${loc.code}`);
}

/* ───────── Trabajos ───────── */
export function saveWork(ds: Dataset, w: Omit<WorkOrder, 'id' | 'number'> & { id?: string }): Dataset {
  if (!w.description.trim()) throw new Error('Escribí una descripción del trabajo.');
  if (w.id) {
    const prev = ds.works.find(x => x.id === w.id)!;
    return withAudit({ ...ds, works: ds.works.map(x => (x.id === w.id ? { ...prev, ...w, id: prev.id, number: prev.number } : x)) }, 'editar', 'trabajo', `${prev.number}: ${w.status}`);
  }
  const nw: WorkOrder = { ...w, id: uid('wrk'), number: `TA-${String(ds.works.length + 1).padStart(5, '0')}` };
  return withAudit({ ...ds, works: [nw, ...ds.works] }, 'crear', 'trabajo', `${nw.number} · ${w.category}`);
}
