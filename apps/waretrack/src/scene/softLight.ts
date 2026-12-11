/* Luz "de animación" (6 dic 2026): sombreado envolvente (wrap lighting) en lugar del Lambert físico.
 * En el Lambert real una cara que no mira al sol queda solo con luz ambiente y se ve oscura y dura, lo que da
 * aspecto fotográfico. Acá la luz directa "envuelve" el objeto: las caras de costado reciben más de la mitad y
 * el paso de luz a sombra es gradual y claro, como en las maquetas animadas de referencia.
 * Se aplica parcheando los fragmentos de shader de three una sola vez, antes de compilar cualquier material, así
 * vale igual para Lambert (calidad baja) y para el material físico (media/alta). Las sombras proyectadas no cambian. */
import * as THREE from 'three';

const WRAP = 0.35; // 0 = Lambert físico; 1 = luz pareja en todas las caras (9 dic 2026: 0.55 → 0.35, volumen más real y suave)
/* Caricatura (11 dic 2026, pedido del usuario: reemplazar la maqueta por un estilo caricatura): la luz envuelta se
 * cuantiza en 3 bandas con borde corto y suave (cel shading). Sombra propia clara (no negra) y una cara iluminada pareja. */
/* N8AO se apaga con este estilo: con su pase delante el contorno (efecto de profundidad) dejaba la escena en blanco */
export const TOON = true;
const toon = 'dotNL = 0.42 + 0.30 * smoothstep( 0.16, 0.22, dotNL ) + 0.28 * smoothstep( 0.52, 0.58, dotNL );';
const wrapped = `float dotNL = saturate( ( dot( geometryNormal, directLight.direction ) + ${WRAP.toFixed(2)} ) / ${(1 + WRAP).toFixed(2)} );${TOON ? ' ' + toon : ''}`;
const exact = 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );';

function patch(name: 'lights_lambert_pars_fragment' | 'lights_physical_pars_fragment') {
  const src = THREE.ShaderChunk[name];
  // En el físico la primera aparición exacta es la de RE_Direct_Physical (las de BRDF usan `normal`, no `geometryNormal`).
  if (src.includes(exact)) THREE.ShaderChunk[name] = src.replace(exact, wrapped);
  else console.warn('softLight: no se encontró el fragmento en', name);
}
patch('lights_lambert_pars_fragment');
patch('lights_physical_pars_fragment');
