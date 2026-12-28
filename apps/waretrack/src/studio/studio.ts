/* Ajustes → Predio 3D y Vista de inicio: el borrador que se está editando. Nada llega al mapa de los demás hasta
 * "Guardar". El mapa 3D es el mismo de siempre (no hay un segundo lienzo): mientras Ajustes está abierto, dibuja este
 * borrador (ver useStudioScene y MapPage). */
import { useMemo } from 'react';
import { create } from 'zustand';
import type { PropKind, Scope, SitePlan } from '../domain/types';
import { useStore } from '../data/store';
import { guardarPredio, usePredio, conServidor, type Guardado, type Predio } from '../data/predio';
import type { Light } from '../data/planFile';
import { CAM_SCOPES, type CamScope, type CamView, type CamViews } from '../scene/camView';
import { previewLight } from '../scene/night';
import { defaultPlan, planOf } from '../scene/yard';
import { samePlan, sameSel, type Guide, type Sel } from './planOps';

export type StudioTab = 'predio' | 'camara' | 'parametros' | 'datos';
export const TABS_3D: StudioTab[] = ['predio', 'camara'];
/** Lo que se está por agregar. */
export interface Placing { kind: PropKind | 'cross' | 'lamp'; finish?: 'gris' }
interface Draft { plan: SitePlan; views: CamViews; light: Light }
interface State extends Draft {
  open: boolean; tab: StudioTab;
  /** el que se guardó por última vez */ saved: Draft; /** versión del servidor sobre la que se edita */ base: number;
  /** el que dibuja el mapa: va detrás del borrador mientras se arrastra (rearmar la escena en cada paso la trabaría) */ shown: SitePlan;
  past: SitePlan[]; future: SitePlan[];
  sel: Sel | null; hover: Sel | null; placing: Placing | null; dragging: boolean; guides: Guide[];
  /** alcance de la vista de inicio que se arma */ scope: CamScope;
  /** "ver como usuario" */ preview: boolean; saving: boolean;
}
const views0 = (v: CamViews): CamViews => JSON.parse(JSON.stringify(v));
const clean = (): Draft => { const p = usePredio.getState(); return { plan: planOf(useStore.getState().ds), views: views0(p.views), light: p.light }; };
const empty: SitePlan = { road: { from: -100, to: 100 }, cross: [], sites: {} };
const D0: Draft = { plan: empty, views: {}, light: 'auto' };

export const useStudio = create<State>(() => ({ ...D0, saved: D0, base: 0, shown: empty, open: false, tab: 'camara', past: [], future: [], sel: null, hover: null, placing: null, dragging: false, guides: [], scope: 'ALL', preview: false, saving: false }));
const get = useStudio.getState, set = useStudio.setState;

let later: ReturnType<typeof setTimeout> | undefined;
/** Pasa el borrador al mapa. Con las flechas del teclado o al escribir números espera a que se termine. */
function show(wait = 0) { clearTimeout(later); const f = () => { if (!get().dragging && get().shown !== get().plan) set({ shown: get().plan }); }; if (wait) later = setTimeout(f, wait); else f(); }

export const studio = {
  /** Entra a Ajustes: parte de lo guardado, salvo que haya quedado un borrador sin guardar. */
  enter() { const s = get(); if (!s.open && !dirtyOf(s)) studio.reset(); set({ open: true, preview: false }); studio.light(); },
  leave() { set({ open: false, preview: false, placing: null, hover: null, dragging: false, guides: [] }); previewLight(null, usePredio.getState().light); },
  reset() { const d = clean(); set({ ...d, saved: d, base: usePredio.getState().version, shown: d.plan, past: [], future: [], sel: null, hover: null, placing: null, dragging: false, guides: [] }); studio.light(); },
  setTab(tab: StudioTab) { set({ tab, placing: null, hover: null, preview: false }); studio.light(); },
  /** en "Vista de inicio" el mapa muestra la luz elegida para todos; en el resto, la de quien edita */
  light() { const s = get(); previewLight(s.open && s.tab === 'camara' ? s.light : null, usePredio.getState().light); },

  /** Cambio con deshacer. */
  edit(plan: SitePlan, sel?: Sel | null, wait = 0) { const s = get(); if (plan === s.plan || samePlan(plan, s.plan)) { if (sel !== undefined) set({ sel }); return; }
    set({ plan, past: [...s.past.slice(-79), s.plan], future: [], ...(sel !== undefined ? { sel } : {}) }); show(wait); },
  /** Arrastre: un solo paso de deshacer por gesto. */
  begin() { const s = get(); set({ dragging: true, past: [...s.past.slice(-79), s.plan], future: [] }); },
  drag(plan: SitePlan, guides: Guide[] = []) { set({ plan, guides }); },
  end() { const s = get(); const p = s.past[s.past.length - 1]; set({ dragging: false, guides: [], ...(p && samePlan(p, s.plan) ? { past: s.past.slice(0, -1), plan: p } : {}) }); show(); },
  cancel() { const s = get(); if (!s.dragging) return; const p = s.past[s.past.length - 1]; set({ dragging: false, guides: [], plan: p ?? s.plan, past: s.past.slice(0, -1) }); show(); },
  undo() { const s = get(); if (!s.past.length || s.dragging) return; const p = s.past[s.past.length - 1]; set({ plan: p, past: s.past.slice(0, -1), future: [s.plan, ...s.future], sel: still(p, s.sel), hover: null }); show(120); },
  redo() { const s = get(); if (!s.future.length || s.dragging) return; const p = s.future[0]; set({ plan: p, past: [...s.past, s.plan], future: s.future.slice(1), sel: still(p, s.sel), hover: null }); show(120); },
  select(sel: Sel | null) { if (!sameSel(sel, get().sel)) set({ sel }); },
  hover(h: Sel | null) { if (!sameSel(h, get().hover)) set({ hover: h }); },
  place(p: Placing | null) { set({ placing: p, ...(p ? { sel: null, hover: null } : { guides: [] }) }); },

  setView(scope: CamScope, v: CamView | null) { const views = { ...get().views }; if (v) views[scope] = v; else delete views[scope]; set({ views }); },
  setLight(light: Light) { set({ light }); studio.light(); },
  /** Carga un borrador completo (archivo o versión anterior); el plano se puede deshacer. */
  load(d: Partial<Draft>) { if (d.plan) studio.edit(d.plan, null); if (d.views) set({ views: views0(d.views) }); if (d.light) { set({ light: d.light }); studio.light(); } },

  async save(): Promise<Guardado> {
    const s = get(), whs = useStore.getState().ds.warehouses; if (s.saving) return { ok: false, error: 'Ya se está guardando' };
    set({ saving: true }); const std = samePlan(s.plan, defaultPlan({ warehouses: whs })); const planCambio = !samePlan(s.plan, s.saved.plan);
    // si el plano no se tocó y nunca hubo uno para todos, viaja igual: lo que ven todos queda completo en una sola versión
    const value: Predio = { plan: std ? null : s.plan, views: s.views, light: s.light };
    let r: Guardado; try { r = await guardarPredio(value, s.base); } catch { r = { ok: false, error: 'No se pudo guardar. Probá de nuevo.' }; }
    if (r.ok) { if (!conServidor() && planCambio) useStore.getState().savePlan(value.plan, true); const saved = { plan: s.plan, views: s.views, light: s.light }; set({ saved, base: usePredio.getState().version }); }
    set({ saving: false }); return r;
  },
};
/** La selección, si el elemento todavía existe en ese plano. */
function still(p: SitePlan, s: Sel | null): Sel | null {
  if (!s || s.kind === 'site' || s.kind === 'road') return s; if (s.kind === 'cross') return p.cross.some(c => c.id === s.id) ? s : null;
  return (s.kind === 'prop' ? p.props : p.lamps)?.some(x => x.id === s.id) ? s : null;
}
const viewsKey = (v: CamViews) => JSON.stringify(CAM_SCOPES.map(k => v[k] ?? null));
/** Qué cambió respecto de lo guardado, en palabras. */
export function changesOf(s: Pick<State, 'plan' | 'views' | 'light' | 'saved'>): string[] {
  const out: string[] = []; if (!samePlan(s.plan, s.saved.plan)) out.push('plano'); if (viewsKey(s.views) !== viewsKey(s.saved.views)) out.push('vista de inicio'); if (s.light !== s.saved.light) out.push('luz'); return out;
}
export const dirtyOf = (s: Pick<State, 'plan' | 'views' | 'light' | 'saved'>) => changesOf(s).length > 0;

/** Anchos de las columnas de Ajustes sobre el mapa. */
export const LEFT_W = 264, RIGHT_W = 336;
/** Lo que el mapa tiene que mostrar mientras Ajustes está abierto (null = el mapa de siempre). */
export function useStudioScene() {
  const route = useStore(s => s.route); const on = useStudio(s => s.open && TABS_3D.includes(s.tab)) && route === 'config';
  const shown = useStudio(s => s.shown), views = useStudio(s => s.views), preview = useStudio(s => s.preview), tab = useStudio(s => s.tab), scope = useStudio(s => s.scope);
  return useMemo(() => (on ? { plan: shown, preview, tab, scope: (tab === 'camara' && scope !== 'FAB' ? scope : 'ALL') as Scope, scene: { free: !preview, views, fab: tab === 'camara' && scope === 'FAB' } } : null), [on, shown, views, preview, tab, scope]);
}
