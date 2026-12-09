/* Desenfoque de movimiento de cámara (6 dic 2026), como en los juegos.
 * Con la profundidad de cada píxel se reconstruye su posición en el mundo, se proyecta con la cámara del cuadro
 * anterior y la diferencia en pantalla es su velocidad: se promedian 8 muestras a lo largo de ese trazo.
 * Solo actúa mientras la cámara se mueve (vuelos de GSAP, giro, zoom, seguimiento); quieta, el shader sale enseguida.
 * Los vehículos que se mueven con la cámara quieta no se desenfocan (es desenfoque de cámara, no por objeto). */
import { forwardRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Effect, EffectAttribute } from 'postprocessing';
import * as THREE from 'three';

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
  v *= min(1.0, 0.03 / l); // tope: 3 % de la pantalla
  vec4 acc = vec4(0.0);
  for (int i = 0; i < 8; i++) acc += texture2D(inputBuffer, uv + v * (float(i) / 7.0 - 0.5));
  outputColor = acc / 8.0;
}`;

class CameraMotionBlur extends Effect {
  constructor() {
    super('CameraMotionBlur', frag, {
      // OJO: en calidad media (SMAA + TiltShift2, sin AO) la escena salía en blanco (bucle framebuffer-textura): ahí no se usa
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([['uPrevVP', new THREE.Uniform(new THREE.Matrix4())], ['uInvVP', new THREE.Uniform(new THREE.Matrix4())], ['uAmt', new THREE.Uniform(0)]]),
    });
  }
}

/** strength: 1 = el trazo completo de un cuadro. */
export const MotionBlur = forwardRef<CameraMotionBlur, { strength?: number }>(function MotionBlur({ strength = 0.8 }, ref) {
  const fx = useMemo(() => new CameraMotionBlur(), []);
  const st = useMemo(() => ({ prev: new THREE.Matrix4(), cur: new THREE.Matrix4(), t: 0, has: false }), []);
  useFrame(({ camera, clock }) => {
    const u = fx.uniforms; const now = clock.elapsedTime;
    camera.updateMatrixWorld();
    st.cur.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    // primer cuadro, o el anterior fue hace mucho (escena en reposo): sin estela, evita un fogonazo
    const fresh = !st.has || now - st.t > 0.1;
    let moved = false; if (!fresh) { const a = st.cur.elements, b = st.prev.elements; for (let i = 0; i < 16; i++) if (Math.abs(a[i] - b[i]) > 1e-5) { moved = true; break; } }
    (u.get('uPrevVP')!.value as THREE.Matrix4).copy(fresh ? st.cur : st.prev);
    (u.get('uInvVP')!.value as THREE.Matrix4).copy(st.cur).invert();
    u.get('uAmt')!.value = moved ? strength : 0;
    st.prev.copy(st.cur); st.t = now; st.has = true;
  });
  return <primitive ref={ref} object={fx} dispose={null} />;
});
