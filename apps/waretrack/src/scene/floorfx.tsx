/* Marcas de neumáticos sobre el piso (23 dic 2026, elegido por el usuario): una sola llamada de dibujo. Solo visual. */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { simNow } from './sim';
import { lay, trail, type Trail } from './skid';
import { units } from './traffic';
import { TOY } from './yard';

const inst = (n: number, attrs: Record<string, number>, usage: THREE.Usage) => { const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(2, 2); g.index = p.index; g.setAttribute('position', p.getAttribute('position')); g.instanceCount = 0;
  for (const k in attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * attrs[k]), attrs[k]).setUsage(usage)); return g; };
const at = (g: THREE.InstancedBufferGeometry, k: string) => g.getAttribute(k) as THREE.InstancedBufferAttribute;
const decal = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 };

/* ───────── Marcas de neumáticos ───────── */
const MAXS = 1200, FADE = 60, AXLE_Z = 2.15, DUAL = 1.02;
function Skids() {
  const g = useMemo(() => inst(MAXS, { aA: 4, aB: 4, aT: 1 }, THREE.DynamicDrawUsage), []); const trails = useRef(new Map<string, Trail>()), next = useRef(0), total = useRef(0);
  const mat = useMemo(() => new THREE.ShaderMaterial({ ...decal, uniforms: { uT: { value: 0 } },
    // aA: puntas x0 z0 x1 z1 · aB: rumbo y fuerza en cada punta · aT: cuándo se marcó. Se va borrando sola en la placa.
    vertexShader: `attribute vec4 aA; attribute vec4 aB; attribute float aT; uniform float uT; varying float w; varying vec2 q; void main(){ float e = step(0.0, position.y); vec2 p = mix(aA.xy, aA.zw, e); float h = mix(aB.x, aB.z, e); w = mix(aB.y, aB.w, e) * clamp(1.0 - (uT - aT) / ${FADE.toFixed(1)}, 0.0, 1.0);
      q = position.xy; p += vec2(cos(h), -sin(h)) * position.x * 0.62; gl_Position = projectionMatrix * viewMatrix * vec4(p.x, 0.07, p.y, 1.0); }`,
    // dos ruedas por lado: dos bandas con un hueco fino en el medio y bordes suaves
    fragmentShader: 'varying float w; varying vec2 q; void main(){ float x = abs(q.x); float b = smoothstep(0.06, 0.2, x) * (1.0 - smoothstep(0.72, 1.0, x)); float a = b * w * 0.2; if (a < 0.003) discard; gl_FragColor = vec4(0.03, 0.035, 0.05, a); }',
    side: THREE.DoubleSide }), []);
  useEffect(() => () => { g.dispose(); mat.dispose(); }, [g, mat]);
  useFrame(() => {
    const now = simNow(); mat.uniforms.uT.value = now; const A = at(g, 'aA'), B = at(g, 'aB'), T = at(g, 'aT'); let wrote = false;
    for (const [id, u] of units()) {
      const L = Math.hypot(u.x1 - u.x0, u.z1 - u.z0) || 1, fx = (u.x1 - u.x0) / L, fz = (u.z1 - u.z0) / L, h = Math.atan2(fx, fz), x = u.x0 + fx * AXLE_Z * TOY, z = u.z0 + fz * AXLE_Z * TOY;
      const t = trails.current.get(id); if (!t) { trails.current.set(id, trail(x, z, h)); continue; } const m = lay(t, x, z, h); if (!m) continue;
      for (const s of [-1, 1]) { const i = next.current++ % MAXS, o = s * DUAL * TOY; A.setXYZW(i, m.x0 + Math.cos(m.h0) * o, m.z0 - Math.sin(m.h0) * o, m.x1 + Math.cos(m.h1) * o, m.z1 - Math.sin(m.h1) * o); B.setXYZW(i, m.h0, m.s0, m.h1, m.s1); T.setX(i, now); total.current = Math.min(MAXS, total.current + 1); }
      wrote = true;
    }
    if (trails.current.size > 60) for (const id of trails.current.keys()) if (!units().has(id)) trails.current.delete(id);
    g.instanceCount = total.current; if (wrote) A.needsUpdate = B.needsUpdate = T.needsUpdate = true; // solo cuando hay una marca nueva
  });
  return <mesh geometry={g} material={mat} frustumCulled={false} renderOrder={1} raycast={() => null} />;
}
export function FloorFx() { return <Skids />; }
