/* Atmósfera del mapa 3D (22 dic 2026, pedido del usuario: "llevá el mapa 3D al siguiente nivel").
 *
 * Todo lo que da profundidad y clima sin sumar pases de dibujo ni luces reales, para que ande igual en una GT 710:
 *  - Luz de mundo: se agrega una sola vez a los shaders de three (Lambert y físico), así vale para edificios, camiones,
 *    pallets, calles e instancias sin tocar ningún material:
 *      · oclusión de pared: los muros se oscurecen suave hacia el piso (se "apoyan" en el terreno);
 *      · luz de contorno: un filo del color del cielo en los cantos, que separa las piezas del fondo.
 *  - Piso de estudio: el terreno es el fondo mismo, liso y de un solo tono (pedido del usuario). Antes era un cuadrado de
 *    2.400 m y su borde se veía cortado contra el fondo.
 *  - Color final (GradeEffect): contraste, saturación, tono de sombras y luces, viñeta y tramado contra las bandas, en un
 *    solo efecto que se fusiona con el suavizado (reemplaza a dos efectos sueltos: no suma pases).
 * Los valores los mueve DayNight (night.tsx) según la hora: día, hora dorada y noche. */
import { BlendFunction, Effect } from 'postprocessing';
import * as THREE from 'three';

/* ───────── Luz de mundo ───────── */
/* three clona los uniformes de cada material, salvo los que son arreglos tipados: van por referencia. Un solo
 * Float32Array compartido alcanza para actualizar todos los materiales de la escena a la vez. */
/** w: fuerza de la oclusión de pared (x, y, z libres) */
export const WORLD_A = new Float32Array([0, 0, 0, 0.3]);
/** rgb: color de la luz de contorno · w: fuerza */
export const WORLD_R = new Float32Array([0.8, 0.9, 1, 0.22]);

const decl = '\nuniform vec4 wtA;\nuniform vec4 wtR;\n';
const body = /* glsl */ `
#if defined( LAMBERT ) || defined( STANDARD )
{
  vec3 wtN = ( vec4( normal, 0.0 ) * viewMatrix ).xyz;
  vec3 wtP = cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz;
  float wtSide = 1.0 - smoothstep( 0.35, 0.85, abs( wtN.y ) );
  float wtAo = 1.0 - wtA.w * wtSide * ( 1.0 - smoothstep( -0.5, 7.5, wtP.y ) );
  reflectedLight.directDiffuse *= wtAo;
  reflectedLight.indirectDiffuse *= wtAo;
  float wtF = 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) );
  reflectedLight.indirectDiffuse += wtR.rgb * ( wtR.w * wtF * wtF * wtF * wtSide );
}
#endif
`;
function install() {
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  if (C.aomap_fragment.includes('wtA')) return; // recarga en caliente
  C.aomap_fragment += body;
  C.lights_lambert_pars_fragment = decl + C.lights_lambert_pars_fragment;
  C.lights_physical_pars_fragment = decl + C.lights_physical_pars_fragment;
  for (const k of ['lambert', 'standard', 'physical'] as const) {
    const u = THREE.ShaderLib[k].uniforms as Record<string, THREE.IUniform>; u.wtA = { value: WORLD_A }; u.wtR = { value: WORLD_R };
  }
}
install();

/* ───────── Piso de estudio ───────── */
/** El terreno ES el fondo: un solo tono parejo, sin borde, degradado ni círculo (pedido del usuario). Este plano solo
 *  recibe las sombras reales (calidad media y alta); en baja no se dibuja y ahorra el relleno de toda la pantalla. */
export const floorMat = new THREE.ShadowMaterial({ color: '#1A2540', opacity: 0.34 });
/** Lado del piso: alcanza hasta el alejamiento máximo de la cámara. */
export const FLOOR_SIZE = 3000;

/* ───────── Color final ───────── */
const G = { uCon: new THREE.Uniform(0.12), uSat: new THREE.Uniform(1.12), uVig: new THREE.Uniform(0.2), uLow: new THREE.Uniform(new THREE.Vector3()), uHigh: new THREE.Uniform(new THREE.Vector3()) };
export interface Grade { con: number; sat: number; vig: number; low: [number, number, number]; high: [number, number, number] }
export function mixGrade(a: Grade, b: Grade, t: number): Grade {
  const m = (x: number, y: number) => x + (y - x) * t; const m3 = (x: Grade['low'], y: Grade['low']): Grade['low'] => [m(x[0], y[0]), m(x[1], y[1]), m(x[2], y[2])];
  return { con: m(a.con, b.con), sat: m(a.sat, b.sat), vig: m(a.vig, b.vig), low: m3(a.low, b.low), high: m3(a.high, b.high) };
}
export function setGrade(g: Grade) { G.uCon.value = g.con; G.uSat.value = g.sat; G.uVig.value = g.vig; G.uLow.value.set(...g.low); G.uHigh.value.set(...g.high); }

const frag = /* glsl */ `
uniform float uCon; uniform float uSat; uniform float uVig; uniform vec3 uLow; uniform vec3 uHigh;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = clamp(inputColor.rgb, 0.0, 1.0);
  c = mix(c, c * c * (3.0 - 2.0 * c), uCon);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(mix(vec3(l), c, uSat), 0.0);
  c += uLow * (1.0 - l) * (1.0 - l) + uHigh * l * l;
  vec2 q = uv - 0.5; c *= 1.0 - uVig * smoothstep(0.12, 0.62, dot(q, q) * 1.55);
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  outputColor = vec4(c + (n - 0.5) / 255.0, inputColor.a);
}`;
/** Contraste, saturación, tonos y viñeta en un solo efecto; los uniformes son compartidos (los mueve la hora del día). */
export class GradeEffect extends Effect {
  constructor() {
    super('WtGrade', frag, { blendFunction: BlendFunction.NORMAL, uniforms: new Map<string, THREE.Uniform>(Object.entries(G)) });
    (this as unknown as { inputColorSpace: string }).inputColorSpace = THREE.SRGBColorSpace;
    (this as unknown as { outputColorSpace: string }).outputColorSpace = THREE.SRGBColorSpace;
  }
}
