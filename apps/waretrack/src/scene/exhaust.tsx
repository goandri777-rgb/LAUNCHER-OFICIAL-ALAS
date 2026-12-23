/* Humo de escape y aire de los frenos (23 dic 2026, pedido del usuario). Una sola llamada de dibujo para todos los
 * camiones: bocanadas que miran a la cámara, con borde deshilachado, más claras arriba. Va con el reloj de la simulación:
 * si el mapa se pausa, el humo queda suspendido. Cuándo y cuánto sale lo decide engine.ts. Solo visual. */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { reduced } from '../ui/motion';
import { engine, runEngine, type Engine } from './engine';
import { nightK } from './night';
import { TOY } from './yard';
import { simNow } from './sim';
import { units } from './traffic';

/** Punta del caño en el modelo del camión: atrás, debajo del paragolpes (pedido del usuario). Ver ChassisKit. */
export const PIPE = { x: 0.5, y: 0.38, z: -0.3 };
const MAX = 320, LEN = 9.3, WIND = { x: 0.95, z: -0.4 };
interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; g: number; t: number; T: number; a: number; c: number; s: number }
const geoOf = () => { const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(2, 2); g.index = p.index; g.setAttribute('position', p.getAttribute('position')); g.instanceCount = 0;
  for (const [k, n] of [['aP', 4], ['aV', 3]] as const) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n).setUsage(THREE.DynamicDrawUsage)); return g; };

export function Exhaust() {
  const g = useMemo(geoOf, []); const pool = useMemo<Puff[]>(() => Array.from({ length: MAX }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0, g: 0, t: 9, T: 1, a: 0, c: 0, s: 0 })), []);
  const next = useRef(0), clock = useRef<number | null>(null); const engines = useRef(new Map<string, Engine>());
  const mat = useMemo(() => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uN: { value: 0 } },
    // aP: centro y radio · aV: opacidad, qué tan oscuro (0 vapor … 1 hollín) y semilla
    vertexShader: 'attribute vec4 aP; attribute vec3 aV; varying vec2 q; varying vec3 v; void main(){ q = position.xy; v = aV; vec4 c = viewMatrix * vec4(aP.xyz, 1.0); c.xy += position.xy * aP.w; gl_Position = projectionMatrix * c; }',
    fragmentShader: `varying vec2 q; varying vec3 v; uniform float uN;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){ float r = dot(q, q); if (r >= 1.0) discard; vec2 p = q * 1.7 + v.z * 19.0; float k = n(p) * 0.65 + n(p * 2.3 + 7.0) * 0.35;
        float d = smoothstep(0.0, 0.5, (1.0 - r) - k * 0.5) * v.x; if (d < 0.004) discard;
        vec3 c = v.y < 0.0 ? vec3(0.92, 0.94, 0.97) : mix(vec3(0.38, 0.39, 0.42), vec3(0.06, 0.063, 0.07), v.y); c *= 0.72 + 0.5 * (q.y * 0.5 + 0.5) + 0.35 * (k - 0.5);
        gl_FragColor = vec4(mix(c, c * vec3(0.46, 0.52, 0.68), uN), d * mix(1.0, 0.75, uN)); }`,
  }), []);
  useEffect(() => () => { g.dispose(); mat.dispose(); }, [g, mat]);
  useFrame(() => {
    const now = simNow(), dt = clock.current === null ? 0 : Math.min(0.1, Math.max(0, now - clock.current)); clock.current = now; mat.uniforms.uN.value = nightK.v; if (reduced()) { g.instanceCount = 0; return; }
    const put = (x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number, gr: number, T: number, a: number, c: number) => { const p = pool[next.current++ % MAX]; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.r = r; p.g = gr; p.t = 0; p.T = T; p.a = a; p.c = c; p.s = Math.random(); };
    if (dt > 0) {
      for (const [id, u] of units()) {
        let e = engines.current.get(id); if (!e) { engines.current.set(id, (e = engine(u.x0, u.z0))); continue; }
        const px = e.x, pz = e.z, L = Math.hypot(u.x1 - u.x0, u.z1 - u.z0), o = runEngine(e, u.x0, u.z0, dt);
        if (L < LEN * TOY * 0.9 || (!o.n && !o.air)) continue; // apareciendo o yéndose: sin humo
        const fx = (u.x1 - u.x0) / L, fz = (u.z1 - u.z0) / L, sx = fz, sz = -fx, vx = (u.x0 - px) / dt, vz = (u.z0 - pz) / dt, j = () => Math.random() - 0.5;
        const x = u.x0 + (fx * PIPE.z + sx * PIPE.x) * TOY, z = u.z0 + (fz * PIPE.z + sz * PIPE.x) * TOY;
        const w = Math.max(0, (o.load - 0.22) / 0.78); // por encima de la marcha pareja: arranca o acelera
        for (let i = 0; i < o.n; i++) { const b = 1.4 + 2.6 * w + Math.random() * 0.5; // sale para atrás y recién después sube
          put(x + j() * 0.15, PIPE.y * TOY, z + j() * 0.15, vx * 0.12 - fx * b + j() * 0.4, 0.25 + 0.5 * w, vz * 0.12 - fz * b + j() * 0.4, 0.28 + 0.2 * w, 1.25 + 1.6 * w + Math.random() * 0.5, 1.1 + 1.6 * w + Math.random() * 0.5, 0.46 + 0.22 * w, 0.2 + 0.6 * w); }
        if (o.air) for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const b = 2.2 + i * 0.9; put(u.x0 + (fx * 4.2 + sx * s * 1.25) * TOY, 1.1, u.z0 + (fz * 4.2 + sz * s * 1.25) * TOY, sx * s * b + j() * 0.6, 0.35, sz * s * b + j() * 0.6, 0.35, 1.5, 0.55 + Math.random() * 0.2, 0.6, -1); }
      }
      if (engines.current.size > 60) for (const id of engines.current.keys()) if (!units().has(id)) engines.current.delete(id);
    }
    const P = g.getAttribute('aP') as THREE.InstancedBufferAttribute, V = g.getAttribute('aV') as THREE.InstancedBufferAttribute, drag = Math.exp(-dt * 1.7); let n = 0;
    for (const p of pool) { if (p.t >= p.T) continue; p.t += dt; const k = Math.min(1, p.t / p.T);
      p.vx = WIND.x + (p.vx - WIND.x) * drag; p.vz = WIND.z + (p.vz - WIND.z) * drag; p.vy = 0.9 + (p.vy - 0.9) * drag; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const r = p.r + p.g * Math.sqrt(k); P.setXYZW(n, p.x, Math.max(p.y, r * 0.85), p.z, r); // no se corta contra el piso
      V.setXYZ(n, p.a * Math.min(1, p.t * 14) * (1 - k) * (1 - k * 0.4), p.c * (1 - 0.5 * k), p.s); n++; }
    g.instanceCount = n; if (n) P.needsUpdate = V.needsUpdate = true;
  });
  return <mesh geometry={g} material={mat} frustumCulled={false} renderOrder={5} raycast={() => null} />;
}
