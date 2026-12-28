/* Sombras pre-calculadas (calidad baja, sin mapa de sombras). 22 dic 2026.
 * Antes eran 3 capas de polígonos por predio: donde dos volúmenes se cruzaban la sombra se oscurecía dos veces y de cerca
 * se veían los escalones. Ahora todo el predio va en UNA textura: se proyectan los volúmenes según el sol, se unen y se
 * difuminan (borde suave de verdad), más una oclusión pareja al pie de cada muro. Una sola llamada de dibujo.
 * Se rehace solo cuando cambia el plano o el sol (día ↔ hora dorada). Los vehículos usan su propia sombra de contacto. */
import { useEffect, useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { UNIT_PLANE } from './batch';
import { castOf, type Caster, type Pt } from './shadowGeo';
import { bakedK, skyNow, sunPos } from './night';
import { riseNow } from './rise';

const MAX_PX = 2048, PAD = 10;
/** se pinta en memoria común: con lienzos grandes en la placa (GT 710) cada cuadro costaba 4 a 9 ms más */
const CPU: CanvasRenderingContext2DSettings = { willReadFrequently: true };
/** [radio de difuminado en metros, fuerza] */
const CAST: [number, number][] = [[0.3, 0.34], [2.2, 0.24]], FOOT: [number, number] = [1.7, 0.42];

function paint(casters: Caster[], gold: boolean) {
  const sun = sunPos(gold ? 1 : 0); const cast = casters.map(c => castOf(c, sun)); const all = cast.flat();
  const x0 = Math.min(...all.map(p => p[0])) - PAD, x1 = Math.max(...all.map(p => p[0])) + PAD, z0 = Math.min(...all.map(p => p[1])) - PAD, z1 = Math.max(...all.map(p => p[1])) + PAD;
  const k = Math.min(8, MAX_PX / Math.max(x1 - x0, z1 - z0)); const W = Math.ceil((x1 - x0) * k), H = Math.ceil((z1 - z0) * k);
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const shape = (polys: Pt[][]) => { const c = mk(), g = c.getContext('2d', CPU)!; g.fillStyle = '#fff';
    for (const p of polys) { g.beginPath(); p.forEach(([x, z], i) => (i ? g.lineTo((x - x0) * k, (z - z0) * k) : g.moveTo((x - x0) * k, (z - z0) * k))); g.closePath(); g.fill(); } return c; };
  const out = mk(), o = out.getContext('2d', CPU)!; o.fillStyle = '#000'; o.fillRect(0, 0, W, H);
  const put = (src: HTMLCanvasElement, [r, a]: [number, number]) => { o.filter = `blur(${(r * k).toFixed(2)}px)`; o.globalAlpha = a; o.drawImage(src, 0, 0); };
  const cs = shape(cast), fs = shape(casters.map(c => c.foot)); CAST.forEach(l => put(cs, l)); put(fs, FOOT);
  // un solo canal (R8): cuatro veces menos memoria que la imagen; los lienzos se sueltan enseguida
  const rgba = o.getImageData(0, 0, W, H).data, r8 = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) r8[(H - 1 - y) * W + x] = rgba[(y * W + x) * 4];
  for (const c of [cs, fs, out]) c.width = c.height = 0;
  const tex = new THREE.DataTexture(r8, W, H, THREE.RedFormat); tex.unpackAlignment = 1; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true; tex.anisotropy = 2; tex.needsUpdate = true;
  return { tex, x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 };
}

const COL_DAY = new THREE.Color('#0F1B33'), COL_GOLD = new THREE.Color('#33203F'); // al atardecer la sombra tira a violeta
/** Sombras de todo el predio. Mientras gira el sol se apagan un instante y cambian en el punto más tenue. */
export function BakedShadows({ casters }: { casters: Caster[] }) {
  const [gold, setGold] = useState(() => skyNow.g > 0.5);
  const s = useMemo(() => paint(casters, gold), [casters, gold]);
  const mat = useMemo(() => { const m = new THREE.MeshBasicMaterial({ color: COL_DAY, alphaMap: s.tex, transparent: true, opacity: bakedK(), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    m.onBeforeCompile = p => { p.fragmentShader = p.fragmentShader.replace("#include <alphamap_fragment>", "diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).r;"); }; return m; }, [s]);
  useEffect(() => () => { s.tex.dispose(); mat.dispose(); }, [s, mat]);
  useFrame(() => { mat.opacity = bakedK() * riseNow(); mat.color.lerpColors(COL_DAY, COL_GOLD, skyNow.g); const g = skyNow.g > 0.5; if (g !== gold) setGold(g); });
  return <mesh geometry={UNIT_PLANE} material={mat} position={[s.x, 0.056, s.z]} rotation={[-Math.PI / 2, 0, 0]} scale={[s.w, s.d, 1]} renderOrder={2} raycast={() => null} userData={{ noMerge: true }} />;
}
