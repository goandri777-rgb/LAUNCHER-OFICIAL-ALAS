/* Tareas del Calendario de tareas dentro de Waretrack (23 dic 2026, botón combinado del launcher).
 * Las guarda el Calendario de tareas en la plataforma ALAS; Waretrack las lee con su propio token:
 * alas-api se las presta solo para leer (MODULE_SHARES en services/alas-api/src/lib/sso.js), solo si el
 * usuario tiene permiso sobre los dos módulos y solo de los almacenes que el admin le habilitó.
 *  - Abierto desde el launcher: tareas reales.
 *  - Desarrollo y HTML suelto (sin alas-client.js): tareas de demostración, inventadas y marcadas como tales. */
import { useMemo } from 'react';
import { create } from 'zustand';
import { ERP_SITES, normalize, type ErpSite } from './erpStock';

export type EstadoTarea = 'Pendiente' | 'En curso' | 'Hecho';
export const ESTADOS: EstadoTarea[] = ['Pendiente', 'En curso', 'Hecho'];

export interface Tarea {
  id: number;
  titulo: string;
  descripcion: string | null;
  fecha: string;            // AAAA-MM-DD
  hora: string | null;      // HH:MM (24 h)
  responsable: string | null;
  deposito: string;
  sector?: string | null;   // solo Fábrica
  estado: EstadoTarea;
  usuario?: string | null;
  orden?: number | null;
  created_at?: string;
}

/** Almacén del mapa → nombre del almacén en el Calendario de tareas. */
export const DEPOSITO_DE: Record<ErpSite, string> = {
  CEN: 'Depósito Central',
  LSB: 'Depósito Luque Sanber',
  FAB: 'Fábrica',
};

/** Sectores de Fábrica, los mismos del Calendario de tareas (apps/inventario/src/features/calendario/types.ts). */
export const SECTORES_FABRICA = ['Depósito', 'Fábrica', 'Metalúrgica', 'Reclamos', 'Trabajo nocturno', 'Notas'] as const;
export const SIN_SECTOR = '__sin__';

export interface FiltrosTareas { q: string; estado: 'ALL' | EstadoTarea; responsable: string; sector: string }
export const SIN_FILTROS: FiltrosTareas = { q: '', estado: 'ALL', responsable: 'ALL', sector: 'ALL' };
/** Mismos filtros que el Calendario: búsqueda (título, responsable o anotación), estado, responsable y sector de Fábrica.
 *  `sinEstado` deja afuera el filtro de estado (para contar cuántas hay de cada uno con los demás filtros). */
export function filtrarTareas(rows: Tarea[], f: FiltrosTareas, sinEstado = false): Tarea[] {
  const t = normalize(f.q);
  return rows.filter(x =>
    (sinEstado || f.estado === 'ALL' || x.estado === f.estado)
    && (f.responsable === 'ALL' || (x.responsable ?? '') === f.responsable)
    && (f.sector === 'ALL' || (f.sector === SIN_SECTOR ? !x.sector : x.sector === f.sector))
    && (!t || normalize(`${x.titulo} ${x.responsable ?? ''} ${x.descripcion ?? ''}`).includes(t)));
}

/** demo = no hay plataforma (desarrollo, HTML suelto); sin-permiso = el usuario no tiene el Calendario de tareas. */
export type OrigenTareas = 'plataforma' | 'demo';
export interface ResultadoTareas {
  origen: OrigenTareas;
  rows: Tarea[];
  /** null = salió bien. Con texto, no mostrar "sin tareas": puede haberlas. */
  error: string | null;
  sinPermiso: boolean;
}

const COLS = 'id,titulo,descripcion,fecha,hora,responsable,deposito,sector,estado,usuario,orden,created_at';

/* ── fechas locales (no UTC: a la noche en Paraguay toISOString ya da el día siguiente) ── */
export function isoLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function fechaDe(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function sumarDias(iso: string, n: number): string {
  const d = fechaDe(iso);
  d.setDate(d.getDate() + n);
  return isoLocal(d);
}
/** Los 7 días (lunes a domingo) de la semana que contiene `iso`. */
export function semanaDe(iso: string): string[] {
  const d = fechaDe(iso);
  const lunes = sumarDias(iso, -((d.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));
}

/** Orden del Calendario: por día, después `orden`, después hora (sin hora al final). */
export function ordenar(rows: Tarea[]): Tarea[] {
  return [...rows].sort((a, b) =>
    a.fecha.localeCompare(b.fecha)
    || (a.orden ?? 1e9) - (b.orden ?? 1e9)
    || (a.hora ?? '99:99').localeCompare(b.hora ?? '99:99')
    || a.id - b.id);
}

/* ── plataforma ── */
const alas = () => (typeof window !== 'undefined' ? window.Alas : undefined);
export const hayPlataforma = (): boolean => typeof alas()?.api === 'function';

const ESTADO_OK = new Set<string>(ESTADOS);
function limpiar(r: any): Tarea | null {
  if (!r || typeof r !== 'object' || typeof r.fecha !== 'string' || typeof r.titulo !== 'string') return null;
  return {
    id: Number(r.id),
    titulo: r.titulo,
    descripcion: typeof r.descripcion === 'string' && r.descripcion.trim() ? r.descripcion : null,
    fecha: r.fecha.slice(0, 10),
    hora: typeof r.hora === 'string' && r.hora ? r.hora.slice(0, 5) : null,
    responsable: typeof r.responsable === 'string' && r.responsable ? r.responsable : null,
    deposito: String(r.deposito ?? ''),
    sector: typeof r.sector === 'string' && r.sector ? r.sector : null,
    estado: ESTADO_OK.has(r.estado) ? r.estado : 'Pendiente',
    usuario: r.usuario ?? null,
    orden: typeof r.orden === 'number' ? r.orden : null,
    created_at: r.created_at,
  };
}

/** Tareas entre dos fechas (inclusive); con `deposito`, solo las de ese almacén. */
export async function listTareas(desde: string, hasta: string, deposito?: string): Promise<ResultadoTareas> {
  const a = alas();
  if (!a?.api) {
    const rows = demoTareas().filter(t => t.fecha >= desde && t.fecha <= hasta && (!deposito || t.deposito === deposito));
    return { origen: 'demo', rows: ordenar(rows), error: null, sinPermiso: false };
  }
  const filters: { col: string; op: string; value: unknown }[] = [
    { col: 'fecha', op: 'gte', value: desde },
    { col: 'fecha', op: 'lte', value: hasta },
  ];
  if (deposito) filters.push({ col: 'deposito', op: 'eq', value: deposito });
  try {
    const r = await a.api('/data/calendario/tareas', { method: 'POST', body: { op: 'select', columns: COLS, filters, limit: 1000 } });
    if (r.status === 403) return { origen: 'plataforma', rows: [], error: null, sinPermiso: true };
    if (!r.ok || !r.data?.ok || !Array.isArray(r.data.data)) {
      return { origen: 'plataforma', rows: [], error: r.data?.reason || 'No se pudieron leer las tareas.', sinPermiso: false };
    }
    const rows = (r.data.data as unknown[]).map(limpiar).filter((t): t is Tarea => t !== null);
    return { origen: 'plataforma', rows: ordenar(rows), error: null, sinPermiso: false };
  } catch {
    return { origen: 'plataforma', rows: [], error: 'Sin conexión con el servidor.', sinPermiso: false };
  }
}

/** Almacenes que el usuario puede ver en el Calendario de tareas (los define el admin). */
export async function misAlmacenes(): Promise<string[]> {
  const todos = Object.values(DEPOSITO_DE);
  const a = alas();
  if (!a?.api) return todos;
  try {
    const r = await a.api('/rpc/calendario/mis_almacenes', { method: 'POST', body: { args: {} } });
    const p = r.ok && Array.isArray(r.data?.data?.permitidos) ? (r.data.data.permitidos as string[]) : null;
    if (!p) return r.status === 403 ? [] : todos;
    return todos.filter(d => p.includes(d));
  } catch { return todos; }
}

/** Almacenes con tareas para este usuario (null = todavía no se sabe). Vacío = no tiene el Calendario de tareas:
 *  el modal del almacén muestra solo el stock, como antes. */
let accesoPedido = false;
export const useTareasAcceso = create<{ almacenes: string[] | null; init: () => void }>(set => ({
  almacenes: null,
  init: () => { if (accesoPedido) return; accesoPedido = true; misAlmacenes().then(almacenes => set({ almacenes })); },
}));

/** ¿Puede entrar a este almacén del mapa? (pedido del usuario, 23 dic 2026: con acceso solo a Fábrica ve todo el mapa
 *  pero entra solo a Fábrica). Lo decide el mismo permiso del Panel Admin que el Calendario de tareas.
 *  Sin restricción (los tres), sin saberlo todavía (null) o sin Calendario de tareas ([]): entra a todos.
 *  "Otros almacenes" (fuera del mapa) queda solo para quien no tiene restricción. */
export function almacenBloqueado(almacenes: string[] | null, site: ErpSite | 'OTROS'): boolean {
  if (!almacenes || !almacenes.length || almacenes.length >= Object.keys(DEPOSITO_DE).length) return false;
  return site === 'OTROS' || !almacenes.includes(DEPOSITO_DE[site]);
}
/** Almacenes del mapa que el usuario tiene habilitados; null = sin restricción (los tres, sin saberlo todavía o sin
 *  Calendario de tareas). Stock y Reportes muestran solo estos (24 dic 2026). */
export function sitiosPermitidos(almacenes: string[] | null): ErpSite[] | null {
  if (!almacenes || !almacenes.length || almacenes.length >= Object.keys(DEPOSITO_DE).length) return null;
  return (Object.keys(DEPOSITO_DE) as ErpSite[]).filter(s => almacenes.includes(DEPOSITO_DE[s]));
}
/** ¿Esta fila (código de almacén SAP) se muestra? Con restricción, "otros almacenes" no. */
export const codigoPermitido = (code: string, sitios: ErpSite[] | null): boolean => !sitios || sitios.some(s => ERP_SITES[s].code === code);
export const useSitiosPermitidos = () => { const a = useTareasAcceso(s => s.almacenes); return useMemo(() => sitiosPermitidos(a), [a]); };
/** Las filas de una planilla (stock o rotación) solo de los almacenes habilitados; sin restricción, la misma. */
export function soloPermitidos<T extends { rows: readonly unknown[] }>(snap: T | null, sitios: ErpSite[] | null, code: (r: T['rows'][number]) => string): T | null {
  return snap && sitios ? { ...snap, rows: snap.rows.filter(r => codigoPermitido(code(r), sitios)) } : snap;
}
export const useAlmacenBloqueado = () => {
  const a = useTareasAcceso(s => s.almacenes);
  return (site: ErpSite | 'OTROS') => almacenBloqueado(a, site);
};

/** Contador de cambios de la tabla: si cambia, alguien cargó o editó una tarea. null = no se pudo leer. */
export async function versionTareas(): Promise<number | null> {
  const a = alas();
  if (!a?.api) return null;
  try {
    const r = await a.api('/data/calendario/tareas', { method: 'POST', body: { op: 'version' } });
    const v = r.ok ? r.data?.data?.version : null;
    return typeof v === 'number' ? v : null;
  } catch { return null; }
}

/* ── demostración: inventadas, relativas a la semana actual ── */
const DEMO: [number, string, string | null, string | null, string, EstadoTarea, string | null, string | null][] = [
  // [día desde el lunes, título, descripción, hora, almacén, estado, responsable, sector]
  [0, 'Recepción de contenedor', 'Controlar precintos y cantidad de bultos', '07:30', 'CEN', 'Hecho', 'Responsable A', null],
  [0, 'Conteo cíclico pasillo 3', null, '10:00', 'CEN', 'Hecho', 'Responsable B', null],
  [1, 'Armar pedidos del interior', 'Prioridad: clientes con entrega el miércoles', '08:00', 'CEN', 'En curso', 'Responsable C', null],
  [1, 'Revisión de montacargas', null, '14:00', 'LSB', 'Pendiente', 'Responsable D', null],
  [2, 'Reubicar sobrestock', 'Pasar a racks altos lo que no rota', '09:30', 'LSB', 'Pendiente', 'Responsable A', null],
  [2, 'Control de calidad de lote', null, '11:00', 'FAB', 'En curso', 'Responsable E', 'Metalúrgica'],
  [3, 'Despacho a sucursales', null, '06:30', 'CEN', 'Pendiente', 'Responsable B', null],
  [3, 'Limpieza de playa de maniobras', null, null, 'LSB', 'Pendiente', 'Responsable D', null],
  [4, 'Inventario de insumos', 'Contar y registrar faltantes', '15:00', 'FAB', 'Pendiente', 'Responsable E', 'Depósito'],
  [4, 'Cierre semanal', null, '17:00', 'CEN', 'Pendiente', 'Responsable C', null],
  [5, 'Orden de pasillos', null, '08:00', 'LSB', 'Pendiente', 'Responsable A', null],
];
let demoCache: { semana: string; rows: Tarea[] } | null = null;
export function demoTareas(hoy: Date = new Date()): Tarea[] {
  const dias = semanaDe(isoLocal(hoy));
  if (demoCache?.semana === dias[0]) return demoCache.rows;
  const rows = DEMO.map(([dia, titulo, descripcion, hora, sitio, estado, responsable, sector], i): Tarea => ({
    id: -(i + 1), titulo, descripcion, fecha: dias[dia], hora, responsable,
    deposito: DEPOSITO_DE[sitio as ErpSite], sector, estado, usuario: null, orden: i,
  }));
  demoCache = { semana: dias[0], rows };
  return rows;
}

/* ── escribir (sección Calendario, 23 dic 2026) ──
 * Mismas reglas que el Calendario de tareas: el servidor pone quién la cargó (usuario) y solo deja escribir en los
 * almacenes habilitados. Reordenar queda en el Calendario de tareas. Sin plataforma, se cambia solo la lista de
 * demostración en memoria (nada se guarda). */

/** Tipos de tarea del Calendario (apps/inventario/src/features/calendario/tipos.ts): el tipo elegido es el título. */
export const TAREA_TIPOS = ['DESCARGA', 'REPOSICIÓN', 'ARREGLO', 'CARGA DE BASURA', 'CARGA DE CHATARRA', 'OTROS'] as const;
export const esOtros = (titulo: string) => titulo.trim().toUpperCase() === 'OTROS';

export interface DatosTarea {
  titulo: string; descripcion: string | null; fecha: string; hora: string | null;
  responsable: string | null; deposito: string; sector: string | null; estado: EstadoTarea;
}
export type Escritura = { ok: true; tarea: Tarea | null } | { ok: false; error: string };

/** Revisa lo mismo que el formulario del Calendario. null = está bien. */
export function validarTarea(d: DatosTarea): string | null {
  if (!d.titulo.trim()) return 'Elegí el tipo de tarea.';
  if (esOtros(d.titulo) && !d.descripcion?.trim()) return 'Con OTROS, contá en la descripción qué hay que hacer.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha)) return 'Elegí una fecha.';
  if (!d.deposito) return 'Elegí el almacén.';
  if (d.deposito === DEPOSITO_DE.FAB && !d.sector) return 'Elegí el sector de Fábrica.';
  return null;
}
/** Lo que se manda: sin espacios de más, sector solo en Fábrica. */
export function limpiarDatos(d: DatosTarea): DatosTarea {
  const t = (s: string | null) => (s && s.trim() ? s.trim() : null);
  return {
    titulo: d.titulo.trim(), descripcion: t(d.descripcion), fecha: d.fecha, hora: d.hora || null,
    responsable: t(d.responsable), deposito: d.deposito, sector: d.deposito === DEPOSITO_DE.FAB ? t(d.sector) : null, estado: d.estado,
  };
}

const MSG_ESCRIBIR = 'No se pudo guardar la tarea.';
async function escribir(body: Record<string, unknown>): Promise<Escritura> {
  const a = alas();
  if (!a?.api) return { ok: false, error: 'Sin conexión con la plataforma.' };
  try {
    const r = await a.api('/data/calendario/tareas', { method: 'POST', body: { ...body, columns: COLS, returning: true } });
    if (r.status === 403) return { ok: false, error: r.data?.reason || 'No tenés permiso para cambiar tareas de este almacén.' };
    if (!r.ok || !r.data?.ok) return { ok: false, error: r.data?.reason || MSG_ESCRIBIR };
    const raw = Array.isArray(r.data.data) ? (r.data.data as unknown[]) : [];
    const rows = raw.map(limpiar).filter((t): t is Tarea => t !== null);
    if (body.op !== 'insert' && !raw.length) return { ok: false, error: 'La tarea ya no está (alguien la borró o la cambió de almacén).' };
    return { ok: true, tarea: rows[0] ?? null };
  } catch { return { ok: false, error: 'Sin conexión con el servidor.' }; }
}

let demoSeq = -1000;
const demoLista = () => demoTareas();
export async function createTarea(d: DatosTarea): Promise<Escritura> {
  const err = validarTarea(d); if (err) return { ok: false, error: err };
  const v = limpiarDatos(d);
  if (!hayPlataforma()) { const t: Tarea = { ...v, id: demoSeq--, usuario: null, orden: null }; demoLista().push(t); return { ok: true, tarea: t }; }
  return escribir({ op: 'insert', values: v });
}
/** `antes`: la tarea como estaba (si cambia el día o el almacén, pierde su lugar manual dentro del día, como en el Calendario). */
export async function updateTarea(antes: Tarea, d: DatosTarea): Promise<Escritura> {
  const err = validarTarea(d); if (err) return { ok: false, error: err };
  const v: Partial<Tarea> = limpiarDatos(d);
  if (v.fecha !== antes.fecha || v.deposito !== antes.deposito) v.orden = null;
  if (!hayPlataforma()) return cambiarDemo(antes.id, v);
  return escribir({ op: 'update', values: v, filters: [{ col: 'id', op: 'eq', value: antes.id }] });
}
export async function cambiarEstado(t: Tarea, estado: EstadoTarea): Promise<Escritura> {
  if (!hayPlataforma()) return cambiarDemo(t.id, { estado });
  return escribir({ op: 'update', values: { estado }, filters: [{ col: 'id', op: 'eq', value: t.id }] });
}
export async function deleteTarea(t: Tarea): Promise<Escritura> {
  if (!hayPlataforma()) {
    const l = demoLista(); const i = l.findIndex(x => x.id === t.id);
    if (i < 0) return { ok: false, error: 'La tarea ya no está.' };
    l.splice(i, 1); return { ok: true, tarea: null };
  }
  return escribir({ op: 'delete', filters: [{ col: 'id', op: 'eq', value: t.id }] });
}
function cambiarDemo(id: number, v: Partial<Tarea>): Escritura {
  const t = demoLista().find(x => x.id === id);
  if (!t) return { ok: false, error: 'La tarea ya no está.' };
  Object.assign(t, v); return { ok: true, tarea: t };
}

/** Desde el modal del almacén se puede ir a la sección Calendario con ese almacén elegido. */
export const useIrCalendario = create<{ deposito: string | null; pedir: (deposito: string | null) => void }>(set => ({
  deposito: null, pedir: deposito => set({ deposito }),
}));
