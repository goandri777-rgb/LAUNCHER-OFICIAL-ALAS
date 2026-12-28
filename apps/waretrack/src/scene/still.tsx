/* Imagen quieta en calidad de estudio (24 dic 2026, pedido del usuario: "renderizado y fluidez … algo espectacular").
 *
 * Con la cámara quieta, casi todo el cuadro es idéntico al anterior: edificios, calles, murallas, sombras. En lugar de
 * dibujarlo de nuevo, se guarda una vez (color y profundidad) y en cada cuadro solo se dibuja encima lo que se mueve
 * (camiones, montacargas, luces). Eso libera más de la mitad del cuadro en una GT 710, y ese tiempo se usa para refinar la
 * imagen guardada: se vuelve a dibujar corrida una fracción de píxel, muchas veces, y se promedia. El promedio da
 *  - bordes y líneas finas sin dientes (24 muestras por píxel; el suavizado común trabaja con una);
 *  - oclusión ambiental: rincones, juntas y el pie de cada cosa se oscurecen como en la realidad;
 *  - sombras de contacto del sol: aleros, muelles, pallets y murallas apoyan su sombra.
 * Se calcula de a franjas, así ningún cuadro se pasa de tiempo, y aparece fundida en menos de un segundo.
 * Con la cámara en movimiento lo fijo se dibuja en cada cuadro, sin refinar.
 *
 * Los vehículos dan sombra real y suave sobre todo lo fijo (piso, muelles, muros), quietos o en marcha.
 *
 * 28 dic 2026: también corre con mapa de sombras del sol (Equilibrado y Ultra). Ese mapa tiene SOLO lo fijo, así que se dibuja
 * una vez y se guarda: antes se rehacía cada uno o dos cuadros con todo el predio (unos 270 mil triángulos) aunque nada
 * hubiera cambiado. Se rehace cuando cambia el sol, el encuadre de la sombra o alguna pieza fija. */
import { useContext, useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { EffectComposerContext } from '@react-three/postprocessing';
import { RenderPass } from 'postprocessing';
import * as THREE from 'three';
import type { Rect } from './movers';
import { screenRect } from './screenRect';
import { sunPos, skyNow, nightK } from './night';
import { WORLD_S } from './atmosphere';
import { motionEnd, motionFrame, moveGpu, moveScale } from './rts';

/** Muestras por píxel, franjas por muestra (una por cuadro; si el cuadro no llega a 60, más finas) y cuadros quieta antes de empezar. */
const SAMPLES = 24, STRIPS = 3, MAX_STRIPS = 12, SETTLE = 2;
/** Cada cuántos cuadros se revisa qué piezas hay en la escena. */
const SCAN = 10;
/** Una cosa que se dibuja en vivo: su caja propia (centro y medio tamaño) y dónde está ahora. */
type Live = { o: THREE.Object3D; c: THREE.Vector3; e: THREE.Vector3; rig: boolean; x: number; y: number; z: number; r: number };
function locate(l: Live) { AT.copy(l.c).applyMatrix4(l.o.matrixWorld); l.x = AT.x; l.y = AT.y; l.z = AT.z; }
/** Lo lee el suavizado de bordes: la parte fija ya está lista y no necesita nada más. */
export const still = { ready: false, on: false, samples: 0, restarts: 0, why: '', /** pruebas de costo: letras de lo que se apaga */ off: '', /** la cámara (o la hora del día) está cambiando: se redibuja todo */ moving: false, /** cuadro en movimiento de las placas modestas (liviano y, si hace falta, más chico): el pase final (LastPass) lo suaviza y lo agranda. null = no hay */ small: null as THREE.WebGLRenderTarget | null, /** hasta cuándo no se refina: al aterrizar vuelven paneles y carteles, la placa es para eso */ calm: 0, /** el desenfoque de los vuelos va a leer la profundidad */ blur: false, tiles: 0, strips: 0, zones: 0, /** dónde está cada cosa que se dibuja en vivo (centro en el mundo y radio) */ live: [] as Live[] };

const VERT = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** muestra → promedio: suma la luz ambiental tapada y la sombra de contacto de esta muestra */
const RESOLVE = /* glsl */ `
precision highp float; precision highp sampler2D;
varying vec2 vUv; uniform sampler2D tColor; uniform sampler2D tDepth; uniform mat4 uP; uniform mat4 uIP; uniform vec3 uSun; uniform vec2 uPx; uniform float uN; uniform float uW; uniform vec2 uK;
vec3 at(vec2 uv) { vec4 q = uIP * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).r * 2.0 - 1.0, 1.0); return q.xyz / q.w; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec4 c = texture2D(tColor, vUv); float dz = texture2D(tDepth, vUv).r;
  if (dz < 0.99999) {
    vec3 p = at(vUv);
    vec3 r = at(vUv + vec2(uPx.x, 0.0)) - p, l = p - at(vUv - vec2(uPx.x, 0.0)), u = at(vUv + vec2(0.0, uPx.y)) - p, d = p - at(vUv - vec2(0.0, uPx.y));
    vec3 dx = abs(r.z) < abs(l.z) ? r : l, dy = abs(u.z) < abs(d.z) ? u : d; vec3 n = normalize(cross(dx, dy));
    float r1 = ign(gl_FragCoord.xy + 5.588238 * mod(uN, 64.0)), r2 = fract(ign(gl_FragCoord.yx + 31.7) + uN * 0.618034);
    float px = length(dx); vec3 o = p + n * (0.03 + px * 0.6);
    // luz ambiental tapada: rayos cortos alrededor de la normal, chicos y grandes alternados
    float occ = 0.0, big = mod(uN, 2.0) < 0.5 ? 3.4 : 1.1;
    for (int i = 0; i < 5; i++) {
      float a = 6.2831853 * (r1 + float(i) * 0.618034), z = fract(r2 + float(i) * 0.2); float s = sqrt(1.0 - z * z * 0.92);
      vec3 t = normalize(vec3(cos(a) * s, sin(a) * s, 0.0) + n * 0.02 + vec3(0.0, 0.0, 0.0)); vec3 dir = normalize(t - n * dot(t, n) + n * (0.18 + z));
      vec3 q = o + dir * big * (0.12 + 0.88 * fract(r1 * 7.0 + float(i) * 0.37)); vec4 h = uP * vec4(q, 1.0); vec2 huv = h.xy / h.w * 0.5 + 0.5;
      float gap = at(huv).z - q.z; occ += step(0.02, gap) * smoothstep(big * 1.9, big * 0.7, gap);
    }
    float ao = 1.0 - uK.x * occ / 5.0;
    // sombra de contacto: se camina hacia el sol sobre la profundidad
    float sh = 0.0, nl = dot(n, uSun);
    if (nl > 0.02) for (int i = 0; i < 6; i++) {
      float k = (float(i) + r2) / 6.0; vec3 q = o + uSun * (k * k * 5.0 + 0.04); vec4 h = uP * vec4(q, 1.0); vec2 huv = h.xy / h.w * 0.5 + 0.5;
      float gap = at(huv).z - q.z; if (gap > 0.03 + k * 0.08 && gap < 2.6) { sh = 1.0 - k * 0.55; break; }
    }
    c.rgb *= mix(vec3(0.30, 0.34, 0.48), vec3(1.0), ao); c.rgb *= mix(vec3(1.0), vec3(0.50, 0.55, 0.70), sh * uK.y);
  }
  gl_FragColor = vec4(c.rgb, uW);
}`;
/** La imagen refinada aparece fundida sobre la primera. */
const FADE = 'precision highp float; varying vec2 vUv; uniform sampler2D tFine; uniform float uMix; void main() { gl_FragColor = vec4(texture2D(tFine, vUv).rgb, uMix); }';
/** Sombra de los vehículos sobre lo fijo: se los mira desde el sol (mapa chico, solo con ellos) y cada píxel pregunta si lo
 *  tapan. Se dibuja solo en los recuadros de pantalla donde puede caer sombra; multiplica el color que ya está. */
const SHADE_V = 'attribute vec2 aAt; uniform vec2 uTile; varying vec2 vUv; void main() { vUv = (position.xy + aAt) * uTile; gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0); }';
const SHADE = /* glsl */ `
precision highp float; precision highp sampler2D; precision highp sampler2DShadow;
varying vec2 vUv; uniform sampler2D tDepth; uniform sampler2DShadow tSun; uniform mat4 uToSun; uniform mat4 uToWorld; uniform vec3 uSun; uniform vec2 uStep; uniform float uDark; uniform float uFast; uniform vec2 uPx;
vec3 at(vec2 uv) { vec4 w = uToWorld * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).r * 2.0 - 1.0, 1.0); return w.xyz / w.w; }
float lit(vec3 q, vec2 o) { return texture(tSun, vec3(q.xy + o * uStep, q.z)); }
void main() {
  float z = texture2D(tDepth, vUv).r; vec4 w = uToWorld * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); vec3 p = w.xyz / w.w; vec3 q = (uToSun * vec4(p, 1.0)).xyz;
  if (z > 0.99999 || q.x < 0.01 || q.x > 0.99 || q.y < 0.01 || q.y > 0.99 || q.z > 1.0) discard;
  // cuatro puntas: si coinciden no hay borde de sombra cerca y no se pregunta más
  float s; if (uFast > 0.5) s = lit(q, vec2(0.0)) * 4.0; // cámara en movimiento: una sola pregunta
  else s = lit(q, vec2(-1.5, -0.5)) + lit(q, vec2(0.5, -1.5)) + lit(q, vec2(1.5, 0.5)) + lit(q, vec2(-0.5, 1.5));
  if (s > 3.99) discard;
  if (uFast > 0.5) s *= 0.25; else if (s > 0.0) { for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += lit(q, vec2(float(x), float(y)) * 0.8); s /= 13.0; }
  // hacia dónde mira la superficie: de cada par de vecinos, el más cercano (en un borde el otro es de otra pieza)
  vec3 r = at(vUv + vec2(uPx.x, 0.0)) - p, l = p - at(vUv - vec2(uPx.x, 0.0)), u = at(vUv + vec2(0.0, uPx.y)) - p, d = p - at(vUv - vec2(0.0, uPx.y));
  vec3 n = cross(dot(r, r) < dot(l, l) ? r : l, dot(u, u) < dot(d, d) ? u : d);
  gl_FragColor = vec4(mix(vec3(1.0), vec3(0.42, 0.48, 0.66), (1.0 - s) * uDark * smoothstep(0.0, 0.25, dot(normalize(n + 1e-9), uSun))), 1.0);
}`;
/** Recuadros de la pantalla (columnas × filas). */
const TX = 64, TY = 36;

type Item = { o: THREE.Mesh; m: Float64Array; iv: number; cv: number; n: number; mat: THREE.Material; mk: number; geo: THREE.BufferGeometry };
const AT = new THREE.Vector3(), WHOLE: Rect = { x0: 0, y0: 0, x1: 1, y1: 1 };
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
/** Los vehículos se mueven siempre, aunque estén un rato parados. */
const isRig = (o: THREE.Object3D) => !!o.userData.rig || !!o.userData.frig || o.name === 'autoelevador' || o.name === 'sprung' || o.name === 'ruedas';
/** Resumen del aspecto del material: si cambia (selección, luces), la pieza deja de contarse como fija. */
function matKey(m: THREE.Material) {
  const x = m as THREE.MeshStandardMaterial; let k = m.version + m.opacity * 977 + (m.visible ? 0.5 : 0);
  if (x.color) k += x.color.r * 7919 + x.color.g * 104729 + x.color.b * 1299709; if (x.emissive) k += (x.emissive.r + x.emissive.g * 3 + x.emissive.b * 7) * 331 * (x.emissiveIntensity ?? 1);
  if (x.map) k += x.map.version * 15485863; return k;
}

class StillRender {
  private base = target(); /** cuadro en movimiento */ private low = lowTarget(); private work = target(); private fine = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))); private qs = new THREE.Scene();
  private resolve = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: RESOLVE, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor /* opaca: el lienzo mezcla con la página */, toneMapped: false, uniforms: { tColor: { value: null }, tDepth: { value: null }, uP: { value: new THREE.Matrix4() }, uIP: { value: new THREE.Matrix4() }, uSun: { value: new THREE.Vector3() }, uPx: { value: new THREE.Vector2() }, uN: { value: 0 }, uW: { value: 1 }, uK: { value: new THREE.Vector2(1, 0.6) } } });
  private fadeMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FADE, depthTest: false, depthWrite: false, transparent: true, toneMapped: false, uniforms: { tFine: { value: null }, uMix: { value: 0 } } });
  private shadeMat = new THREE.ShaderMaterial({ vertexShader: SHADE_V, fragmentShader: SHADE, depthTest: false, depthWrite: false, transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, uniforms: { tDepth: { value: null }, tSun: { value: null }, uToSun: { value: new THREE.Matrix4() }, uToWorld: { value: new THREE.Matrix4() }, uSun: { value: new THREE.Vector3() }, uStep: { value: new THREE.Vector2() }, uDark: { value: 0 }, uFast: { value: 0 }, uPx: { value: new THREE.Vector2() }, uTile: { value: new THREE.Vector2(1 / TX, 1 / TY) } } });
  private tiles = new THREE.InstancedBufferGeometry(); private tileAt = new THREE.InstancedBufferAttribute(new Float32Array(TX * TY * 2), 2); private tileMesh = new THREE.Mesh(this.tiles, this.shadeMat); private ts = new THREE.Scene(); private mark = new Uint8Array(TX * TY); private pts = new Float64Array(32);
  /** vehículos vistos desde el sol */ private sun = sunTarget(); private sunCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 700); private sSun = new THREE.Scene(); private sunMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }); private fbo: WebGLFramebuffer | null = null; private fboTex: WebGLTexture | null = null; private span = 0; private lastSpan = 0; private frus = new THREE.Frustum(); private ball = new THREE.Sphere();
  /** escena de paso: apunta a las mismas piezas sin sacarlas de su lugar. Es una sola, con la lista que toque: con dos, three
   *  creía que cambiaban las luces y revisaba cada material compartido en cada cuadro */ private pass = new THREE.Scene(); private fix: THREE.Object3D[] = []; private mov: THREE.Object3D[] = [];
  private items: Item[] = []; private sticky = new WeakSet<THREE.Object3D>(); private zone: Rect | null = null; private hits: Rect[] = []; private camera: THREE.Camera | null = null; private m4 = new THREE.Matrix4(); private b3 = new THREE.Box3(); private v3 = new THREE.Vector3(); private lively = new WeakMap<THREE.Material, number>(); private fixed = 0; private hash = 0;
  /** sol con mapa de sombras (si la calidad lo usa), si hay que rehacerlo y el difuminado que pidió la escena */ private sunL: THREE.DirectionalLight | null = null; private due = true; private soft = 1;
  private view = new THREE.Matrix4(); private last = new THREE.Matrix4(); private proj = new THREE.Matrix4(); private quiet = 0; private frame = 0; private n = 0; private strip = 0; private strips = STRIPS; private floor = 1; private fast = 0; private slow = 0; private busy = false; private rest = 0; private have = false; private fade = 0; private t = 0; private light = -1; private w = 0; private h = 0;
  constructor() {
    this.tiles.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3)); this.tiles.setIndex([0, 1, 2, 0, 2, 3]); this.tileAt.setUsage(THREE.DynamicDrawUsage); this.tiles.setAttribute('aAt', this.tileAt); this.tileMesh.frustumCulled = false; this.ts.add(this.tileMesh);
    this.quad.frustumCulled = false; this.qs.add(this.quad); this.pass.matrixWorldAutoUpdate = this.sSun.matrixWorldAutoUpdate = false; this.sSun.overrideMaterial = this.sunMat; }
  /** Cambió una pieza chica con la imagen ya terminada: se rehace solo su pedazo de pantalla, el resto queda como está. */
  private redo(why: string) {
    if (this.fade < 1 || (this.n < SAMPLES && !this.zone) || !this.hits.length) { this.drop(why); return; }
    const z = this.zone ?? { x0: 1, y0: 1, x1: 0, y1: 0 }; for (const h of this.hits) { if (h.x1 <= h.x0 || h.y1 <= h.y0) continue; z.x0 = Math.min(z.x0, h.x0); z.y0 = Math.min(z.y0, h.y0); z.x1 = Math.max(z.x1, h.x1); z.y1 = Math.max(z.y1, h.y1); }
    this.have = false; if (z.x1 <= z.x0) return; // fuera de la vista
    if ((z.x1 - z.x0) * (z.y1 - z.y0) > 0.4) { this.have = true; this.drop(why); return; }
    still.zones++; still.why = why; this.zone = z; this.n = 0; this.strip = 0;
  }
  /** Pedazo de pantalla de una pieza (con margen para su sombra de contacto). */
  private hit(o: THREE.Mesh, m: ArrayLike<number>) {
    const b = (o as unknown as THREE.InstancedMesh).isInstancedMesh ? (o as unknown as THREE.InstancedMesh).boundingSphere : null, g = o.geometry; if (!b && !g.boundingSphere) g.computeBoundingSphere(); const q = b ?? g.boundingSphere!;
    this.m4.fromArray(m as number[]); AT.copy(q.center).applyMatrix4(this.m4); const k = q.radius * this.m4.getMaxScaleOnAxis() + 2, y = AT.y; this.hits.push(screenRect(this.camera!, this.b3.set(this.v3.copy(AT).subScalar(k), AT.addScalar(k))));
    if (this.sunL) { const s = sunPos(skyNow.g), t = Math.max(0, y) / s[1]; AT.subScalar(k); AT.x -= s[0] * t; AT.z -= s[2] * t; AT.y = 0; this.hits.push(screenRect(this.camera!, this.b3.set(this.v3.copy(AT).subScalar(k), AT.addScalar(k)))); } // y donde cae su sombra
  }
  drop(why: string) { this.zone = null; if (this.have) { still.restarts++; still.why = why; } this.have = false; this.n = 0; this.strip = 0; this.fade = 0; still.ready = false; still.samples = 0; }
  private blit(gl: THREE.WebGLRenderer, m: THREE.Material, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; gl.setRenderTarget(to); gl.render(this.qs, this.cam); }

  /** Reparte las piezas visibles entre fijas y móviles. Devuelve si cambió el conjunto de fijas. */
  private scan(scene: THREE.Scene) {
    const fix: THREE.Object3D[] = [], mov: THREE.Object3D[] = [], lights: THREE.Object3D[] = [], items: Item[] = []; let hash = 0;
    const live: typeof still.live = [];
    const walk = (o: THREE.Object3D, rig: boolean) => {
      if (!o.visible) return; const r = rig || isRig(o);
      if (r && !rig && o.name !== 'ruedas') { const t = !!o.userData.rig || o.name === 'sprung', k = o.matrixWorld.getMaxScaleOnAxis(); live.push({ o, c: new THREE.Vector3(0, t ? 2 : 2.2, t ? 4.65 : 0.5), e: t ? new THREE.Vector3(1.6, 2.1, 5.3) : new THREE.Vector3(1.1, 2.3, 2.2), rig: true, x: 0, y: 0, z: 0, r: (t ? 5.2 : 2.3) * k }); }
      const m = o as THREE.Mesh;
      if ((o as THREE.Light).isLight) { lights.push(o); }
      else if (m.isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite) {
        const shader = (m.material as THREE.ShaderMaterial).isShaderMaterial;
        if (r || shader || this.sticky.has(o)) { mov.push(o); if (!r && !shader) { const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); const k = o.matrixWorld.getMaxScaleOnAxis(), e = g.boundingBox!.getSize(new THREE.Vector3()).multiplyScalar(0.5); live.push({ o, c: g.boundingBox!.getCenter(new THREE.Vector3()), e, rig: false, x: 0, y: 0, z: 0, r: Math.min(12, e.length() * k) }); } } else { fix.push(o); hash = (hash * 31 + o.id) | 0; items.push(this.item(m)); }
      }
      for (const c of o.children) walk(c, r);
    };
    walk(scene, false); this.sunL = (lights.find(l => (l as THREE.DirectionalLight).isDirectionalLight && l.castShadow) as THREE.DirectionalLight | undefined) ?? null;
    if (hash !== this.hash) { const a = new Set(items.map(i => i.o)), b = new Set(this.items.map(i => i.o)); for (const i of this.items) if (!a.has(i.o)) this.hit(i.o, i.m); for (const i of items) if (!b.has(i.o)) this.hit(i.o, i.m); }
    this.items = items; for (const l of live) locate(l);
    // la carga y las piezas sueltas de un vehículo ya están dentro de su caja
    const rigs = live.filter(l => l.rig); still.live = live.filter(l => l.rig || !rigs.some(q => Math.hypot(l.x - q.x, l.y - q.y, l.z - q.z) < q.r)); const ch = hash !== this.hash || fix.length !== this.fixed; this.hash = hash; this.fixed = fix.length;
    // sin hijos: cada pieza se dibuja una sola vez, en su lista
    this.sSun.children = mov.filter(o => { const m = (o as THREE.Mesh).material as THREE.Material; return (o as THREE.Mesh).isMesh && !Array.isArray(m) && !m.transparent && m.visible && casts(o as THREE.Mesh); }).map(shell);
    this.fix = [...lights, ...fix.map(shell)]; this.mov = [...lights, ...mov.map(shell)]; return ch;
  }
  private item(o: THREE.Mesh): Item { const mat = Array.isArray(o.material) ? o.material[0] : o.material; const im = o as unknown as THREE.InstancedMesh; return { o, m: Float64Array.from(o.matrixWorld.elements), iv: im.instanceMatrix?.version ?? 0, cv: im.instanceColor?.version ?? 0, n: im.count ?? 1, mat, mk: matKey(mat), geo: o.geometry }; }
  /** ¿Alguna pieza fija cambió? Las que cambian pasan a móviles y ahí se quedan. */
  private changed() {
    let any = false;
    for (const i of this.items) {
      const o = i.o, im = o as unknown as THREE.InstancedMesh, e = o.matrixWorld.elements; let c = !o.visible || im.count !== undefined && im.count !== i.n || (im.instanceMatrix?.version ?? 0) !== i.iv || (im.instanceColor?.version ?? 0) !== i.cv || o.geometry !== i.geo || (Array.isArray(o.material) ? o.material[0] : o.material) !== i.mat;
      if (!c) for (let k = 0; k < 16; k++) if (Math.abs(e[k] - i.m[k]) > 1e-5) { c = true; break; }
      if (!c && matKey(i.mat) !== i.mk) { // un material compartido por medio predio (luces del día) no convierte todo en móvil
        any = true; i.mk = matKey(i.mat); still.why = 'material'; const k = (this.lively.get(i.mat) ?? 0) + 1; this.lively.set(i.mat, k); if (k > 3) this.sticky.add(o); this.hit(o, i.m); continue; } // salvo que cambie a cada rato (una luz que titila)
      if (c) { this.sticky.add(o); this.hit(o, i.m); any = true; still.why = 'pieza ' + (o.name || o.parent?.name || o.type); }
    }
    return any;
  }
  /** Dibuja el cuadro completo en `out`. */
  render(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, out: THREE.WebGLRenderTarget) {
    const gap = performance.now() - this.t; if (this.busy) { this.slow += ((gap > 18.5 ? 1 : 0) - this.slow) * 0.15; if (gap > 18.5) this.rest = 2; } this.busy = false; // un cuadro tarde: los dos siguientes van sin refinar
    const now = performance.now(), dt = Math.min(0.1, (now - this.t) / 1000); this.t = now; this.frame++;
    camera.updateMatrixWorld(); this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    let mv = still.off.includes('q'); for (let i = 0; i < 16; i++) if (Math.abs(this.view.elements[i] - this.last.elements[i]) > 1e-6) { mv = true; break; } this.last.copy(this.view);
    const lum = nightK.v * 10 + skyNow.g; if (lum !== this.light) { this.light = lum; mv = true; }
    if (this.w !== out.width || this.h !== out.height) { this.w = out.width; this.h = out.height; this.base.setSize(this.w, this.h); mv = true; }
    if (mv) { this.quiet = 0; this.drop('camara'); } else this.quiet++;
    this.hits.length = 0; this.camera = camera; scene.updateMatrixWorld(); scene.onBeforeRender(gl, scene, camera, out as never, null as never, null as never); // las ruedas copian ahí su posición
    if (mv) { if ((!this.items.length || this.frame % SCAN === 0) && this.scan(scene)) this.due = true; }
    else { const c = this.changed(), p = (c || !this.have || this.frame % SCAN === 0) && this.scan(scene); if (p || (c && still.why !== 'material')) this.due = true; if ((c || p) && this.have) this.redo(c ? still.why : 'piezas'); }
    const sl = this.sunL; if (sl) { sl.shadow.autoUpdate = false; if (sl.shadow.needsUpdate) { sl.shadow.needsUpdate = false; this.due = true; if (this.have) this.drop('sombra'); } } // lo pide la escena; se dibuja con lo fijo (drawFixed), nunca con los vehículos
    const auto = gl.autoClear, bg = scene.background; this.pass.fog = scene.fog; this.pass.environment = scene.environment; this.pass.environmentIntensity = scene.environmentIntensity;
    // en movimiento: sombra del sol con filtro corto y, si a la placa no le sobra, el cuadro se dibuja más chico y se agranda al final.
    // Los dos búferes ya existen: cambiar el tamaño del lienzo, como antes, los rearmaba y daba un tirón al arrancar y otro al frenar
    const W = this.w, H = this.h, k0 = still.off.includes('k') ? 1 : still.off.includes('j') ? 0.925 : moveScale(W, H), full = out; if (mv && !moveGpu.full && !still.off.includes('z')) { const w = Math.round(W * k0), h = Math.round(H * k0); if (this.low.width !== w || this.low.height !== h) this.low.setSize(w, h); out = this.low; this.w = w; this.h = h; }
    WORLD_S[0] = mv && !still.off.includes('f') ? 1 : 0; if (mv) motionFrame(gap / 1000); else if (still.moving) motionEnd(); still.moving = mv;
    if (mv) { this.drawFixed(gl, camera, bg, out); if (!out.depthTexture) this.copy(gl, out, this.base, false); }
    else {
      if (!this.have) { this.drawFixed(gl, camera, bg, this.base); this.have = true; still.on = true; }
      else if (this.n < SAMPLES && this.quiet >= SETTLE && now > still.calm && this.rest-- <= 0 && !still.off.includes('r')) this.refine(gl, camera, bg);
      if (this.n >= 4) this.fade = Math.min(1, this.fade + dt / 0.45);
      this.copy(gl, this.base, out, true, this.fade >= 1 ? this.fine : this.base);
    }
    const k = this.fade; gl.autoClear = false;
    if (k > 0 && k < 1) { this.fadeMat.uniforms.tFine.value = this.fine.texture; this.fadeMat.uniforms.uMix.value = k * k * (3 - 2 * k); this.blit(gl, this.fadeMat, out); }
    for (const l of still.live) locate(l); this.shade(gl, out, mv); gl.autoClear = false; gl.setRenderTarget(out); this.pass.background = null; this.pass.children = this.mov; if (!still.off.includes('v')) gl.render(this.pass, camera); gl.autoClear = auto;
    still.small = out !== full ? out : null; if (out !== full) { this.w = W; this.h = H; if (still.blur) this.deep(gl, out, full); }
    still.ready = k >= 1; still.samples = this.n;
  }
  private drawFixed(gl: THREE.WebGLRenderer, camera: THREE.Camera, bg: THREE.Scene['background'], to: THREE.WebGLRenderTarget) { if (this.due && this.sunL) { this.sunL.shadow.needsUpdate = true; this.due = false; } this.pass.background = bg; this.pass.children = this.fix; gl.autoClear = true; gl.setRenderTarget(to); gl.render(this.pass, camera); }
  /** Escribe en el color de `out` sin su profundidad enganchada, así el shader puede leerla sin copiarla antes. */
  private flat(gl: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget) {
    const g = gl.getContext(), t = (gl.properties.get(out.texture) as { __webglTexture: WebGLTexture }).__webglTexture;
    if (!this.fbo) this.fbo = g.createFramebuffer(); gl.state.bindFramebuffer(g.FRAMEBUFFER, this.fbo);
    if (this.fboTex !== t) { this.fboTex = t; g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); }
  }
  /** Copia directa en la placa (sin pasar por un shader): profundidad de `from` y, si va, el color de `color`. */
  private copy(gl: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, withColor: boolean, color = from) {
    gl.initRenderTarget(from); gl.initRenderTarget(to); gl.initRenderTarget(color); const g = gl.getContext() as WebGL2RenderingContext, fb = (r: THREE.WebGLRenderTarget) => (gl.properties.get(r) as { __webglFramebuffer: WebGLFramebuffer }).__webglFramebuffer;
    gl.setRenderTarget(null); g.disable(g.SCISSOR_TEST); const go = (r: THREE.WebGLRenderTarget, bits: number) => { gl.state.bindFramebuffer(g.READ_FRAMEBUFFER, fb(r)); gl.state.bindFramebuffer(g.DRAW_FRAMEBUFFER, fb(to)); g.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, bits, g.NEAREST); };
    gl.state.setScissorTest(false); if (withColor && color === from) go(from, g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); else { go(from, g.DEPTH_BUFFER_BIT); if (withColor) go(color, g.COLOR_BUFFER_BIT); }
    gl.state.bindFramebuffer(g.READ_FRAMEBUFFER, null); gl.state.bindFramebuffer(g.DRAW_FRAMEBUFFER, null);
  }
  /** Pasa la profundidad del cuadro chico al grande: la usa el desenfoque de los vuelos. */
  private deep(gl: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget) {
    gl.initRenderTarget(from); gl.initRenderTarget(to); const g = gl.getContext() as WebGL2RenderingContext, fb = (r: THREE.WebGLRenderTarget) => (gl.properties.get(r) as { __webglFramebuffer: WebGLFramebuffer }).__webglFramebuffer;
    gl.setRenderTarget(null); gl.state.setScissorTest(false); gl.state.bindFramebuffer(g.READ_FRAMEBUFFER, fb(from)); gl.state.bindFramebuffer(g.DRAW_FRAMEBUFFER, fb(to));
    if (to.depthBuffer) g.blitFramebuffer(0, 0, from.width, from.height, 0, 0, to.width, to.height, g.DEPTH_BUFFER_BIT, g.NEAREST);
    gl.state.bindFramebuffer(g.READ_FRAMEBUFFER, null); gl.state.bindFramebuffer(g.DRAW_FRAMEBUFFER, null);
  }
  /** Marca los recuadros de pantalla donde puede caer la sombra de cada vehículo: el contorno de su caja y de esa caja
   *  proyectada en el piso por el sol. */
  private cover(dir: THREE.Vector3) {
    this.mark.fill(0); const k = 1 / Math.max(0.25, dir.y), P = this.pts, V = this.view;
    for (const l of still.live) {
      if (!this.frus.intersectsSphere(this.ball.set(AT.set(l.x, l.y, l.z), l.r * 2.4))) continue;
      let n = 0, near = false;
      for (let i = 0; i < 8; i++) {
        AT.set(l.c.x + (i & 1 ? l.e.x : -l.e.x), l.c.y + (i & 2 ? l.e.y : -l.e.y), l.c.z + (i & 4 ? l.e.z : -l.e.z)).applyMatrix4(l.o.matrixWorld);
        for (let j = 0; j < 2; j++) {
          if (j) { const d = Math.max(0, AT.y + 0.1) * k; AT.addScaledVector(dir, -d); }
          const e = V.elements, w = e[3] * AT.x + e[7] * AT.y + e[11] * AT.z + e[15]; if (w < 0.5) { near = true; break; }
          P[n * 2] = ((e[0] * AT.x + e[4] * AT.y + e[8] * AT.z + e[12]) / w * 0.5 + 0.5) * TX; P[n * 2 + 1] = ((e[1] * AT.x + e[5] * AT.y + e[9] * AT.z + e[13]) / w * 0.5 + 0.5) * TY; n++;
        }
      }
      if (near) { this.mark.fill(1); break; }
      // por fila de recuadros: de dónde a dónde llega el contorno (todas las uniones entre puntos: el contorno queda adentro)
      let y0 = Infinity, y1 = -Infinity; for (let i = 0; i < n; i++) { y0 = Math.min(y0, P[i * 2 + 1]); y1 = Math.max(y1, P[i * 2 + 1]); }
      for (let y = Math.max(0, Math.floor(y0)); y < Math.min(TY, Math.ceil(y1)); y++) {
        let a = Infinity, b = -Infinity;
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          const xi = P[i * 2], yi = P[i * 2 + 1], xj = P[j * 2], yj = P[j * 2 + 1], lo = Math.max(y, Math.min(yi, yj)), hi = Math.min(y + 1, Math.max(yi, yj)); if (lo > hi) continue;
          const g = yj - yi, u = Math.abs(g) < 1e-6 ? xi : xi + ((lo - yi) / g) * (xj - xi), v = Math.abs(g) < 1e-6 ? xj : xi + ((hi - yi) / g) * (xj - xi); a = Math.min(a, u, v); b = Math.max(b, u, v);
        }
        for (let x = Math.max(0, Math.floor(a - 0.1)); x < Math.min(TX, Math.ceil(b + 0.1)); x++) this.mark[y * TX + x] = 1;
      }
    }
    let n = 0; const a = this.tileAt.array; for (let i = 0; i < this.mark.length; i++) if (this.mark[i]) { a[n * 2] = i % TX; a[n * 2 + 1] = Math.floor(i / TX); n++; }
    this.tiles.instanceCount = n; this.tileAt.needsUpdate = true; still.tiles = n; return n;
  }
  /** Mapa de sombras de los vehículos que se ven. El encuadre crece y se achica de a saltos para que el borde no tiemble. */
  private shade(gl: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, fast: boolean) {
    const u = this.shadeMat.uniforms, s = sunPos(skyNow.g), dir = u.uSun.value.set(s[0], s[1], s[2]).normalize() as THREE.Vector3; u.uDark.value = 0; u.uFast.value = fast ? 1 : 0; u.uPx.value.set(1 / this.w, 1 / this.h); this.frus.setFromProjectionMatrix(this.view);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const l of still.live) { if (!this.frus.intersectsSphere(this.ball.set(AT.set(l.x, l.y, l.z), l.r * 2.4))) continue; x0 = Math.min(x0, l.x - l.r); x1 = Math.max(x1, l.x + l.r); z0 = Math.min(z0, l.z - l.r); z1 = Math.max(z1, l.z + l.r); }
    if (!(x1 > x0) || still.off.includes('s') || !this.cover(dir)) return;
    const need = Math.hypot(x1 - x0, z1 - z0) / 2 + 6; if (need > this.span || need < this.span * 0.6) this.span = Math.pow(1.25, Math.ceil(Math.log(need) / Math.log(1.25)));
    const c = this.sunCam, h = this.span, texel = (2 * h) / SUN_PX; if (c.right !== h) { c.left = c.bottom = -h; c.right = c.top = h; c.updateProjectionMatrix(); }
    // el mapa se rehace cada 2 cuadros, o 3 con la cámara en movimiento (la sombra es suave: no se nota) · el centro avanza de a puntos enteros
    if (this.frame % (fast ? 3 : 2) === 0 || h !== this.lastSpan) {
    this.lastSpan = h;
    AT.set((x0 + x1) / 2, 0, (z0 + z1) / 2); const st = texel * 16; AT.x = Math.round(AT.x / st) * st; AT.z = Math.round(AT.z / st) * st;
    c.position.copy(AT).addScaledVector(dir, 350); c.up.set(0, 1, 0); c.lookAt(AT); c.updateMatrixWorld();
    gl.autoClear = true; gl.setRenderTarget(this.sun); gl.clear(); if (!still.off.includes('m')) gl.render(this.sSun, c); }
    u.tSun.value = this.sun.depthTexture; u.uToSun.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5 - 0.0006, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); u.uToWorld.value.copy(this.view).invert(); u.tDepth.value = fast && out.depthTexture ? out.depthTexture : this.base.depthTexture;
    u.uStep.value.setScalar(Math.max(1, 0.2 / texel) / SUN_PX); u.uDark.value = 0.78 * (1 - 0.8 * nightK.v) * (skyNow.g > 0 && skyNow.g < 1 ? Math.abs(skyNow.g * 2 - 1) : 1);
    gl.autoClear = false; gl.setRenderTarget(out); if (fast && out.depthTexture) this.flat(gl, out); gl.render(this.ts, this.cam);
  }
  /** Una franja de la muestra en curso: dibuja lo fijo corrido una fracción de píxel y lo suma al promedio. */
  private refine(gl: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, bg: THREE.Scene['background']) {
    if (this.fine.width !== this.w || this.fine.height !== this.h) { this.work.setSize(this.w, this.h); this.fine.setSize(this.w, this.h); }
    const i = this.n + 1, jx = halton(i, 2) - 0.5, jy = halton(i, 3) - 0.5, P = camera.projectionMatrix, z = this.zone ?? WHOLE, S = this.zone ? Math.max(1, Math.ceil(this.strips * (z.x1 - z.x0) * (z.y1 - z.y0))) : this.strips;
    const x0 = Math.floor(z.x0 * this.w), x1 = Math.ceil(z.x1 * this.w), Y = Math.floor(z.y0 * this.h), H = Math.ceil(z.y1 * this.h) - Y, y0 = Y + Math.floor((H * this.strip) / S), y1 = Y + Math.floor((H * (this.strip + 1)) / S);
    this.proj.copy(P); P.elements[8] += (jx * 2) / this.w; P.elements[9] += (jy * 2) / this.h; const u = this.resolve.uniforms; u.uP.value.copy(P); u.uIP.value.copy(P).invert();
    for (const r of [this.work, this.fine]) { r.scissorTest = true; r.scissor.set(x0, y0, x1 - x0, y1 - y0); }
    // borde de sombra: cada muestra lo difumina distinto y el promedio da una penumbra continua, sin las bandas de un solo filtro
    const sh = this.sunL?.shadow; if (sh) { this.soft = sh.radius; sh.radius = this.soft * (0.35 + 1.5 * halton(i, 5)); }
    this.drawFixed(gl, camera, bg, this.work); P.copy(this.proj); if (sh) sh.radius = this.soft;
    u.tColor.value = this.work.texture; u.tDepth.value = this.work.depthTexture; u.uPx.value.set(1 / this.w, 1 / this.h); u.uN.value = this.n; u.uW.value = 1 / (this.n + 1);
    const s = sunPos(skyNow.g); u.uSun.value.set(s[0], s[1], s[2]).transformDirection(camera.matrixWorldInverse); u.uK.value.set(1, (sh ? 0.22 : 0.6) * (1 - 0.75 * nightK.v)); // con sombra real la de contacto solo completa lo muy chico
    gl.autoClear = false; this.blit(gl, this.resolve, this.fine);
    this.busy = true; if (++this.strip >= S) { this.strip = 0; this.n++; if (this.slow > 0.2 && this.strips < MAX_STRIPS) { this.strips = Math.min(MAX_STRIPS, this.strips + (this.slow > 0.45 ? 3 : 1)); this.floor = this.strips; this.slow = 0; this.fast = 0; } else if (this.slow < 0.02 && this.strips > this.floor && ++this.fast >= 6) { this.strips--; this.fast = 0; } /* si sobra placa, franjas más grandes: termina antes */ still.strips = this.strips; if (this.n >= SAMPLES) this.zone = null; }
  }
  dispose(gl: THREE.WebGLRenderer) { if (this.fbo) gl.getContext().deleteFramebuffer(this.fbo); this.fbo = this.fboTex = null; for (const r of [this.base, this.low, this.work, this.fine, this.sun]) { r.depthTexture?.dispose(); r.dispose(); } this.sunMat.dispose(); this.resolve.dispose(); this.fadeMat.dispose(); this.shadeMat.dispose(); this.tiles.dispose(); this.quad.geometry.dispose(); still.ready = still.on = false; }
}
/** Piezas chicas (faros, manijas, tornillos): su sombra no se distingue y dibujarlas cuesta igual. */
function casts(o: THREE.Mesh) { const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); return o.name === 'ruedas' || (o as unknown as THREE.InstancedMesh).isInstancedMesh || g.boundingSphere!.radius * o.matrixWorld.getMaxScaleOnAxis() > 0.55; }
/** La pieza sin sus hijos: comparte todo con la original (posición en el mundo incluida). */
const shells = new WeakMap<THREE.Object3D, THREE.Object3D>();
function shell(o: THREE.Object3D) { if (!o.children.length) return o; let s = shells.get(o); if (!s) { s = Object.create(o) as THREE.Object3D; Object.defineProperty(s, 'children', { value: [] }); shells.set(o, s); } return s; }
function target() { const r = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); r.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType); return r; }

/** El cuadro en movimiento: color de 32 bits por píxel (R11F_G11F_B10F) en vez de 64. En placas con memoria lenta es lo que más pesa, y
 *  sigue siendo lineal y con rango extendido. Se agranda al final, por eso el filtro lineal. */
function lowTarget() { const r = target(), t = r.texture; t.format = THREE.RGBFormat; t.internalFormat = 'R11F_G11F_B10F'; t.minFilter = t.magFilter = THREE.LinearFilter; return r; }

/** Lado del mapa de sombras de los vehículos. */
const SUN_PX = 1024;
function sunTarget() { const r = new THREE.WebGLRenderTarget(SUN_PX, SUN_PX, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); const d = r.depthTexture = new THREE.DepthTexture(SUN_PX, SUN_PX, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; return r; }

/** Se engancha en el primer pase del compositor. */
export function StillPass() {
  const { composer } = useContext(EffectComposerContext)!; const scene = useThree(s => s.scene); const camera = useThree(s => s.camera) as THREE.PerspectiveCamera; const invalidate = useThree(s => s.invalidate); const impl = useMemo(() => new StillRender(), []);
  useEffect(() => {
    const pass = composer.passes.find(p => p instanceof RenderPass); if (!pass) return; 
    // con el mapa quieto (sin simulación) nadie pide cuadros: se piden hasta terminar el refinado, y ahí se corta
    pass.render = (gl, input) => { impl.render(gl, scene, camera, input as THREE.WebGLRenderTarget); if (!still.ready || still.samples < SAMPLES) invalidate(); };
    return () => { delete (pass as { render?: unknown }).render; impl.dispose(composer.getRenderer()); };
  }, [composer, scene, camera, impl, invalidate]);
  // el compositor se rehace al cambiar de perfil y la librería no libera sus dos búferes: quedaban ~11 MB de placa por cambio (28 dic 2026)
  useEffect(() => () => { composer.inputBuffer.dispose(); composer.outputBuffer.dispose(); }, [composer]);
  return null;
}
