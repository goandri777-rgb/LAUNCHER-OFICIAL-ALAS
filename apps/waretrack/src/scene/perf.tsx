/* Medición de rendimiento del 3D (solo en desarrollo).
 * - PerfProbe va dentro del <Canvas>: cuenta llamadas de dibujo, triángulos, geometrías, texturas y
 *   programas de TODO el cuadro (incluye el pase de sombras y el posproceso) y mide el intervalo real
 *   entre cuadros (FPS, p95 y peor cuadro = trabas).
 * - PerfOverlay va fuera del Canvas y muestra los valores.
 * Se activa con ?perf=1 en la URL o con Ctrl+Shift+P. Los valores quedan en window.__wtPerf para las pruebas. */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';

export interface PerfStats {
  fps: number; avgMs: number; p95Ms: number; maxMs: number; frames: number;
  calls: number; tris: number; geos: number; texs: number; progs: number; heapMB: number | null;
  tier: string; idle: boolean;
}
export const perf: PerfStats = { fps: 0, avgMs: 0, p95Ms: 0, maxMs: 0, frames: 0, calls: 0, tris: 0, geos: 0, texs: 0, progs: 0, heapMB: null, tier: '—', idle: false };
const gaps: number[] = []; let last = 0; let lastFrameAt = 0;

export const perfEnabled = () => import.meta.env.DEV && (/[?&]perf=1/.test(location.search) || localStorage.getItem('wt-perf') === '1');

export function PerfProbe({ tier }: { tier: string }) {
  const gl = useThree(s => s.gl); const scene = useThree(s => s.scene);
  useEffect(() => { (window as unknown as { __wtScene: unknown }).__wtScene = scene; }, [scene]);
  useEffect(() => { gl.info.autoReset = false; (window as unknown as { __wtPerf: PerfStats }).__wtPerf = perf; return () => { gl.info.autoReset = true; }; }, [gl]);
  useEffect(() => { perf.tier = tier; }, [tier]);
  useFrame(() => {
    const now = performance.now();
    if (last) { gaps.push(now - last); if (gaps.length > 240) gaps.shift(); }
    last = now; lastFrameAt = now; perf.frames++;
    // lo acumulado corresponde al cuadro anterior completo (escena + sombras + posproceso)
    perf.calls = gl.info.render.calls; perf.tris = gl.info.render.triangles;
    perf.geos = gl.info.memory.geometries; perf.texs = gl.info.memory.textures; perf.progs = gl.info.programs?.length ?? 0;
    gl.info.reset();
  });
  return null;
}

function summarize() {
  if (gaps.length) {
    const s = [...gaps].sort((a, b) => a - b); const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    perf.avgMs = avg; perf.fps = 1000 / avg; perf.p95Ms = s[Math.floor(s.length * 0.95)]; perf.maxMs = s[s.length - 1];
  }
  perf.idle = performance.now() - lastFrameAt > 600;
  const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory; perf.heapMB = m ? m.usedJSHeapSize / 1048576 : null;
}
/** Reinicia la ventana de medición (para medir una vista concreta). */
export function perfReset() { gaps.length = 0; last = 0; perf.frames = 0; }
if (typeof window !== 'undefined') (window as unknown as { __wtPerfReset: () => void; __wtPerfSummarize: () => void }).__wtPerfReset = perfReset;
if (typeof window !== 'undefined') (window as unknown as { __wtPerfSummarize: () => void }).__wtPerfSummarize = summarize;

export function PerfOverlay() {
  const [on, setOn] = useState(perfEnabled); const [, tick] = useState(0);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const k = (e: KeyboardEvent) => { if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'p') { const v = localStorage.getItem('wt-perf') === '1' ? '0' : '1'; localStorage.setItem('wt-perf', v); setOn(v === '1'); } };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  useEffect(() => { if (!on) return; const id = setInterval(() => { summarize(); tick(n => n + 1); }, 500); return () => clearInterval(id); }, [on]);
  if (!on) return null;
  const tone = perf.idle ? 'text-sky-300' : perf.fps >= 50 ? 'text-emerald-300' : perf.fps >= 30 ? 'text-amber-300' : 'text-red-300';
  const R = (a: string, b: string) => <div className="flex justify-between gap-4"><span className="text-slate-400">{a}</span><span className="tabular-nums">{b}</span></div>;
  return <div className="pointer-events-none absolute bottom-[150px] left-4 z-50 w-[200px] rounded-xl bg-slate-900/85 px-3 py-2 font-mono text-[11px] text-white shadow-lg">
    <div className={`mb-1 font-bold ${tone}`}>{perf.idle ? 'En reposo (sin redibujar)' : `${perf.fps.toFixed(0)} FPS`}</div>
    {R('cuadro prom.', `${perf.avgMs.toFixed(1)} ms`)}{R('cuadro p95', `${perf.p95Ms.toFixed(1)} ms`)}{R('peor cuadro', `${perf.maxMs.toFixed(0)} ms`)}
    {R('dibujos', String(perf.calls))}{R('triángulos', `${(perf.tris / 1000).toFixed(0)} k`)}{R('geometrías', String(perf.geos))}{R('texturas', String(perf.texs))}{R('programas', String(perf.progs))}
    {R('memoria JS', perf.heapMB === null ? '—' : `${perf.heapMB.toFixed(0)} MB`)}{R('calidad', perf.tier)}
  </div>;
}
