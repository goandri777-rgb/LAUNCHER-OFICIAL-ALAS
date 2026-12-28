/* Medición de rendimiento del 3D (solo en desarrollo).
 * - PerfProbe va dentro del <Canvas>: cuenta llamadas de dibujo, triángulos, geometrías, texturas y
 *   programas de TODO el cuadro (incluye el pase de sombras y el posproceso) y mide el intervalo real
 *   entre cuadros (FPS, p95 y peor cuadro = trabas).
 * Los valores quedan en window.__wtPerf para las pruebas de rendimiento. Con ?debug en la dirección (también en
 * producción) se ve además <DebugHud>: un panel chico con esos números y un botón para copiarlos. */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { still } from './still';

/** Panel de diagnóstico pedido con ?debug en la dirección. */
export const DEBUG_HUD = typeof location !== 'undefined' && /[?&]debug\b/.test(location.search);

export interface PerfStats {
  fps: number; avgMs: number; p95Ms: number; maxMs: number; frames: number;
  calls: number; tris: number; geos: number; texs: number; progs: number; heapMB: number | null;
  tier: string; idle: boolean; gpu: string;
}
export const perf: PerfStats = { fps: 0, avgMs: 0, p95Ms: 0, maxMs: 0, frames: 0, calls: 0, tris: 0, geos: 0, texs: 0, progs: 0, heapMB: null, tier: '—', idle: false, gpu: '—' };
const gaps: number[] = []; let last = 0; let lastFrameAt = 0;


export function PerfProbe({ tier }: { tier: string }) {
  const gl = useThree(s => s.gl); const scene = useThree(s => s.scene); const camera = useThree(s => s.camera); const controls = useThree(s => s.controls); const invalidate = useThree(s => s.invalidate); const advance = useThree(s => s.advance);
  // costo real de un cuadro (CPU + GPU), sin depender del ritmo de la pantalla: dibuja n cuadros seguidos y espera a la placa
  useEffect(() => { (window as unknown as { __wtBench: (n?: number) => number }).__wtBench = (n = 40) => {
    const c = gl.getContext(); const px = new Uint8Array(4); const wait = () => c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px);
    advance(performance.now()); wait(); const t = performance.now(); for (let i = 0; i < n; i++) { advance(performance.now()); wait(); } return (performance.now() - t) / n;
  }; }, [gl, advance]);
  useEffect(() => { (window as unknown as { __wtScene: unknown }).__wtScene = scene; (window as unknown as { __wtStill: unknown }).__wtStill = still; }, [scene]);
  // cámara y controles para encuadrar vistas fijas en las pruebas (capturas antes/después)
  useEffect(() => { (window as unknown as { __wtCam: unknown }).__wtCam = { camera, controls, invalidate }; }, [camera, controls, invalidate]);
  useEffect(() => { gl.info.autoReset = false; (window as unknown as { __wtPerf: PerfStats; __wtGL: unknown }).__wtPerf = perf; (window as unknown as { __wtGL: unknown }).__wtGL = gl; return () => { gl.info.autoReset = true; }; }, [gl]);
  useEffect(() => { perf.tier = tier; }, [tier]);
  useEffect(() => { const c = gl.getContext(); const x = c.getExtension('WEBGL_debug_renderer_info'); perf.gpu = String(x ? c.getParameter(x.UNMASKED_RENDERER_WEBGL) : c.getParameter(c.RENDERER)).replace(/^ANGLE \((.*)\)$/, '$1'); }, [gl]);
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

/** Panel de diagnóstico (?debug): se actualiza cada medio segundo. Arriba a la izquierda, sin tapar los controles. */
export function DebugHud() {
  const [s, setS] = useState<PerfStats>({ ...perf }); const [ok, setOk] = useState(false);
  useEffect(() => { const t = setInterval(() => { summarize(); setS({ ...perf }); }, 500); return () => clearInterval(t); }, []);
  const tone = s.idle ? 'text-ink-400' : s.fps >= 50 ? 'text-emerald-600' : s.fps >= 30 ? 'text-amber-600' : 'text-red-600';
  const row = (l: string, v: string) => <div className="flex justify-between gap-4"><span className="text-ink-400">{l}</span><b className="tabular-nums text-ink-800">{v}</b></div>;
  const n = (v: number) => Math.round(v).toLocaleString('es-PY');
  const copy = () => { void navigator.clipboard?.writeText(JSON.stringify({ ...s, url: location.href, at: new Date().toISOString() }, null, 1)).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); }); };
  return <div className="pointer-events-auto absolute left-4 top-[90px] z-20 w-[210px] rounded-xl bg-white/95 p-3 font-mono text-[11px] shadow-card ring-1 ring-ink-200">
    <div className="mb-1.5 flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-[0.12em] text-brand-600">Diagnóstico 3D</span><button onClick={copy} className="rounded-md px-1.5 py-0.5 text-[10px] font-bold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">{ok ? 'Copiado' : 'Copiar'}</button></div>
    <div className={`text-[22px] font-extrabold leading-none ${tone}`}>{s.idle ? 'en pausa' : `${s.fps.toFixed(0)} FPS`}</div>
    <div className="mt-2 space-y-0.5">
      {row('cuadro típico', `${s.avgMs.toFixed(1)} ms`)}{row('p95', `${s.p95Ms.toFixed(1)} ms`)}{row('peor', `${s.maxMs.toFixed(0)} ms`)}
      {row('llamadas', n(s.calls))}{row('triángulos', n(s.tris))}{row('shaders', n(s.progs))}{row('geometrías', n(s.geos))}{row('texturas', n(s.texs))}
      {row('memoria JS', s.heapMB === null ? '—' : `${n(s.heapMB)} MB`)}{row('calidad', s.tier)}
    </div>
    <div className="mt-1.5 truncate text-[10px] text-ink-400" title={s.gpu}>{s.gpu}</div>
  </div>;
}
