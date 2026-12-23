/* El 23 dic 2026 el mapa se caía al cambiar sola la calidad: dispose={null} en un <primitive> pisa la función de limpieza
 * del propio objeto y, al desmontarlo, fallaba. React Three Fiber nunca limpia los <primitive>, así que no hace falta. */
import { expect, it } from 'vitest';
const files = import.meta.glob('./*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
it('ningún <primitive> anula su propia limpieza', () => { expect(Object.keys(files).length).toBeGreaterThan(10); expect(Object.entries(files).filter(([, s]) => /<primitive[^>]*dispose=\{null\}/.test(s)).map(([f]) => f)).toEqual([]); });
