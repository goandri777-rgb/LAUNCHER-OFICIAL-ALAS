/* Puente entre el mapa 3D y lo que se dibuja encima de él (Ajustes → Predio 3D y Vista de inicio). Fuera de React a
 * propósito, como rts.ts: la cámara cambia en cada cuadro y no debe volver a dibujar la escena.
 *  - `rig`: mover la cámara desde afuera (deslizadores, vistas listas, "ver como usuario").
 *  - `cam`, `el`, `free`: para pasar del mundo a la pantalla y al revés, con el área que no tapan los paneles. */
import { useSyncExternalStore } from 'react';
import type * as THREE from 'three';
import type { CamView } from './camView';

/** Giro y altura en grados; zoom = píxeles por metro en el punto que se mira; fov = lente en grados. */
export interface Pose { az: number; el: number; zoom: number; fov: number }
export type FrameKind = 'patio' | 'iso' | 'frontal' | 'arriba' | 'todo' | 'inicio';
export interface RigApi {
  /** la vista actual, para guardar */ view: () => CamView;
  pose: () => Pose;
  /** cambia lo indicado, sin animación y sin mover el punto que se mira */ set: (p: Partial<Pose>) => void;
  fly: (to: FrameKind | CamView, dur?: number) => void;
  /** ¿la cámara está en esa vista? (en vuelo hacia ella también cuenta) */ isAt: (to: FrameKind | CamView) => boolean;
  /** repite la llegada que ve el usuario al abrir el mapa */ replay: () => void;
  /** acerca o aleja con un vuelo corto */ step: (k: number) => void;
}
export const stage = {
  rig: null as RigApi | null, cam: null as THREE.PerspectiveCamera | null, el: null as HTMLCanvasElement | null,
  /** área sin paneles, en píxeles del lienzo */ free: { x: 0, y: 0, w: 0, h: 0 },
  /** lente elegido en Ajustes mientras se acomoda la cámara (null = el de la vista) */ lens: null as number | null,
  /** límites del acercamiento */ limits: { lo: 0, hi: 0 },
  n: 0,
};
const subs = new Set<() => void>();
export const stageMoved = () => { stage.n++; subs.forEach(f => f()); };
/** Vuelve a dibujar cuando se movió la cámara o cambió el tamaño (una vez por cuadro como mucho). */
export const useStageTick = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => stage.n);

/** Carteles de los almacenes: en Ajustes se ocultan mientras se edita el plano (el editor pone los suyos). */
let pins = true; const pinSubs = new Set<() => void>();
export const setStagePins = (v: boolean) => { if (v === pins) return; pins = v; pinSubs.forEach(f => f()); };
/** Los carteles de los almacenes vuelven cuando la cámara aterriza: recolocarlos en cada cuadro del vuelo le quitaba fluidez a la salida. */
let landed = true; const landSubs = new Set<() => void>();
export const setLanded = (v: boolean) => { if (v === landed) return; landed = v; landSubs.forEach(f => f()); };
export const useLanded = () => useSyncExternalStore(f => { landSubs.add(f); return () => { landSubs.delete(f); }; }, () => landed);
export const useStagePins = () => useSyncExternalStore(f => { pinSubs.add(f); return () => { pinSubs.delete(f); }; }, () => pins);
