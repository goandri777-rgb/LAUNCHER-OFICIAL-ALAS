/* Minimapa táctico (23 dic 2026, estilo juego de estrategia): el predio visto de arriba, los camiones en movimiento y el
 * recuadro de lo que mira la cámara. Tocarlo o arrastrar sobre él lleva la cámara ahí. Se pinta en un lienzo 2D común
 * unas 15 veces por segundo, desde el mismo ciclo de la escena; el fondo se dibuja una sola vez. */
import { useFrame, useThree } from '@react-three/fiber';
import { Map as MapIcon, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Dataset } from '../domain/types';
import { rts } from './rts';
import { units } from './traffic';
import { MAIN2, MAIN4, CROSS, ROAD_Z, planOf, propBox, siteBoxes, siteGeo, toWorld, type Box } from './yard';

const MAX_W = 148, MAX_H = 128, DPR = 2; const mini = { el: null as HTMLCanvasElement | null, bg: null as HTMLCanvasElement | null, box: { x0: 0, x1: 1, z0: 0, z1: 1 } as Box, k: 1 };

/** Área que muestra el minimapa: lo construido con un poco de calle a los costados. */
export function miniBox(ds: Dataset): Box {
  const plan = planOf(ds), geo = siteGeo(ds, plan); const bs = [...ds.warehouses.flatMap(w => siteBoxes(w, geo[w.id])), ...(plan.props ?? []).map(propBox)];
  return { x0: Math.min(...bs.map(b => b.x0)) - 12, x1: Math.max(...bs.map(b => b.x1)) + 12, z0: Math.min(...bs.map(b => b.z0)) - 8, z1: Math.max(ROAD_Z + 16, ...bs.map(b => b.z1)) + 4 };
}

/** left/bottom: los pone el mapa (al pie del área libre, o encima de la barra de botones si chocan); off: área libre muy angosta */
export function MiniMap({ ds, left, bottom = 20, off = false }: { ds: Dataset; left: number; bottom?: number; off?: boolean }) {
  const [open, setOpen] = useState(() => { try { return localStorage.getItem('waretrack-alas:minimapa') !== '0'; } catch { return true; } });
  const toggle = (v: boolean) => { setOpen(v); try { localStorage.setItem('waretrack-alas:minimapa', v ? '1' : '0'); } catch { /* sin espacio */ } };
  const ref = useRef<HTMLCanvasElement>(null); const box = useMemo(() => miniBox(ds), [ds]); const k = Math.min(MAX_W / (box.x1 - box.x0), MAX_H / (box.z1 - box.z0)); const W = Math.round((box.x1 - box.x0) * k), H = Math.round((box.z1 - box.z0) * k);
  useEffect(() => {
    if (!open || off) return; const bg = document.createElement('canvas'); bg.width = W * DPR; bg.height = H * DPR; const c = bg.getContext('2d')!; c.scale(DPR * k, DPR * k); c.translate(-box.x0, -box.z0);
    const plan = planOf(ds), geo = siteGeo(ds, plan); const rect = (b: Box, color: string) => { c.fillStyle = color; c.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0); };
    rect(box, '#EDF0F3'); for (const w of ds.warehouses) for (const b of siteBoxes(w, geo[w.id])) rect(b, '#DADEE4');
    const hw = plan.road.lanes === 4 ? MAIN4.hw : MAIN2.hw; rect({ x0: plan.road.from, x1: plan.road.to, z0: ROAD_Z - hw, z1: ROAD_Z + hw }, '#A9B0BB');
    for (const q of plan.cross) rect({ x0: q.x - CROSS.hw, x1: q.x + CROSS.hw, z0: ROAD_Z - q.up, z1: ROAD_Z + q.down }, '#A9B0BB');
    const COL: Record<string, string> = { corporativo: '#5E8CA6', fabrica: '#2456CC', pasto: '#8CC97A', muralla: '#8A93A0', tanque: '#2456CC', bobinas: '#8A93A0' };
    for (const p of plan.props ?? []) { const b = propBox(p); if (p.kind === 'muralla') { const m = 0.6; rect({ x0: b.x0 - m, x1: b.x1 + m, z0: b.z0 - m, z1: b.z1 + m }, COL.muralla); } else rect(b, COL[p.kind] ?? '#C3C8CF'); }
    for (const w of ds.warehouses) { const b = w.layout.building, g = geo[w.id]; const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => toWorld(g, { x: (x * b.w) / 2, z: (z * b.d) / 2, h: 0 })); c.fillStyle = '#2456CC'; c.beginPath(); P.forEach((q, i) => (i ? c.lineTo(q.x, q.z) : c.moveTo(q.x, q.z))); c.fill(); }
    Object.assign(mini, { el: ref.current, bg, box, k }); return () => { mini.el = mini.bg = null; };
  }, [open, off, ds, box, k, W, H]);
  const go = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); rts.goal = { x: box.x0 + (e.clientX - r.left) / k, z: box.z0 + (e.clientY - r.top) / k }; };
  // la altura la decide el mapa según dónde quedó la barra de botones (antes, saltos fijos a 1536 y 1760 px de ancho)
  const card = 'pointer-events-auto absolute rounded-2xl bg-white/95 shadow-card ring-1 ring-ink-200 max-md:hidden';
  if (off) return null;
  if (!open) return <button onClick={() => toggle(true)} title="Mostrar minimapa" aria-label="Mostrar minimapa" className={`${card} grid h-10 w-10 place-items-center text-ink-600 transition hover:text-brand-700 active:scale-90`} style={{ left, bottom }}><MapIcon size={17} /></button>;
  return <div className={`${card} group p-1`} style={{ left, bottom }}>
    <canvas ref={ref} width={W * DPR} height={H * DPR} style={{ width: W, height: H }} aria-label="Minimapa: tocá un punto para llevar la cámara" className="block cursor-crosshair touch-none rounded-xl"
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); go(e); }} onPointerMove={e => { if (e.buttons) go(e); }} />
    <button onClick={() => toggle(false)} title="Ocultar minimapa" aria-label="Ocultar minimapa" className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-white text-ink-500 opacity-0 shadow-card ring-1 ring-ink-200 transition hover:text-ink-900 focus-visible:opacity-100 group-hover:opacity-100"><X size={11} /></button>
  </div>;
}

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = new THREE.Vector3(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
/** Va dentro del <Canvas>: pinta camiones y recuadro de cámara. pad: píxeles tapados por paneles (izquierda, derecha). */
export function MiniMapPainter({ pad }: { pad: [number, number] }) {
  const camera = useThree(s => s.camera); const size = useThree(s => s.size); const last = useRef(0);
  useFrame(() => {
    const now = performance.now(); if (!mini.el || !mini.bg || now - last.current < 64) return; last.current = now;
    const c = mini.el.getContext('2d')!, { box, k } = mini; const X = (x: number) => (x - box.x0) * k, Z = (z: number) => (z - box.z0) * k;
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(mini.bg, 0, 0); c.setTransform(DPR, 0, 0, DPR, 0, 0);
    for (const u of units().values()) { c.fillStyle = u.mv ? '#FFFFFF' : '#CFE6F2'; c.strokeStyle = '#0B3F5C'; c.lineWidth = 1; c.beginPath(); c.arc(X((u.x0 + u.x1) / 2), Z((u.z0 + u.z1) / 2), 2.6, 0, 7); c.fill(); c.stroke(); }
    const wide = size.width >= 1280, l = wide ? (pad[0] / size.width) * 2 - 1 : -1, r = wide ? 1 - (pad[1] / size.width) * 2 : 1; const pts: [number, number][] = [];
    for (const [x, y] of [[l, 1], [r, 1], [r, -1], [l, -1]]) { ray.setFromCamera(ndc.set(x, y), camera); if (!ray.ray.intersectPlane(ground, hit)) return; pts.push([X(hit.x), Z(hit.z)]); }
    c.beginPath(); pts.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z))); c.closePath(); c.fillStyle = 'rgba(13,91,131,.10)'; c.fill(); c.strokeStyle = '#2456CC'; c.lineWidth = 1.4; c.stroke();
  });
  return null;
}
