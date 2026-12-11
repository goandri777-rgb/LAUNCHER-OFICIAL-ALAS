/* Contorno de caricatura (11 dic 2026, pedido del usuario: estilo caricatura en lugar de la maqueta).
 * Un solo pase en pantalla: el laplaciano de la profundidad lineal (4 vecinos) es cero en planos —también en el piso
 * inclinado por la perspectiva— y salta en siluetas y aristas, ahí se dibuja una línea azul oscura.
 * El umbral es relativo a la distancia: el grosor y la cantidad de líneas no cambian al hacer zoom. */
import { forwardRef, useMemo } from 'react';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import * as THREE from 'three';

const frag = /* glsl */ `
uniform vec3 uLine;
uniform float uAmt;
uniform float uLo;
uniform float uHi;
uniform vec2 uTexel;
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  if (depth >= 1.0) { outputColor = inputColor; return; }
  float z = -getViewZ(depth);
  vec2 t = uTexel * 1.5; // un poco más gruesa que un píxel
  float zl = -getViewZ(readDepth(uv - vec2(t.x, 0.0)));
  float zr = -getViewZ(readDepth(uv + vec2(t.x, 0.0)));
  float zu = -getViewZ(readDepth(uv + vec2(0.0, t.y)));
  float zd = -getViewZ(readDepth(uv - vec2(0.0, t.y)));
  float lap = abs(zl + zr + zu + zd - 4.0 * z) / max(z, 0.001);
  float e = smoothstep(uLo, uHi, lap);
  outputColor = vec4(mix(inputColor.rgb, uLine, e * uAmt), inputColor.a);
}`;

class ToonOutlineEffect extends Effect {
  constructor(color: string, amount: number, lo: number, hi: number) {
    super('ToonOutline', frag, {
      // pase propio, primero: la profundidad solo llega al pase que sigue al render; FXAA se apaga con este estilo (mismo costo total)
      attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION, blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, THREE.Uniform>([['uLine', new THREE.Uniform(new THREE.Color(color))], ['uAmt', new THREE.Uniform(amount)], ['uLo', new THREE.Uniform(lo)], ['uHi', new THREE.Uniform(hi)], ['uTexel', new THREE.Uniform(new THREE.Vector2(1 / 1920, 1 / 1080))]]),
    });
  }
  /** tamaño del píxel del búfer real (el texelSize interno no siempre está cargado) */
  override update(_r: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget) { (this.uniforms.get('uTexel')!.value as THREE.Vector2).set(1 / input.width, 1 / input.height); }
}

export const ToonOutline = forwardRef<ToonOutlineEffect, { color?: string; amount?: number; lo?: number; hi?: number }>(function ToonOutline({ color = '#13284D', amount = 0.85, lo = 0.003, hi = 0.01 }, ref) {
  const fx = useMemo(() => new ToonOutlineEffect(color, amount, lo, hi), [color, amount, lo, hi]);
  return <primitive ref={ref} object={fx} dispose={null} />;
});
