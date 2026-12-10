/* Medición de rendimiento del 3D (solo en desarrollo).
 * - PerfProbe va dentro del <Canvas>: cuenta llamadas de dibujo, triángulos, geometrías, texturas y
 *   programas de TODO el cuadro (incluye el pase de sombras y el posproceso) y mide el intervalo real
 *   entre cuadros (FPS, p95 y peor cuadro = trabas).
 * No se muestra en pantalla: los valores quedan en window.__wtPerf para las pruebas de rendimiento (solo en desarrollo). */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect } from 'react';

export interface PerfStats {
  fps: number; avgMs: number; p95Ms: number; maxMs: number; frames: number;
  calls: number; tris: number; geos: number; texs: number; progs: number; heapMB: number | null;
  tier: string; idle: boolean;
}
export const perf: PerfStats = { fps: 0, avgMs: 0, p95Ms: 0, maxMs: 0, frames: 0, calls: 0, tris: 0, geos: 0, texs: 0, progs: 0, heapMB: null, tier: '—', idle: false };
const gaps: number[] = []; let last = 0; let lastFrameAt = 0;


export function PerfProbe({ tier }: { tier: string }) {
  const gl = useThree(s => s.gl); const scene = useThree(s => s.scene); const camera = useThree(s => s.camera); const controls = useThree(s => s.controls); const invalidate = useThree(s => s.invalidate);
  useEffect(() => { (window as unknown as { __wtScene: unknown }).__wtScene = scene; }, [scene]);
  // cámara y controles para encuadrar vistas fijas en las pruebas (capturas antes/después)
  useEffect(() => { (window as unknown as { __wtCam: unknown }).__wtCam = { camera, controls, invalidate }; }, [camera, controls, invalidate]);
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

