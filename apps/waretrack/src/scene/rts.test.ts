import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { demoDataset } from '../domain/seed';
import { mergeRects, type Rect } from './movers';
import { along, backInside, carry, damp, flightAt, flightDur, glide, mapKey, motion, onFlight, motionEnd, motionFrame, moveDpr, moveGpu, moveScale, rts, sharpDpr, zoomAbout } from './rts';
import { routeAhead, truckDrive, truckSim } from './sim';
import { AXLE } from './yard';

describe('vuelo al entrar y salir de un almacén', () => {
  it('arranca y frena sin tirones, y nunca va más del doble de la velocidad media', () => {
    const N = 400, v = Array.from({ length: N }, (_, i) => (glide((i + 1) / N) - glide(i / N)) * N);
    expect([glide(0), glide(0.5), glide(1), glide(2)]).toEqual([0, 0.5, 1, 1]);
    expect(Math.min(...v)).toBeGreaterThanOrEqual(0); expect(Math.max(...v)).toBeLessThan(1.9); expect(v[0]).toBeLessThan(0.01); expect(v[N - 1]).toBeLessThan(0.01);
  });
  it('con el zoom de una vista a la otra, la cámara va en línea recta', () => {
    // distancia = 1/zoom; mirando siempre en la misma dirección, la posición tiene que quedar sobre la recta entre las dos puntas
    for (const [z0, z1] of [[2, 9], [9, 2], [5, 5.01]]) for (const k of [0, 0.2, 0.5, 0.8, 1]) {
      const T = 40 * along(k, z0, z1), d = 100 / (z0 * (z1 / z0) ** k); const w = (d - 100 / z0) / (100 / z1 - 100 / z0); expect(T).toBeCloseTo(40 * w, z1 === 5.01 ? 0 : 6);
    }
  });
  it('un vuelo cortado sigue con la velocidad que traía y la pierde del todo al llegar', () => {
    expect(carry(0)).toBe(0); expect(carry(1e-4) / 1e-4).toBeCloseTo(1, 2); expect(carry(1)).toBe(0); expect(carry(0.999)).toBeLessThan(1e-6);
  });
  it('dura más cuanto más lejos va, entre 1,1 y 1,75 s', () => {
    expect(flightDur(5, 5, 0, 0)).toBe(1.1); expect(flightDur(1, 60, 20, 3)).toBe(1.75); expect(flightDur(2, 8, 4, 0)).toBeGreaterThan(flightDur(4, 8, 1, 0));
  });
  it('avisa una sola vez; "llego" también despierta a quien esperaba "cerca"', () => {
    const o: string[] = []; onFlight('cerca', () => o.push('a')); onFlight('llego', () => o.push('b')); onFlight('cerca', () => o.push('x'))();
    flightAt('cerca'); expect(o).toEqual(['a']); onFlight('cerca', () => o.push('c')); flightAt('llego'); flightAt('llego'); expect(o).toEqual(['a', 'b', 'c']);
  });
});

describe('cámara de estrategia', () => {
  it('el zoom deja quieto en pantalla el punto que está bajo el cursor', () => {
    const cam = new THREE.PerspectiveCamera(24, 16 / 9, 1, 5000), T = new THREE.Vector3(10, 0, -20); cam.position.set(210, 180, 200); cam.lookAt(T); cam.updateMatrixWorld();
    const A = new THREE.Vector3(35, 0, 12), before = A.clone().project(cam); zoomAbout(cam.position, T, A, 0.4); cam.lookAt(T); cam.updateMatrixWorld(); const after = A.clone().project(cam);
    expect(after.x).toBeCloseTo(before.x, 6); expect(after.y).toBeCloseTo(before.y, 6); expect(T.y).toBe(0);
  });
  it('la suavidad no depende de la cantidad de cuadros', () => {
    const run = (fps: number) => { let v = 0; for (let i = 0; i < fps; i++) v += (1 - v) * damp(3, 1 / fps); return v; };
    expect(run(30)).toBeCloseTo(run(144), 6);
  });
  it('no deja irse del predio', () => {
    const b = { x0: -10, x1: 10, z0: -5, z1: 5 };
    expect(backInside({ x: 0, z: 0 }, b)).toEqual({ x: 0, z: 0 }); expect(backInside({ x: 14, z: -9 }, b)).toEqual({ x: -4, z: 4 });
  });
  describe('teclado', () => {
    afterEach(() => { rts.keys = true; });
    const ev = (code: string, o = {}) => ({ code, ctrlKey: false, metaKey: false, altKey: false, target: null, ...o });
    it('mueve con WASD y flechas, y no pisa los atajos ni los campos de texto', () => {
      expect(mapKey(ev('KeyW'))).toBe('up'); expect(mapKey(ev('ArrowLeft'))).toBe('left'); expect(mapKey(ev('KeyP'))).toBeNull();
      expect(mapKey(ev('KeyS', { ctrlKey: true }))).toBeNull(); expect(mapKey(ev('KeyA', { target: { closest: () => ({}) } }))).toBeNull();
    });
    it('no hace nada con una tabla abierta', () => { rts.keys = false; expect(mapKey(ev('KeyW'))).toBeNull(); });
  });
  it('baja la resolución del próximo movimiento solo si se perdieron cuadros, con un piso', () => {
    const px = motion.px, play = (n: number, bad: number) => { for (let i = 0; i < n; i++) motionFrame(i >= n - bad ? 0.033 : 0.0167); motionEnd(); };
    try {
      expect(moveDpr(800, 600)).toBe(1); expect(moveDpr(1920, 1080)).toBe(1); // al pasear no baja la nitidez (pedido del usuario, 23 dic 2026)
      play(80, 3); expect(motion.px).toBe(px); play(10, 10); expect(motion.px).toBe(px); // pocos tropiezos o un movimiento cortísimo: igual
      play(80, 20); expect(motion.px).toBeCloseTo(px * 0.72, 3); for (let i = 0; i < 20; i++) play(80, 40); expect(motion.px).toBe(0.9e6); expect(moveDpr(1920, 1080)).toBe(0.85); // y con cuadros perdidos, nunca menos del 85 %
      motion.px = px; motion.fly = true; expect(moveDpr(1920, 950)).toBe(0.85); play(80, 40); expect(motion.px).toBe(px); expect(moveDpr(1920, 950)).toBe(1); play(80, 40); expect(motion.px).toBeLessThan(px); // un vuelo no cuenta; el movimiento siguiente, sí
    } finally { motion.px = px; }
  });
  it('en movimiento: completo si a la placa le sobra, y sin saltar de una escala a otra', () => {
    const { ms, full } = moveGpu, px = motion.px; try { motion.px = 0.9e6; // equipo que ya perdió cuadros
      moveGpu.ms = Infinity; moveGpu.full = false; expect(moveScale(1920, 950)).toBe(0.85); // todavía no se sabe: la liviana
      moveGpu.ms = 12; expect(moveScale(1920, 950)).toBe(0.85); moveGpu.ms = 6; expect(moveScale(1920, 950)).toBe(1);
      moveGpu.ms = 10; expect(moveScale(1920, 950)).toBe(1); moveGpu.ms = 14; expect(moveScale(1920, 950)).toBe(0.85); // con margen entre subir y bajar
      const k = moveScale(2560, 1440); expect(2560 * 1440 * k * k).toBeCloseTo(1.5e6, -2); // monitor grande: nunca más píxeles que en 1080p
    } finally { moveGpu.ms = ms; moveGpu.full = full; motion.px = px; }
  });
  it('el lienzo usa los píxeles reales de la pantalla, también con zoom del navegador', () => {
    expect(sharpDpr(1920, 950, 1)).toBe(1); expect(sharpDpr(1536, 760, 1.25)).toBe(1.25); expect(sharpDpr(2133, 1055, 0.9)).toBe(1); // 100 %, 125 % y 90 %
    const k = sharpDpr(1920, 1080, 2); expect(1920 * 1080 * k * k).toBeLessThanOrEqual(2.1e6 * 1.001); // pantalla 4K: con tope, para no perder fluidez
  });
});

describe('zonas que se vuelven a suavizar', () => {
  const inside = (a: Rect, b: Rect) => a.x0 >= b.x0 && a.y0 >= b.y0 && a.x1 <= b.x1 && a.y1 <= b.y1;
  it('junta sin perder ninguna y respeta el máximo', () => {
    const list = Array.from({ length: 20 }, (_, i) => ({ x0: (i * 37 % 90) / 100, y0: (i * 53 % 90) / 100, x1: (i * 37 % 90) / 100 + 0.05, y1: (i * 53 % 90) / 100 + 0.04 }));
    const out = mergeRects(list, 5); expect(out.length).toBeLessThanOrEqual(5); for (const r of list) expect(out.some(o => inside(r, o))).toBe(true);
  });
  it('vacío queda vacío', () => { expect(mergeRects([], 5)).toEqual([]); });
});

describe('recorrido por delante', () => {
  const ds = demoDataset('2026-12-04'); const trucks = ds.trucks.filter(t => t.status === 'en_muelle' && t.dock);
  it('arranca donde está el camión, se acorta al avanzar y termina en el muelle o en la calle', () => {
    let seen = 0;
    for (const t of trucks) for (let now = 0; now < 400; now += 0.5) {
      const s = truckSim(t, ds, now), legs = routeAhead(s), d = truckDrive(s);
      if (s.phase === 'operando' || s.phase === 'fuera') { expect(legs).toEqual([]); continue; }
      if (!d) continue; seen++;
      const L = legs[0], p = L.path.c.getPointAt(Math.min(1, L.from / L.path.len)); // eje trasero del camión
      expect(Math.hypot(p.x - (d.x + Math.sin(d.h) * AXLE), p.z - (d.z + Math.cos(d.h) * AXLE))).toBeLessThan(0.05);
      for (const l of legs) expect(l.to).toBeGreaterThanOrEqual(l.from);
      if (s.phase !== 'saliendo' && s.phase !== 'listo') expect(legs[legs.length - 1].path).toBe(s.plan!.route!.back);
    }
    expect(seen).toBeGreaterThan(50);
  });
});
