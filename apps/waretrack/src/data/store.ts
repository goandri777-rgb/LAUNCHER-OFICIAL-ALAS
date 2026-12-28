/* Estado global. El Dataset vive en IndexedDB del navegador, con una clave distinta por modo:
 * DEMO y REAL nunca se mezclan. Toda modificación pasa por commit(), que aplica una operación
 * pura (o no aplica nada si falla) y guarda. */
import { create } from 'zustand';
import { useMemo } from 'react';
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval';
import type { Dataset, Scope, SitePlan } from '../domain/types';
import { withAudit } from '../domain/ops';
import { WAREHOUSES, demoDataset, emptyDataset } from '../domain/seed';
import { alCambiarPlano, planCompartido } from './predio';
import { iso, periodRange, type Period, type Preset } from '../domain/calc';

export type Mode = 'demo' | 'real';
const KEY = (m: Mode) => `waretrack-alas:${m}`;
const MODE_KEY = 'waretrack-alas:mode';
/** Plano del predio: es el mismo lugar físico en DEMO y en REAL, así que se guarda aparte y se aplica a los dos. */
const PLAN_KEY = 'waretrack-alas:plano';
const storedPlan = (): SitePlan | null => { try { const p = JSON.parse(localStorage.getItem(PLAN_KEY) ?? 'null'); return p && p.road && p.sites && Array.isArray(p.cross) ? p : null; } catch { return null; } };
/** La geometría de cada depósito (medidas, muelles, nivel de andén, showroom) la define el código, no el usuario: un dataset
 *  guardado antes de un cambio de layout la toma igual al cargarse (antes quedaba con la versión vieja en el navegador). */
const withLayout = (ds: Dataset): Dataset => ({ ...ds, warehouses: ds.warehouses.map(w => { const s = WAREHOUSES.find(x => x.id === w.id); return s ? { ...w, layout: s.layout } : w; }) });
/** Manda el plano de todos (el del servidor, ver predio.ts); sin él, el guardado en este navegador. */
const withPlan = (ds: Dataset): Dataset => { const c = planCompartido(); const p = c ? c.plan : storedPlan(); const d = withLayout(ds); if (p) return { ...d, plan: p }; if (!c) return d; const { plan: _old, ...rest } = d; void _old; return rest; };

export type Route = 'control' | 'mapa' | 'calendario' | 'camiones' | 'stock' | 'inventario' | 'inteligencia' | 'ventas' | 'sobrestock' | 'traslados' | 'trabajos' | 'recursos' | 'reportes' | 'config';

interface State {
  ready: boolean; mode: Mode; ds: Dataset;
  route: Route; scope: Scope; preset: Preset; custom: { from: string; to: string }; categoryId: string | null; query: string;
  sheet: string | null; mapSel: string | null; toast: { text: string; kind: 'ok' | 'err' } | null;
  transferDraft: { origin: 'CEN' | 'LSB'; dest: 'CEN' | 'LSB'; items: { productId: string; qty: number }[] } | null;
  init: () => Promise<void>;
  reload: () => Promise<void>;
  setMode: (m: Mode) => Promise<void>;
  commit: (fn: (ds: Dataset) => Dataset, ok?: string) => boolean;
  replace: (ds: Dataset) => void;
  resetCurrent: () => Promise<void>;
  /** Guarda el plano del predio (null = volver al estándar). */
  savePlan: (plan: SitePlan | null, quiet?: boolean) => void;
  go: (r: Route) => void;
  set: (p: Partial<Pick<State, 'scope' | 'preset' | 'custom' | 'categoryId' | 'query' | 'sheet' | 'transferDraft' | 'mapSel'>>) => void;
  notify: (text: string, kind?: 'ok' | 'err') => void;
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
const persist = (m: Mode, ds: Dataset) => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { idbSet(KEY(m), ds).catch(e => { console.error('No se pudo guardar', e); useStore.getState().notify('No se pudo guardar el último cambio en este navegador', 'err'); }); }, 250); };
/** Secciones habilitadas (las demás se quitaron del menú el 9 dic 2026; una dirección vieja cae en el mapa). */
/* 'camiones' (registro de camiones) quitado el 23 dic 2026, pedido del usuario: sin esa sección el mapa muestra siempre la demostración (yardLog.ts). */
/** "Trabajos" se ocultó el 24 dic 2026 (pedido del usuario): eran órdenes de demostración guardadas en el navegador y se
 *  confundían con el Calendario de tareas, que es el real. La página sigue en el código. */
/* 'calendario' quitado el 24 dic 2026 (pedido del usuario): las tareas se ven y se cargan solo dentro de cada almacén (TareasPanel). */
export const ROUTES_ON: Route[] = ['mapa', 'stock', 'reportes', 'config'];
const routeFromHash = (): Route => { const h = location.hash.replace('#/', '') as Route; if (ROUTES_ON.includes(h)) return h; if (location.hash) history.replaceState(null, '', '#/mapa'); return 'mapa'; };

export const useStore = create<State>((set, get) => ({
  ready: false, mode: 'demo', ds: emptyDataset(),
  route: routeFromHash(), scope: 'ALL', preset: '90', custom: { from: '', to: '' }, categoryId: null, query: '',
  sheet: null, mapSel: null, toast: null, transferDraft: null,

  async init() {
    let mode: Mode = 'demo'; try { mode = localStorage.getItem(MODE_KEY) === 'real' ? 'real' : 'demo'; } catch { /* sin almacenamiento: DEMO */ }
    let ds: Dataset | undefined, failed = false;
    try { ds = (await idbGet(KEY(mode))) as Dataset | undefined; } catch (e) { failed = true; console.error('No se pudo leer lo guardado', e); }
    if (!ds) {
      ds = mode === 'demo' ? demoDataset() : emptyDataset();
      // si la lectura falló no se escribe encima: lo guardado puede seguir sano
      if (!failed) try { await idbSet(KEY(mode), ds); } catch (e) { failed = true; console.error('No se pudo guardar', e); }
    }
    set({ ready: true, mode, ds: withPlan(ds) });
    if (failed) get().notify('El navegador no permite guardar datos: los cambios se pierden al cerrar', 'err');
    window.addEventListener('hashchange', () => set({ route: routeFromHash() }));
  },
  async reload() {
    const { mode, ds } = get(); clearTimeout(saveTimer); await idbSet(KEY(mode), ds);
    const next = (await idbGet(KEY(mode))) as Dataset | undefined; if (next) set({ ds: withPlan(next) });
    get().notify('Datos actualizados');
  },
  async setMode(m) {
    const { mode, ds } = get(); if (m === mode) return;
    clearTimeout(saveTimer); await idbSet(KEY(mode), ds);
    let next = (await idbGet(KEY(m))) as Dataset | undefined;
    if (!next) { next = m === 'demo' ? demoDataset() : emptyDataset(); await idbSet(KEY(m), next); }
    localStorage.setItem(MODE_KEY, m); set({ mode: m, ds: withPlan(next), sheet: null, transferDraft: null });
    get().notify(m === 'demo' ? 'Modo DEMO: datos de ejemplo' : 'Modo REAL: tus datos cargados');
  },
  commit(fn, ok) {
    try { const ds = fn(get().ds); set({ ds }); persist(get().mode, ds); if (ok) get().notify(ok); return true; }
    catch (e) { get().notify((e as Error).message, 'err'); return false; }
  },
  replace(ds) { set({ ds }); persist(get().mode, ds); },
  async resetCurrent() {
    const m = get().mode; await idbDel(KEY(m)); const ds = m === 'demo' ? demoDataset() : emptyDataset(); await idbSet(KEY(m), ds);
    set({ ds: withPlan(ds), sheet: null }); get().notify(m === 'demo' ? 'DEMO regenerado' : 'Datos reales borrados');
  },
  savePlan(plan, quiet) {
    if (plan) localStorage.setItem(PLAN_KEY, JSON.stringify(plan)); else localStorage.removeItem(PLAN_KEY);
    get().commit(d => { const { plan: _old, ...rest } = d; void _old; return withAudit(plan ? { ...rest, plan } : rest, 'configurar', 'plano', plan ? 'Plano del predio actualizado' : 'Plano del predio vuelto al estándar'); }, quiet ? undefined : plan ? 'Plano guardado: el mapa ya usa la nueva ubicación' : 'Plano estándar restablecido');
  },
  go(r) { if (!ROUTES_ON.includes(r)) r = 'mapa'; location.hash = '#/' + r; set({ route: r }); },
  set(p) { set(p); },
  // cada aviso dura lo suyo: con el mismo texto dos veces seguidas, el reloj del primero cerraba el segundo antes de tiempo
  notify(text, kind = 'ok') { const toast = { text, kind }; set({ toast }); setTimeout(() => { if (get().toast === toast) set({ toast: null }); }, 4200); },
}));

export const usePeriod = (): Period => {
  const preset = useStore(s => s.preset), custom = useStore(s => s.custom);
  return useMemo(() => periodRange(preset, iso(new Date()), custom), [preset, custom]);
};
export const useUser = () => useStore(s => s.ds.users.find(u => u.id === s.ds.currentUserId));
/* Llegó del servidor otro plano para todos: el mapa lo toma sin recargar. */
alCambiarPlano(() => { const { ready, ds } = useStore.getState(); if (ready && planCompartido()) useStore.setState({ ds: withPlan(ds) }); });
