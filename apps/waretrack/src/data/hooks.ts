import { useMemo } from 'react';
import { useStore, usePeriod } from './store';
import { analyze, makeCtx, overview, transferRecs, type ProductAnalysis } from '../domain/calc';
import type { Scope, WarehouseId } from '../domain/types';
import { WAREHOUSE_IDS } from '../domain/types';
import type { StatusMaps } from '../scene/Scene';

/** Totales e indicadores del alcance y filtros actuales (o de un alcance forzado). */
export function useOverview(scopeOverride?: Scope, ignoreFilters = false) {
  const ds = useStore(s => s.ds); const scope0 = useStore(s => s.scope); const categoryId = useStore(s => s.categoryId); const query = useStore(s => s.query);
  const period = usePeriod(); const scope = scopeOverride ?? scope0;
  return useMemo(() => overview(ds, { scope, period, categoryId: ignoreFilters ? null : categoryId, query: ignoreFilters ? '' : query }), [ds, scope, period, categoryId, query, ignoreFilters]);
}

/** Estado de cada producto en cada depósito (para colorear la escena 3D). */
export function useStatusMaps(): StatusMaps {
  const ds = useStore(s => s.ds); const period = usePeriod();
  return useMemo(() => {
    const out = {} as StatusMaps;
    for (const wh of WAREHOUSE_IDS) { const ctx = makeCtx(ds, wh, period); out[wh] = new Map(ds.products.map(p => [p.id, analyze(ctx, p).status])); }
    return out;
  }, [ds, period]);
}

/** Análisis de un producto en ALAS, Central y Luque-Sanber. */
export function useProductAnalysis(productId: string | null) {
  const ds = useStore(s => s.ds); const period = usePeriod();
  return useMemo(() => {
    const p = ds.products.find(x => x.id === productId); if (!p) return null;
    const r = {} as Record<'ALL' | WarehouseId, ProductAnalysis>;
    for (const sc of ['ALL', ...WAREHOUSE_IDS] as const) r[sc] = analyze(makeCtx(ds, sc, period), p);
    return { product: p, a: r };
  }, [ds, period, productId]);
}

export function useTransferRecs() {
  const ds = useStore(s => s.ds); const period = usePeriod();
  return useMemo(() => transferRecs(ds, period), [ds, period]);
}
