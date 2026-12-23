import { describe, expect, it } from 'vitest';
import { castOf, footOf, hull, type Pt } from './shadowGeo';

const xs = (p: Pt[]) => p.map(q => q[0]);
describe('sombras pre-calculadas', () => {
  it('la envolvente descarta los puntos interiores', () => expect(hull([[0, 0], [4, 0], [4, 4], [0, 4], [2, 2]])).toHaveLength(4));
  it('la sombra cae del lado opuesto al sol y crece con la altura', () => {
    const foot = footOf({ x: 0, z: 0, w: 10, d: 6 });
    const low = castOf({ foot, h: 5 }, [-10, 10, 0]), high = castOf({ foot, h: 12 }, [-10, 10, 0]);
    expect(Math.min(...xs(low))).toBe(-5); expect(Math.max(...xs(low))).toBe(10); expect(Math.max(...xs(high))).toBe(17);
  });
});
