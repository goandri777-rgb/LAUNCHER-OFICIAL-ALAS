import { describe, expect, it } from 'vitest';
import { planFileName, planFromFile, planToFile, PLAN_MAX_BYTES } from './planFile';
import { defaultPlan } from '../scene/yard';
import type { SitePlan } from '../domain/types';

const WH = [{ id: 'CEN', name: 'Central' }, { id: 'LSB', name: 'Luque-Sanber' }];
// el estándar del mapa necesita el layout de los depósitos: se arma un plano a mano con la misma forma
const PLAN: SitePlan = {
  road: { from: -280, to: 280, lanes: 4 },
  cross: [{ id: 'c1', x: 0, up: 175, down: 0, round: true }],
  sites: { CEN: { x: -90, side: 'arriba', tower: 'izq' }, LSB: { x: 40, side: 'abajo', tower: null, street: 'c1', at: 60, cside: 'der', gateX: 5 } },
  props: [{ id: 'p1', kind: 'muralla', x: 0, z: -40, w: 120, d: 1, finish: 'gris' }],
  lamps: [{ id: 'l1', x: 10, z: 12 }],
};

describe('plano del predio: exportar e importar', () => {
  it('lo exportado se importa igual', () => {
    const r = planFromFile(planToFile(PLAN, new Date('2026-12-23T12:00:00Z')), WH);
    expect(r).toEqual({ ok: true, plan: PLAN });
  });
  it('acepta el plano solo, sin la envoltura', () => {
    const r = planFromFile(JSON.stringify(PLAN), WH);
    expect(r.ok).toBe(true);
  });
  it('descarta campos desconocidos', () => {
    const raw = JSON.parse(JSON.stringify(PLAN)); raw.extra = 'x'; raw.sites.CEN.color = 'rojo'; raw.cross[0].otro = 1;
    const r = planFromFile(JSON.stringify(raw), WH);
    expect(r).toEqual({ ok: true, plan: PLAN });
  });
  it('rechaza lo que no es un plano, con un mensaje claro', () => {
    const casos: [string, RegExp][] = [
      ['no es json', /JSON válido/],
      [JSON.stringify({ formato: 'otra-cosa', version: 1, plano: PLAN }), /no es un plano de Waretrack/],
      [JSON.stringify({ formato: 'waretrack-plano', version: 99, plano: PLAN }), /versión más nueva/],
      [JSON.stringify({ ...PLAN, road: { from: 10, to: -10 } }), /extremo derecho/],
      [JSON.stringify({ ...PLAN, sites: { CEN: PLAN.sites.CEN } }), /Falta la ubicación de Luque-Sanber/],
      [JSON.stringify({ ...PLAN, sites: { ...PLAN.sites, CEN: { x: 'a', side: 'arriba', tower: null } } }), /Central · posición/],
      [JSON.stringify({ ...PLAN, sites: { ...PLAN.sites, CEN: { x: 1, side: 'costado', tower: null } } }), /lado de la calle/],
      [JSON.stringify({ ...PLAN, sites: { ...PLAN.sites, LSB: { ...PLAN.sites.LSB, street: 'c9' } } }), /calle transversal que no está/],
      [JSON.stringify({ ...PLAN, cross: [PLAN.cross[0], PLAN.cross[0]] }), /mismo identificador/],
      [JSON.stringify({ ...PLAN, props: [{ id: 'p', kind: 'castillo', x: 0, z: 0, w: 1, d: 1 }] }), /Elemento 1 · tipo/],
      [JSON.stringify({ ...PLAN, cross: [{ id: 'c1', x: 0, up: -5, down: 0 }] }), /largo hacia arriba/],
      [JSON.stringify({ ...PLAN, road: { from: -280, to: 1e9 } }), /extremo derecho/],
    ];
    for (const [txt, msg] of casos) {
      const r = planFromFile(txt, WH);
      expect(r.ok, txt.slice(0, 60)).toBe(false);
      if (!r.ok) expect(r.error).toMatch(msg);
    }
  });
  it('rechaza archivos demasiado grandes', () => {
    const r = planFromFile(' '.repeat(PLAN_MAX_BYTES + 1), WH);
    expect(r.ok).toBe(false);
  });
  it('el plano estándar del mapa pasa la validación', () => {
    const ds = { warehouses: [
      { id: 'CEN', name: 'Central', layout: { building: { w: 120 }, showroom: 0 } },
      { id: 'LSB', name: 'Luque-Sanber', layout: { building: { w: 90 }, showroom: 0 } },
    ] } as unknown as Parameters<typeof defaultPlan>[0];
    const r = planFromFile(planToFile(defaultPlan(ds)), WH);
    expect(r.ok).toBe(true);
  });
  it('nombre del archivo con la fecha', () => {
    expect(planFileName(new Date(2026, 11, 3))).toBe('waretrack-plano-2026-12-03.json');
  });
});
