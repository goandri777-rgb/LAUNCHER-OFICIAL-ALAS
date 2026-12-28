/* Ajustes → Predio 3D y Vista de inicio: operaciones sobre el plano, deshacer, avisos y qué vista abre cada usuario. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoDataset } from '../domain/seed';
import { useStore } from '../data/store';
import { planFromFile, planToFile, readExtras, readView } from '../data/planFile';
import { cargarPredio, guardarPredio, readPredio, usePredio } from '../data/predio';
import { backToShared, forgetCamView, saveCamView, setHomeView, setSharedViews, startView, type CamView } from '../scene/camView';
import { ROAD_Z, defaultPlan, propBox } from '../scene/yard';
import * as ops from './planOps';
import { changesOf, studio, useStudio } from './studio';

/* night.tsx dibuja sus texturas al cargarse (necesita navegador) */
vi.hoisted(() => { Object.assign(globalThis, { location: { hash: '', search: '' }, addEventListener: () => {} }); });
vi.mock('../scene/night', () => ({ setLightDefault: () => {}, previewLight: () => {}, lampLayout: () => ({ posts: [], walls: [] }) }));
const ds = demoDataset('2026-12-04'), whs = ds.warehouses, std = defaultPlan(ds); const at = (p = std) => ops.ctxOf(whs, p);
const view = (zoom: number): CamView => ({ t: [1, 0, 2], dir: [0.5, 0.6, 0.5], zoom, aw: 1000, ah: 700, fov: 30 });

describe('planOps', () => {
  it('el plano estándar no trae problemas', () => { expect(ops.avisosOf(at())).toEqual([]); });
  it('un elemento sobre una calle avisa, señala cuál es y se acomoda solo', () => {
    const c = at(), { plan, id } = ops.addProp(c, 'corporativo', 0, ROAD_Z); const a = ops.avisosOf(at(plan)).filter(x => x.level === 'error');
    expect(a.length).toBeGreaterThan(0); expect(a[0].on).toContainEqual({ kind: 'prop', id });
    const fixed = ops.fixProp(at(plan), id)!; expect(fixed).toBeTruthy(); expect(ops.avisosOf(at(fixed)).filter(x => x.level === 'error')).toEqual([]);
  });
  it('mover un depósito a su mismo lugar no lo cambia de calle', () => { for (const W of whs) { const c = at(), g = c.geo[W.id], n = ops.ctxOf(whs, ops.moveSite(c, W, g.x, g.z)); expect(Math.hypot(n.geo[W.id].x - g.x, n.geo[W.id].z - g.z)).toBeLessThan(1.5); expect(n.geo[W.id].street).toBe(g.street); } });
  it('el imán alinea dentro de la tolerancia y no fuera de ella', () => {
    const c0 = at({ ...std, props: [{ id: 'a', kind: 'corporativo', x: 300, z: 200, w: 20, d: 10 }] }), q = { id: 'b', kind: 'corporativo' as const, x: 301.4, z: 230, w: 20, d: 10 };
    const m = ops.magnet(c0, q, 2); expect(m.x).toBeCloseTo(300); expect(m.guides.some(g => g.axis === 'x')).toBe(true); expect(ops.magnet(c0, q, 0.5).x).toBe(301.4);
  });
  it('el rayo toca lo que está adelante y nada en el piso vacío', () => {
    const c = at(), sh = ops.shapesOf(c), W = whs[0], g = c.geo[W.id]; const down = { x: 0, y: -1, z: 0 };
    expect(ops.hitShapes(sh, { x: g.x, y: 200, z: g.z }, down)?.shape.sel).toEqual({ kind: 'site', id: W.id }); expect(ops.hitShapes(sh, { x: 900, y: 200, z: 900 }, down)).toBeNull();
  });
  it('duplicar no encima la copia; girar conserva el centro si hay lugar', () => {
    const c = at({ ...std, props: [{ id: 'a', kind: 'corporativo', x: 330, z: 250, w: 30, d: 10 }] }), r = ops.copyProp(c, 'a')!; const [a, b] = r.plan.props!.map(propBox); expect(a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0).toBe(true);
    const t = ops.rotProp(c, c.plan.props![0]).props![0]; expect([t.x, t.z, t.rot90]).toEqual([330, 250, true]);
  });
  it('quitar una calle deja a sus depósitos en la principal', () => { const k = std.cross.find(x => Object.values(std.sites).some(s => s.street === x.id))!; const p = ops.delCross(at(), k.id); expect(p.cross.some(x => x.id === k.id)).toBe(false); expect(Object.values(p.sites).some(s => s.street === k.id)).toBe(false); });
});

describe('borrador', () => {
  beforeAll(() => { useStore.setState({ ds: { ...ds, plan: undefined } }); }); beforeEach(() => { studio.reset(); });
  it('cada arrastre es un solo paso para deshacer, y deshacer hasta el principio deja todo guardado', () => {
    const c = at(useStudio.getState().plan); studio.begin(); for (let x = 1; x <= 5; x++) studio.drag(ops.addProp(c, 'pasto', 300 + x, 250).plan); studio.end();
    expect(useStudio.getState().past).toHaveLength(1); expect(changesOf(useStudio.getState())).toEqual(['plano']); expect(useStudio.getState().shown).toBe(useStudio.getState().plan);
    studio.undo(); expect(changesOf(useStudio.getState())).toEqual([]); studio.redo(); expect(changesOf(useStudio.getState())).toEqual(['plano']);
  });
  it('mientras se arrastra el mapa no se rearma; cancelar vuelve atrás', () => { const s0 = useStudio.getState().shown, p = ops.addProp(at(s0), 'pasto', 300, 250).plan; studio.begin(); studio.drag(p); expect(useStudio.getState().shown).toBe(s0); studio.cancel(); expect(ops.samePlan(useStudio.getState().plan, s0)).toBe(true); expect(useStudio.getState().past).toHaveLength(0); });
  it('cambiar la vista o la luz también cuenta como cambio', () => { studio.setView('ALL', view(5)); studio.setLight('noche'); expect(changesOf(useStudio.getState())).toEqual(['vista de inicio', 'luz']); studio.setView('ALL', null); studio.setLight('auto'); expect(changesOf(useStudio.getState())).toEqual([]); });
});

describe('qué vista abre', () => {
  afterEach(() => { setSharedViews({}, 0); forgetCamView('ALL'); setHomeView('patio'); backToShared(); });
  it('propia > la de todos > la de fábrica', () => {
    expect(startView('ALL')).toBeUndefined(); setSharedViews({ ALL: view(4) }, 1); expect(startView('ALL')?.zoom).toBe(4);
    saveCamView('ALL', view(9)); expect(startView('ALL')?.zoom).toBe(9); forgetCamView('ALL'); expect(startView('ALL')?.zoom).toBe(4);
  });
  it('quien eligió otra vista con el botón la conserva hasta que se guarda una nueva para todos', () => { setSharedViews({ ALL: view(4) }, 1); setHomeView('iso'); expect(startView('ALL')).toBeUndefined(); setSharedViews({ ALL: view(6) }, 2); expect(startView('ALL')?.zoom).toBe(6); });
});

describe('vista de la Fábrica', () => {
  it('se fija aparte, cuenta como cambio y viaja en el archivo', () => {
    const base = { plan: std, views: {}, light: 'auto' as const }; expect(changesOf({ ...base, views: { FAB: view(7) }, saved: base })).toEqual(['vista de inicio']);
    expect(readExtras({ FAB: view(7), OTRO: view(1) }, 'auto').views).toEqual({ FAB: view(7) });
    setSharedViews({ FAB: view(7) }, 1); expect(startView('FAB')?.zoom).toBe(7); expect(startView('ALL')).toBeUndefined(); setSharedViews({}, 0);
  });
});

describe('archivo y servidor', () => {
  it('exportar e importar conserva plano, vista y luz', () => { const r = planFromFile(planToFile(std, new Date(), { views: { ALL: view(7) }, light: 'noche' }), whs); expect(r.ok && r.extras).toEqual({ views: { ALL: view(7) }, light: 'noche' }); });
  it('descarta vistas rotas', () => { expect(readView({ ...view(1), dir: [0, -1, 0] })).toBeNull(); expect(readView({ ...view(1), zoom: NaN })).toBeNull(); expect(readExtras({ ALL: { t: 1 }, OTRO: view(1) }, 'x')).toEqual({ views: {}, light: 'auto' }); expect(readPredio(null).views).toEqual({}); });
  it('guarda en el servidor con la versión de base; si otro guardó antes, avisa y no pisa', async () => {
    let db: { version: number; updatedAt: string; updatedBy: string; value: unknown } | null = null;
    vi.stubGlobal('window', { Alas: { api: async (_p: string, o?: { method?: string; body?: { base: number; value: unknown } | string }) => {
      if (o?.method === 'PUT') { const b = (typeof o.body === 'string' ? JSON.parse(o.body) : o.body) as { base: number; value: unknown }; if (b.base !== (db?.version ?? 0)) return { status: 409, ok: false, data: { ok: false, reason: 'version' } }; db = { version: (db?.version ?? 0) + 1, updatedAt: '2026-12-24T10:00:00Z', updatedBy: 'admin', value: b.value }; return { status: 200, ok: true, data: { ok: true, ready: true, canEdit: true, data: db } }; }
      return { status: 200, ok: true, data: { ok: true, ready: true, canEdit: true, data: db } }; } } });
    try {
      await cargarPredio(); expect(usePredio.getState().canEdit).toBe(true); const r = await guardarPredio({ plan: null, views: { ALL: view(3) }, light: 'dia' }, 0); expect(r).toEqual({ ok: true, donde: 'servidor' }); expect(startView('ALL')?.zoom).toBe(3); expect(usePredio.getState().version).toBe(1);
      const r2 = await guardarPredio({ plan: null, views: {}, light: 'auto' }, 0); expect(r2.ok).toBe(false); expect(!r2.ok && r2.conflicto).toBe(true); expect((db as unknown as { version: number }).version).toBe(1);
    } finally { vi.unstubAllGlobals(); setSharedViews({}, 0); }
  });
});
