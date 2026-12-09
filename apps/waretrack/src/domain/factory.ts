/** Stock del almacén de fábrica. Todavía no hay fuente conectada (SAP / Excel de fábrica): en modo DEMO se muestran
 *  estos números DE EJEMPLO, siempre marcados como DEMO; con datos reales no hay números (la UI dice "Sin datos"). */
export interface FactoryStock { units: number; value: number; over: number; overV: number; crit: number }

export const FACTORY_DEMO: FactoryStock = { units: 12_480, value: 2_315_640_000, over: 4, overV: 286_400_000, crit: 2 };

export const factoryStock = (mode: 'demo' | 'real'): FactoryStock | null => (mode === 'demo' ? FACTORY_DEMO : null);
