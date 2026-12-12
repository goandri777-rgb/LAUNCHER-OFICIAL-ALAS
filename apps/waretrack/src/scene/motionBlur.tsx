/* Desenfoque de movimiento de cámara (pedido del usuario, 12 dic 2026: "nítido quieto y, al mover, desenfoque de
 * movimiento, así es más pro"). Con la profundidad de cada píxel se reconstruye su posición en el mundo, se proyecta con
 * la cámara del cuadro anterior y la diferencia en pantalla es su velocidad: se promedian varias muestras por ese trazo.
 * Solo actúa mientras la cámara se mueve (vuelos, giro, zoom, seguimiento); quieta, el shader sale en la primera línea
 * (passthrough nítido). Es desenfoque de CÁMARA: los vehículos que se mueven con la cámara quieta no se desenfocan.
 * Va en su propio pase (CONVOLUTION): así no se fusiona con SMAA ni con el tilt-shift (antes daba pantalla en blanco). */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Effect, EffectAttribute, EffectPass } from 'postprocessing';
import * as THREE from 'three';

const SAMPLES = 6; // muestras a lo largo del trazo; 6 equilibra suavidad y costo en la GT 710

const frag = /* glsl */ `
uniform mat4 uPrevVP;
uniform mat4 uInvVP;
uniform float uAmt;
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  if (uAmt <= 0.0 || depth >= 1.0) { outputColor = inputColor; return; }
  vec4 wp = uInvVP * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0); wp /= wp.w;
  vec4 pp = uPrevVP * wp; vec2 puv = pp.xy / pp.w * 0.5 + 0.5;
  vec2 v = (uv - puv) * uAmt;
  float l = length(v);
  if (l < 0.0006) { outputColor = inputColor; return; }
  v *= min(1.0, 0.012 / l); // tope corto (1,2 % de pantalla): con pocas muestras un rastro largo se ve como copias fantasma; corto = desenfoque continuo y sutil
  // OJO color: inputColor llega en lineal (el pase lo decodifica) y la salida se vuelve a codificar a sRGB. Las muestras
  // crudas de inputBuffer están codificadas: si se promedian tal cual se codifican dos veces y todo sale celeste neón al
  // mover. Por eso se decodifican (aprox. gamma 2) antes de promediar, para quedar en el mismo espacio lineal que la salida.
  vec3 acc = vec3(0.0);
  for (int i = 0; i < ${SAMPLES}; i++) { vec3 s = texture2D(inputBuffer, uv + v * (float(i) / float(${SAMPLES} - 1) - 0.5)).rgb; acc += s * s; }
  outputColor = vec4(acc / float(${SAMPLES}), inputColor.a);
}`;

class CameraMotionBlur extends Effect {
  constructor() {
    super('CameraMotionBlur', frag, {
      attributes: EffectAttribute.CONVOLUTION | EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([['uPrevVP', new THREE.Uniform(new THREE.Matrix4())], ['uInvVP', new THREE.Uniform(new THREE.Matrix4())], ['uAmt', new THREE.Uniform(0)]]),
    });
  }
}

/** Pase propio de desenfoque de movimiento. strength: 1 = el trazo completo de un cuadro. */
export function MotionBlurPass({ strength = 0.6 }: { strength?: number }) {
  const camera = useThree(s => s.camera) as THREE.PerspectiveCamera;
  const { fx, pass } = useMemo(() => { const fx = new CameraMotionBlur(); return { fx, pass: new EffectPass(camera, fx) }; }, [camera]);
  const st = useRef({ prev: new THREE.Matrix4(), cur: new THREE.Matrix4(), t: 0, has: false });
  useFrame(({ clock }) => {
    const u = fx.uniforms; const now = clock.elapsedTime; const s = st.current;
    camera.updateMatrixWorld();
    s.cur.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    // primer cuadro, o el anterior fue hace mucho (escena en reposo que vuelve a dibujar): sin estela, evita un fogonazo
    const fresh = !s.has || now - s.t > 0.1;
    let moved = false; if (!fresh) { const a = s.cur.elements, b = s.prev.elements; for (let i = 0; i < 16; i++) if (Math.abs(a[i] - b[i]) > 1e-5) { moved = true; break; } }
    (u.get('uPrevVP')!.value as THREE.Matrix4).copy(fresh ? s.cur : s.prev);
    (u.get('uInvVP')!.value as THREE.Matrix4).copy(s.cur).invert();
    u.get('uAmt')!.value = moved ? strength : 0; // quieta: 0 → el shader sale en la primera línea (nítido)
    s.prev.copy(s.cur); s.t = now; s.has = true;
  });
  useEffect(() => () => pass.dispose(), [pass]);
  return <primitive object={pass} dispose={null} />;
}
