/* Motor de cada camión (23 dic 2026, pedido del usuario: humo y detalles reales). Sale solo de cómo se mueve el camión en
 * pantalla: no inventa estados. Arranca al ponerse en marcha (bocanada oscura), echa humo según cuánto acelera, regula
 * mientras espera en una maniobra y se apaga a los segundos de quedar quieto (atracado). Sin dibujo, para poder probarlo. */
export interface Engine { x: number; z: number; v: number; a: number; still: number; on: boolean; boost: number; acc: number; ran: boolean }
/** Qué larga el motor en este cuadro: bocanadas de escape (cada una con su fuerza 0..1) y si soltó el freno de aire. */
export interface Out { n: number; load: number; air: boolean }
export const OFF_AFTER = 5, JUMP = 30;
export const engine = (x: number, z: number): Engine => ({ x, z, v: 0, a: 0, still: 99, on: false, boost: 0, acc: 0, ran: false });
const out: Out = { n: 0, load: 0, air: false };
/** Avanza el motor dt segundos con el camión en (x, z). Devuelve siempre el mismo objeto (se llama en cada cuadro). */
export function runEngine(e: Engine, x: number, z: number, dt: number): Out {
  out.n = 0; out.load = 0; out.air = false; if (dt <= 0) return out;
  const v = Math.hypot(x - e.x, z - e.z) / dt; e.x = x; e.z = z; if (v > JUMP) { e.v = e.a = 0; return out; } // apareció o volvió a la punta de la calle
  const v0 = e.v, k = 1 - Math.exp(-dt * 9); e.v += (v - e.v) * k; e.a += ((e.v - v0) / dt - e.a) * (1 - Math.exp(-dt * 5));
  const go = v > 0.12;
  if (go) { if (!e.on) { e.on = true; e.boost = 1; } e.still = 0; if (e.v > 0.9) e.ran = true; }
  else { e.still += dt; if (e.ran && e.v < 0.12) { e.ran = false; out.air = true; } if (e.still > OFF_AFTER) e.on = false; }
  if (!e.on) { e.acc = 0; return out; }
  out.load = Math.min(1, Math.max(e.boost, Math.max(0, e.a) * 0.55 + (e.v / 9) * 0.26)); e.boost = Math.max(0, e.boost - dt / 0.9);
  e.acc += dt * (4.5 + 13 * out.load); out.n = Math.min(3, Math.floor(e.acc)); e.acc -= Math.floor(e.acc); return out;
}
