/* Suavizado de bordes que solo trabaja donde hace falta (23 dic 2026, pedido del usuario: "fluidez pro").
 *
 * El SMAA es lo más caro del cuadro en una GT 710 (5-6 ms de 18) y recalculaba la pantalla entera en cada cuadro. Pero su
 * mapa de bordes solo cambia donde cambia la imagen, así que:
 *  - fuera del rectángulo de pantalla que ocupa el predio no se calcula nunca: es fondo liso, sin bordes;
 *  - con la cámara quieta se recalcula alrededor de lo que se mueve (camiones, montacargas, recorrido) más una franja
 *    vertical por cuadro, que renueva todo el predio unas 6 veces por segundo (luces, portones, lo que sea);
 *  - con la cámara en movimiento, el predio entero con una búsqueda más corta (el desenfoque de movimiento tapa la
 *    diferencia); al frenar, las franjas lo llevan a la calidad máxima en una fracción de segundo.
 * Quieta, la imagen es la misma que recalculando todo. */
import { useFrame, useThree } from '@react-three/fiber';
import { ClearPass, EdgeDetectionMaterial, EdgeDetectionMode, Effect, EffectAttribute, EffectMaterial, EffectPass, ShaderPass, SMAAEffect, SMAAPreset, SMAAWeightsMaterial } from 'postprocessing';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { area, mergeRects, movers, type Rect } from './movers';
import { still } from './still';
import { screenRect } from './screenRect';

const FULL: Rect = { x0: 0, y0: 0, x1: 1, y1: 1 };
const state = { region: { ...FULL }, dirty: [] as Rect[], /** todo lo que se dibuja en vivo, parado o no */ live: [] as Rect[], moving: true };
const PAD = 6, STRIPS = 10, MAX_RECTS = 5; // píxeles de margen · franjas · recálculos por cuadro
/** Tope por cuadro (parte de la pantalla). De cerca, un camión ocupa media pantalla: lo que no entra se rehace en el cuadro
 *  siguiente (16 ms después no se nota) y el mapa no pierde fluidez. */
const BUDGET = 0.09;

type Pass = { render: (r: THREE.WebGLRenderer, a: THREE.WebGLRenderTarget | null, b?: THREE.WebGLRenderTarget | null) => void };
type Guts = { renderTargetEdges: THREE.WebGLRenderTarget; renderTargetWeights: THREE.WebGLRenderTarget; clearPass: Pass; edgeDetectionPass: Pass; weightsPass: Pass; weightsMaterial: SMAAWeightsMaterial };

/** Lecturas de textura directas (sin gradiente): estas texturas no tienen niveles, así que el resultado es idéntico, pero la
 *  placa puede saltearse los píxeles sin borde. Con lecturas comunes el compilador de DirectX calculaba todos (aviso X3595). */
const direct = (m: THREE.ShaderMaterial) => { m.fragmentShader = '#undef texture2D\n#define texture2D(s, c) textureLod(s, c, 0.0)\n' + m.fragmentShader; m.needsUpdate = true; return m; };

export class RegionSMAA extends SMAAEffect {
  /** los pesos se limpian en cero (con alfa 1, como los bordes, el pase final mezclaría de más) */
  private zero = new ClearPass(true, false, false);
  /** búsqueda corta para la cámara en movimiento */
  private quick = new SMAAWeightsMaterial(); private quickPass = new ShaderPass(this.quick) as unknown as Pass;
  /** bordes por luminosidad: la mitad de lecturas que por color */
  private quickEdge = new EdgeDetectionMaterial(undefined, EdgeDetectionMode.LUMA); private quickEdgePass = new ShaderPass(this.quickEdge) as unknown as Pass;
  private strip = 0; private odd = false; private wait: Rect[] = []; private fine = false; private turn = 0; private w = 0; private h = 0; private settle = 0;
  constructor(preset: SMAAPreset) {
    super({ preset }); this.zero.overrideClearColor = new THREE.Color(0); this.zero.overrideClearAlpha = 0;
    direct(this.quick); direct((this as unknown as Guts).weightsMaterial); this.quickEdge.edgeDetectionThreshold = 0.07; this.quick.orthogonalSearchSteps = 4; this.quick.diagonalDetection = false; (this.quick as unknown as { cornerDetection: boolean }).cornerDetection = false;
  }
  update(gl: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget) {
    if (still.off.includes('a')) return;
    const g = this as unknown as Guts, E = g.renderTargetEdges, W = g.renderTargetWeights, R = state.region;
    if (!this.quick.areaTexture && g.weightsMaterial.areaTexture) { this.quick.areaTexture = g.weightsMaterial.areaTexture; this.quick.searchTexture = g.weightsMaterial.searchTexture; }
    if (this.w !== E.width || this.h !== E.height) { this.w = E.width; this.h = E.height; this.quick.setSize(E.width, E.height); this.quickEdge.setSize(E.width, E.height); this.settle = 2; }
    const run = (r: Rect, weights: Pass, edges = g.edgeDetectionPass) => {
      const x = Math.max(0, Math.floor(r.x0 * E.width) - PAD), y = Math.max(0, Math.floor(r.y0 * E.height) - PAD);
      const w = Math.min(E.width, Math.ceil(r.x1 * E.width) + PAD) - x, h = Math.min(E.height, Math.ceil(r.y1 * E.height) + PAD) - y; if (w <= 0 || h <= 0) return;
      E.scissor.set(x, y, w, h); W.scissor.set(x, y, w, h); edges.render(gl, input, E); weights.render(gl, E, W);
    };
    // en marcha y un par de cuadros más (el primero ya quieto): todo el predio
    if (state.moving) { this.settle = 2; this.wait = []; }
    if (this.settle > 0) {
      this.settle--; E.scissorTest = W.scissorTest = false; g.clearPass.render(gl, E); (this.zero as unknown as Pass).render(gl, W);
      E.scissorTest = W.scissorTest = true; run(R, this.quick.areaTexture ? this.quickPass : g.weightsPass, this.quickEdgePass); return;
    }
    // imagen quieta en calidad de estudio (still.tsx): lo fijo ya viene sin dientes; se borra lo calculado y solo se suaviza
    // lo que se mueve
    if (still.ready !== this.fine) {
      this.fine = still.ready; this.turn = 0;
      if (this.fine) { E.scissorTest = W.scissorTest = false; g.clearPass.render(gl, E); (this.zero as unknown as Pass).render(gl, W); E.scissorTest = W.scissorTest = true; for (const r of mergeRects(state.live, 8)) run(r, g.weightsPass); this.wait = []; return; }
    }
    // los vehículos parados: uno por cuadro, por si algo pasó por delante
    if (this.fine && state.live.length) state.dirty.push(state.live[this.turn++ % state.live.length]);
    E.scissorTest = W.scissorTest = true; const list = mergeRects([...this.wait, ...state.dirty], MAX_RECTS); let used = 0; this.wait = [];
    for (const r of list) { if (used > 0 && used + area(r) > BUDGET) { this.wait.push(r); continue; } used += area(r); run(r, g.weightsPass); }
    if (this.fine) return;
    this.odd = !this.odd; if (used > BUDGET / 2 && this.odd) return; // cuadro cargado: la franja espera al siguiente
    this.strip = (this.strip + 1) % STRIPS; const sw = (R.x1 - R.x0) / STRIPS, x0 = R.x0 + sw * this.strip; run({ x0, x1: x0 + sw, y0: R.y0, y1: R.y1 }, g.weightsPass);
  }
  dispose() { this.quick.dispose(); this.quickEdge.dispose(); super.dispose(); }
}

/** FXAA (Lottes): cinco lecturas para saber si hay borde y cuatro más solo donde lo hay. La luminosidad va en raíz cuadrada porque el
 *  búfer es lineal: sin eso no veía los bordes de las zonas oscuras. */
class QuickAA extends Effect {
  constructor() {
    super('QuickAA', /* glsl */ `
float qL(const in vec3 c) { return sqrt(dot(min(c, vec3(1.0)), vec3(0.299, 0.587, 0.114))); }
vec3 qT(const in vec2 p) { return textureLod(inputBuffer, p, 0.0).rgb; }
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  outputColor = inputColor;
  float nw = qL(qT(uv + vec2(-1.0, 1.0) * texelSize)), ne = qL(qT(uv + texelSize)), sw = qL(qT(uv - texelSize)), se = qL(qT(uv + vec2(1.0, -1.0) * texelSize)), m = qL(inputColor.rgb);
  float lo = min(m, min(min(nw, ne), min(sw, se))), hi = max(m, max(max(nw, ne), max(sw, se)));
  if (hi - lo < max(0.03, hi * 0.08)) return;
  vec2 d = vec2((nw + ne) - (sw + se), (nw + sw) - (ne + se));
  d = clamp(d / (min(abs(d.x), abs(d.y)) + max((nw + ne + sw + se) * 0.03125, 0.0078125)), -8.0, 8.0) * texelSize;
  vec3 a = 0.5 * (qT(uv - d / 6.0) + qT(uv + d / 6.0)), b = a * 0.5 + 0.25 * (qT(uv - d * 0.5) + qT(uv + d * 0.5)); float l = qL(b);
  outputColor.rgb = l < lo || l > hi ? a : b;
}`, { attributes: EffectAttribute.CONVOLUTION });
  }
}

/** Pase final. Con el mapa en movimiento la escena viene más chica (still.small): se suaviza a ese tamaño y se agranda acá, una sola
 *  vez, directo a la pantalla. En ese caso el suavizado es FXAA (una sola pasada, junto con el color): el SMAA son cuatro y costaba 4 ms de
 *  los 17 del cuadro en una GT 710. Apenas la cámara se detiene vuelve el camino completo. */
export class LastPass extends EffectPass {
  private quick: EffectPass; private warm = false;
  constructor(camera: THREE.Camera, smaa: RegionSMAA, ...color: Effect[]) { super(camera, smaa, ...color); this.quick = new EffectPass(camera, new QuickAA(), ...color); }
  initialize(gl: THREE.WebGLRenderer, alpha: boolean, type: THREE.TextureDataType) { super.initialize(gl, alpha, type); this.quick.initialize(gl, alpha, type); }
  dispose() { this.quick.dispose(); super.dispose(); }
  render(gl: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget, output: THREE.WebGLRenderTarget, dt?: number, stencil?: boolean) {
    const s = still.small, q = this.quick;
    // la primera vez se dibuja en un punto, para que el shader ya esté compilado cuando la cámara arranque
    if (!this.warm) { this.warm = true; const t = new THREE.WebGLRenderTarget(1, 1); q.renderToScreen = false; q.render(gl, input, t, dt); t.dispose(); }
    if (!s) { super.render(gl, input, output, dt, stencil); return; }
    q.renderToScreen = this.renderToScreen; (q.fullscreenMaterial as EffectMaterial).setSize(s.width, s.height); q.render(gl, s, output, dt, stencil);
  }
}

/** En cada cuadro, después de mover cámara y vehículos y antes del posproceso: qué zonas hay que recalcular.
 *  changing: la luz está cambiando (paso de día a noche), así que cambia toda la imagen. */
export function AARegion({ x0, x1, z0, z1, h = 24, changing }: { x0: number; x1: number; z0: number; z1: number; h?: number; changing?: () => boolean }) {
  const camera = useThree(s => s.camera); const box = useMemo(() => new THREE.Box3(new THREE.Vector3(x0, -1, z0), new THREE.Vector3(x1, h, z1)), [x0, x1, z0, z1, h]);
  const last = useRef(new THREE.Matrix4()), cur = useMemo(() => new THREE.Matrix4(), []), b = useMemo(() => new THREE.Box3(), []), frus = useMemo(() => new THREE.Frustum(), []), ball = useMemo(() => new THREE.Sphere(), []), prev = useRef<Rect[]>([]);
  useFrame(() => {
    camera.updateMatrixWorld(); cur.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    let mv = false; const p = last.current.elements, q = cur.elements; for (let i = 0; i < 16; i++) if (Math.abs(p[i] - q[i]) > 1e-6) { mv = true; break; } last.current.copy(cur);
    state.region = screenRect(camera, box); state.moving = mv || !!changing?.();
    // lo que está fuera de la vista no cuenta (23 dic 2026): un camión detrás de la cámara hacía rehacer la pantalla entera
    // en cada cuadro, y de cerca siempre hay alguno
    frus.setFromProjectionMatrix(cur);
    const now = state.moving ? [] : movers.filter(m => frus.intersectsSphere(ball.set(b.min.set(m.x, m.y, m.z), m.r * 1.3))).map(m => { b.min.set(m.x - m.r, m.y - m.r, m.z - m.r); b.max.set(m.x + m.r, m.y + m.r, m.z + m.r); return screenRect(camera, b); }).filter(r => area(r) > 0);
    if (still.on) state.live = still.live.filter(m => frus.intersectsSphere(ball.set(b.min.set(m.x, m.y, m.z), m.r * 1.3))).map(m => { b.min.set(m.x - m.r, m.y - m.r, m.z - m.r); b.max.set(m.x + m.r, m.y + m.r, m.z + m.r); return screenRect(camera, b); }).filter(r => area(r) > 0);
    // también donde estaba en el cuadro anterior: ahí quedó el borde viejo
    state.dirty = mergeRects([...now, ...prev.current], MAX_RECTS); prev.current = now; movers.length = 0;
  });
  return null;
}
