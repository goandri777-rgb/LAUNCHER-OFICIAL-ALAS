/* Vida del mapa (23 dic 2026): barra de carga sobre cada camión en operación, polvo al andar y humo de escape (exhaust.tsx). Solo visual: en el mapa lo
 * único que se toca son los almacenes (pedido del usuario, 23 dic 2026). Son muestras de la misma simulación (sim.ts): no
 * inventa estados ni modifica datos. Cada cosa es una sola llamada de dibujo instanciada, sin luces ni sombras. */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Dataset } from '../domain/types';
import { nightK } from './night';
import { progAt } from './dockops';
import { dockClock, isDemo, isRest, truckSim } from './sim';
import { units } from './traffic';
import { Exhaust } from './exhaust';
import { FloorFx } from './floorfx';
import { reduced } from '../ui/motion';

/* ───────── Barra de carga sobre el camión (tamaño fijo en pantalla) ───────── */
const MAXB = 24;
const quad = (n: number, attrs: Record<string, number>) => {
  const g = new THREE.InstancedBufferGeometry(); const p = new THREE.PlaneGeometry(1, 1); g.index = p.index; g.setAttribute('position', p.getAttribute('position')); g.instanceCount = 0;
  for (const k in attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * attrs[k]), attrs[k]).setUsage(THREE.DynamicDrawUsage)); return g;
};
function LoadBars({ ds }: { ds: Dataset }) {
  const size = useThree(s => s.size); const g = useMemo(() => quad(MAXB, { aP: 3, aV: 4 }), []); const show = useRef(new Map<string, number>());
  const mat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uV: { value: new THREE.Vector2(1, 1) }, uS: { value: new THREE.Vector2(50, 9) } },
    vertexShader: 'attribute vec3 aP; attribute vec4 aV; uniform vec2 uV; uniform vec2 uS; varying vec2 q; varying vec4 w; void main(){ q = position.xy * uS; w = aV; vec4 c = projectionMatrix * viewMatrix * vec4(aP, 1.0); vec2 s = floor((c.xy / c.w * 0.5 + 0.5) * uV) + 0.5; s += q; gl_Position = vec4((s / uV * 2.0 - 1.0) * c.w, c.z, c.w); }',
    // w: x = hechos (con la fracción del pallet en curso), y = total, z = 0 descarga / 1 carga, w = opacidad
    fragmentShader: `varying vec2 q; varying vec4 w; uniform vec2 uS;
      float box(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
      void main(){ vec2 h = uS * 0.5 - 0.5; float o = 1.0 - smoothstep(-0.5, 0.5, box(q, h, 3.0)); if (o * w.w < 0.01) discard;
        vec2 i = h - 2.0; float x = (q.x + i.x) / (2.0 * i.x); float n = max(1.0, w.y); float cw = 2.0 * i.x / n; float c = clamp(floor(x * n), 0.0, n - 1.0);
        vec2 lp = vec2(q.x + i.x - (c + 0.5) * cw, q.y); float seg = 1.0 - smoothstep(-0.5, 0.5, box(lp, vec2(cw * 0.5 - 0.6, i.y), 1.2));
        vec3 on = mix(vec3(0.93, 0.50, 0.03), vec3(0.03, 0.52, 0.28), w.z); float f = clamp(w.x - c, 0.0, 1.0); float lit = step(lp.x + cw * 0.5, f * cw);
        gl_FragColor = vec4(mix(vec3(0.98), mix(vec3(0.70, 0.75, 0.81), on, lit), seg), o * w.w); }`,
  }), []);
  useEffect(() => () => { g.dispose(); mat.dispose(); }, [g, mat]);
  useFrame((_, dt) => {
    mat.uniforms.uV.value.set(size.width, size.height); const P = g.getAttribute('aP') as THREE.InstancedBufferAttribute, V = g.getAttribute('aV') as THREE.InstancedBufferAttribute; let n = 0; const k = 1 - Math.exp(-Math.min(dt, 0.1) * 7);
    if (isDemo(ds)) for (const t of ds.trucks) { // camiones registrados: nadie informa los pallets, no se inventa un avance
      const u = units().get('sim:' + t.id); const s = u ? truckSim(t, ds) : null; const on = !!s && s.phase === 'operando' && !isRest();
      const a0 = show.current.get(t.id) ?? 0, a = a0 + ((on ? 1 : 0) - a0) * k; show.current.set(t.id, a); if (!u || !s || a < 0.02 || n >= MAXB) continue;
      P.setXYZ(n, u.x0 + (u.x1 - u.x0) * 0.62, 9.6, u.z0 + (u.z1 - u.z0) * 0.62); V.setXYZW(n, on ? Math.min(s.total ?? 0, dockClock(s) ? progAt(dockClock(s)!.cyc, s.t) : 0) : s.total ?? 0, s.total ?? 1, s.op === 'carga' ? 1 : 0, a); n++;
    }
    g.instanceCount = n; P.needsUpdate = V.needsUpdate = true;
  });
  return <mesh geometry={g} material={mat} frustumCulled={false} renderOrder={6} />;
}

/* ───────── Polvo al andar ───────── */
const MAXD = 72, LIFE = 1.25;
function Dust() {
  const g = useMemo(() => quad(MAXD, { aP: 3, aV: 2 }), []); const pool = useMemo(() => Array.from({ length: MAXD }, () => ({ x: 0, z: 0, vx: 0, vz: 0, r: 0, t: 9 })), []); const next = useRef(0); const seen = useRef(new Map<string, { x: number; z: number; d: number }>());
  const mat = useMemo(() => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uC: { value: new THREE.Color('#F4F2EE') } },
    vertexShader: 'attribute vec3 aP; attribute vec2 aV; varying vec2 q; varying float a; void main(){ q = position.xy * 2.0; a = aV.y; gl_Position = projectionMatrix * viewMatrix * vec4(aP.x + position.x * aV.x, aP.y, aP.z - position.y * aV.x, 1.0); }', // acostado sobre el piso: no se corta contra las murallas
    fragmentShader: 'varying vec2 q; varying float a; uniform vec3 uC; void main(){ float d = 1.0 - dot(q, q); if (d <= 0.0) discard; gl_FragColor = vec4(uC, d * d * a); }' }), []);
  useEffect(() => () => { g.dispose(); mat.dispose(); }, [g, mat]);
  const day = useMemo(() => new THREE.Color('#F4F2EE'), []), dark = useMemo(() => new THREE.Color('#4A5876'), []);
  useFrame((_, dt0) => {
    const dt = Math.min(dt0, 0.05); (mat.uniforms.uC.value as THREE.Color).copy(day).lerp(dark, nightK.v);
    if (!reduced()) for (const [id, u] of units()) {
      const s = seen.current.get(id); if (!s) { seen.current.set(id, { x: u.x0, z: u.z0, d: 0 }); continue; }
      const dx = u.x0 - s.x, dz = u.z0 - s.z, m = Math.hypot(dx, dz); s.x = u.x0; s.z = u.z0; if (m > 4 || m < 0.02) continue; // salto o maniobra lenta: sin polvo
      s.d += m; if (s.d < 1.5) continue; s.d = 0; const L = Math.hypot(u.x1 - u.x0, u.z1 - u.z0) || 1, fx = (u.x1 - u.x0) / L, fz = (u.z1 - u.z0) / L;
      for (const side of [-1, 1]) { const p = pool[next.current++ % MAXD]; const j = Math.random() - 0.5; p.x = u.x0 + fx * 3.2 - fz * side * 2 + j * 0.8; p.z = u.z0 + fz * 3.2 + fx * side * 2 + j * 0.8; p.vx = -fx * 0.9 - fz * side * 0.7; p.vz = -fz * 0.9 + fx * side * 0.7; p.r = 1.3 + Math.random() * 0.9; p.t = 0; }
    }
    const P = g.getAttribute('aP') as THREE.InstancedBufferAttribute, V = g.getAttribute('aV') as THREE.InstancedBufferAttribute; let n = 0;
    for (const p of pool) { if (p.t >= LIFE) continue; p.t += dt; const k = Math.min(1, p.t / LIFE); p.x += p.vx * dt; p.z += p.vz * dt; P.setXYZ(n, p.x, 0.25 + k * 0.5, p.z); V.setXY(n, p.r * (1 + 1.9 * k), 0.34 * Math.min(1, k * 8) * (1 - k) * (1 - k)); n++; }
    g.instanceCount = n; if (n) P.needsUpdate = V.needsUpdate = true;
  });
  return <mesh geometry={g} material={mat} frustumCulled={false} renderOrder={4} />;
}

export function Units({ ds }: { ds: Dataset }) { return <><LoadBars ds={ds} /><FloorFx /><Dust /><Exhaust /></>; }
