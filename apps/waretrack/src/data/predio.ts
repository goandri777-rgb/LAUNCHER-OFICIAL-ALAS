/* Lo que ven todos al abrir el mapa 3D: el plano del predio, las vistas de cámara de inicio y la luz.
 *  - Dentro del launcher se guarda en el servidor (services/alas-api, /m/waretrack/predio): lo lee cualquiera que pueda
 *    abrir el mapa y lo cambia solo un administrador (lo controla el servidor; acá solo se esconden los botones).
 *  - En el HTML suelto y en desarrollo no hay servidor: queda en este navegador.
 * Se guarda una copia local de lo último leído, así el mapa abre directo con eso y no salta al llegar la respuesta. */
import { create } from 'zustand';
import type { SitePlan } from '../domain/types';
import type { CamViews } from '../scene/camView';
import { setSharedViews } from '../scene/camView';
import { setLightDefault } from '../scene/night';
import { planFromFile, readExtras, type Light, type PlanExtras } from './planFile';

export interface Predio extends PlanExtras { /** null = el plano estándar */ plan: SitePlan | null }
export const PREDIO_0: Predio = { plan: null, views: {}, light: 'auto' };
export interface VersionInfo { version: number; updatedAt: string; updatedBy: string | null }

const CACHE = 'waretrack-alas:predio-todos';
type Sites = { id: string; name: string }[];
const WH: Sites = [{ id: 'CEN', name: 'Depósito Central' }, { id: 'LSB', name: 'Depósito Luque-Sanber' }];

/** Revisa lo que llega (servidor o copia local) igual que un archivo importado. Un plano roto se ignora: queda el estándar. */
export function readPredio(v: unknown, warehouses: Sites = WH): Predio {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const r = o.plan ? planFromFile(JSON.stringify(o.plan), warehouses) : null;
  return { plan: r?.ok ? r.plan : null, ...readExtras(o.views, o.light) };
}
interface Cache extends Predio { version: number }
const readCache = (): Cache | null => { try { const c = JSON.parse(localStorage.getItem(CACHE) ?? 'null'); return c && typeof c.version === 'number' ? { ...readPredio(c), version: c.version } : null; } catch { return null; } };
const writeCache = (c: Cache) => { try { localStorage.setItem(CACHE, JSON.stringify(c)); } catch { /* sin espacio */ } };

const alas = () => (typeof window === 'undefined' ? undefined : window.Alas);
export const conServidor = () => typeof alas()?.api === 'function';
const PATH = '/m/waretrack/predio';

export interface PredioState extends Predio {
  /** local: sin servidor, vale para este navegador · listo: guardado en el servidor · sin-activar: el servidor todavía no
   *  tiene la tabla · error: no respondió (se usa la última copia) */
  status: 'local' | 'cargando' | 'listo' | 'sin-activar' | 'error';
  version: number; updatedAt?: string; updatedBy?: string | null;
  /** administrador (según el servidor) */ canEdit: boolean;
}
const c0 = readCache();
export const usePredio = create<PredioState>(() => ({ ...(c0 ?? PREDIO_0), version: c0?.version ?? 0, status: conServidor() ? 'cargando' : 'local', canEdit: false }));
/** ¿El plano del mapa sale de acá? Con servidor, desde el primer guardado; hasta entonces vale el de este navegador. */
export const planCompartido = (): { plan: SitePlan | null } | null => { const s = usePredio.getState(); return conServidor() && s.version > 0 ? { plan: s.plan } : null; };

const onPlan = new Set<() => void>();
/** Avisa cuando cambió el plano de todos. */
export const alCambiarPlano = (f: () => void) => { onPlan.add(f); return () => { onPlan.delete(f); }; };
function apply(p: Predio, version: number, more: Partial<PredioState>) {
  const was = JSON.stringify(usePredio.getState().plan), v0 = usePredio.getState().version;
  usePredio.setState({ ...p, version, ...more }); writeCache({ ...p, version }); setSharedViews(p.views, version); setLightDefault(p.light);
  if (JSON.stringify(p.plan) !== was || (v0 === 0) !== (version === 0)) onPlan.forEach(f => f());
}
if (c0) { setSharedViews(c0.views, c0.version); setLightDefault(c0.light); }

export async function cargarPredio(): Promise<void> {
  const a = alas(); if (!a?.api) { usePredio.setState({ status: 'local' }); return; }
  const r = await a.api(PATH);
  if (!r.ok || !r.data?.ok) { usePredio.setState({ status: 'error' }); return; }
  const canEdit = r.data.canEdit === true, d = r.data.data;
  if (!r.data.ready) { usePredio.setState({ status: 'sin-activar', canEdit }); return; }
  const more = { status: 'listo' as const, canEdit, updatedAt: d?.updatedAt, updatedBy: d?.updatedBy ?? null };
  if (d && d.version === usePredio.getState().version) usePredio.setState(more); else apply(d ? readPredio(d.value) : PREDIO_0, d?.version ?? 0, more);
}

export type Guardado = { ok: true; donde: 'servidor' | 'navegador' } | { ok: false; error: string; conflicto?: boolean };
/** Guarda lo que ven todos (servidor, solo administradores) o, sin servidor, lo de este navegador. */
/** `base` = versión que se estaba editando: si mientras tanto guardó otro administrador, no se le pisa el cambio. */
export async function guardarPredio(p: Predio, base = usePredio.getState().version): Promise<Guardado> {
  const a = alas(), s = usePredio.getState();
  if (!a?.api) { apply(p, s.version + 1, { status: 'local' }); return { ok: true, donde: 'navegador' }; }
  if (s.status !== 'listo') return { ok: false, error: s.status === 'sin-activar' ? 'El guardado para todos todavía no está activado en el servidor. Avisá a IT.' : 'No hay conexión con el servidor. Probá de nuevo en un momento.' };
  const r = await a.api(PATH, { method: 'PUT', body: { base, value: { plan: p.plan, views: p.views, light: p.light } } });
  if (!r.ok || !r.data?.ok) return { ok: false, error: r.data?.reason || 'No se pudo guardar', conflicto: r.status === 409 };
  const d = r.data.data; apply(p, d.version, { status: 'listo', updatedAt: d.updatedAt, updatedBy: d.updatedBy });
  return { ok: true, donde: 'servidor' };
}
export async function versiones(): Promise<VersionInfo[]> { const r = await alas()?.api?.(PATH + '/versiones'); return r?.ok && Array.isArray(r.data?.data) ? r.data.data : []; }
export async function leerVersion(n: number): Promise<Predio | null> { const r = await alas()?.api?.(`${PATH}/versiones/${n}`); return r?.ok && r.data?.data ? readPredio(r.data.data.value) : null; }
export type { CamViews, Light };
