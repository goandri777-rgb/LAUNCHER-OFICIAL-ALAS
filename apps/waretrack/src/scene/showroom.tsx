/* Showroom de Central (pedido del usuario, 9 dic 2026): local de atención al público pegado al costado del depósito,
 * de punta a punta (desde la línea del frente hasta el fondo del galpón), unido a él para que se lean como un solo
 * edificio. Dos volúmenes: adelante la sala de exhibición vidriada (frente y costado), con la faja azul y el logo ALAS,
 * alero y puerta automática; atrás el bloque de servicio blanco con ventanas en cinta. Sin personas (pedido del usuario).
 * Todo en coordenadas del predio (su calle en +z); lo fijo se fusiona. */
import type { Warehouse } from '../domain/types';
import { Batch, UNIT_PLANE, stdMat } from './batch';
import { Box, Cyl, Round } from './models';
import { blueWallTex, showroomSignTex } from './textures';
import { yardD } from './yard';
import { floorLift } from './layout';

/** w ancho, h alto de la sala, hb alto del bloque de servicio, fd fondo de la sala vidriada, gap = lo que sale la base
 *  de hormigón del galpón (el showroom se apoya contra ella: se ven como un solo edificio). */
export const SHOW = { w: 15, fd: 18, gap: 0.6, door: 4.4 } as const;
/** Alto: el mismo que el alero del galpón (base + muros), para que galpón y showroom se lean como un solo edificio. */
export const showroomH = (W: Warehouse) => floorLift(W.layout) + W.layout.building.h;
/** Ubicación del showroom en el predio: centro x, frente (z del vidrio), fondo, profundidad y centro z. */
export function showroomBox(W: Warehouse, side: 1 | -1) {
  const b = W.layout.building; const cx = side * (b.w / 2 + SHOW.gap + SHOW.w / 2); const front = b.d / 2 + 4, back = -b.d / 2;
  return { cx, front, back, d: front - back, cz: (front + back) / 2 };
}

const GLASS = stdMat({ color: '#CFE2F7', rough: 0.15, opacity: 0.32 });
const MUL = '#3B4656', WHITE = '#F5F7FA', BRAND = '#1F4FA8';

export function Showroom({ W, side, lo }: { W: Warehouse; side: 1 | -1; lo: boolean }) {
  const b = W.layout.building; const yf = b.d / 2 + yardD(W); const { cx, front, back } = showroomBox(W, side);
  const { w, fd, door } = SHOW; const out = side; const h = showroomH(W) - 0.3, hb = h; // costado exterior (el opuesto al galpón)
  const fz0 = front - fd; // límite entre la sala vidriada y el bloque de servicio
  const bd = fz0 - back, bcz = (fz0 + back) / 2, scz = front - fd / 2;
  const glassW = (w - door) / 2; const Y0 = 0.3; // piso sobre el zócalo
  const fMul = [-w / 2 + 0.1, -w / 4 - door / 4, -door / 2 - 0.08, door / 2 + 0.08, w / 4 + door / 4, w / 2 - 0.1];
  const nS = Math.floor(fd / 3); const sMul = Array.from({ length: nS + 1 }, (_, i) => front - 0.1 - (i * (fd - 0.2)) / nS);
  return <group>
    <Batch>
      {/* zócalo continuo de punta a punta y camino peatonal hasta el frente del predio */}
      <Round p={[cx, 0.15, (front + back) / 2]} s={[w + 1.0, 0.3, front - back + 1.0]} rad={0.12} color="#E9EDF2" cast={false} />
      <Plane2 p={[cx, 0.05, (front + yf) / 2]} s={[4, yf - front]} color="#EEF1F5" />
      {[-1, 1].map(k => <Box key={'wb' + k} p={[cx + k * 2.05, 0.07, (front + yf) / 2]} s={[0.14, 0.06, yf - front]} color="#CBD3DE" cast={false} />)}

      {/* bloque de servicio (atrás): blanco, ventanas en cinta del lado exterior y línea azul como la faja del galpón */}
      <Box p={[cx, Y0 + hb / 2, bcz]} s={[w, hb, bd]} map={blueWallTex(Math.max(1, Math.round(bd / 5)))} rough={0.45} metal={0.2} />
      <Box p={[cx + out * (w / 2 + 0.06), Y0 + hb - 0.35, bcz]} s={[0.12, 0.7, bd]} color="#FFFFFF" cast={false} />
      <Box p={[cx, Y0 + hb - 0.35, back - 0.06]} s={[w, 0.7, 0.12]} color="#FFFFFF" cast={false} />
      {!lo && <><Box p={[cx + out * (w / 2 + 0.06), Y0 + 0.45, bcz]} s={[0.12, 0.9, bd]} color="#FFFFFF" cast={false} />
        <Box p={[cx, Y0 + 0.45, back - 0.06]} s={[w, 0.9, 0.12]} color="#FFFFFF" cast={false} /></>}
      <Box p={[cx, Y0 + hb + 0.1, bcz]} s={[w + 0.4, 0.2, bd + 0.2]} color="#DDE3EA" />
      <Round p={[cx + out * (w / 2 + 0.1), Y0 + hb + 0.45, bcz]} s={[0.35, 0.7, bd + 0.2]} rad={0.08} color="#F7F9FC" />
      <Round p={[cx, Y0 + hb + 0.45, back - 0.05]} s={[w + 0.4, 0.7, 0.35]} rad={0.08} color="#F7F9FC" />
      {/* equipos de aire en la azotea */}
      {!lo && [0.3, 0.62].map(t => <group key={'ac' + t}>
        <Round p={[cx + out * 2.5, Y0 + hb + 0.75, back + bd * t]} s={[2.6, 1.1, 1.8]} rad={0.12} color="#C9D0DA" />
        <Cyl p={[cx + out * 2.5, Y0 + hb + 1.32, back + bd * t]} r={0.55} h={0.06} color="#8792A2" seg={16} cast={false} />
      </group>)}

      {/* sala de exhibición (adelante): más alta, vidriada al frente y al costado exterior; muro ciego contra el galpón */}
      <Box p={[cx - out * (w / 2 - 0.15), Y0 + h / 2, scz]} s={[0.3, h, fd]} color={WHITE} />
      {[-1, 1].map(k => <mesh key={'gl' + k} geometry={UNIT_PLANE} material={GLASS} position={[cx + k * (door / 2 + glassW / 2), Y0 + h / 2, front]} scale={[glassW, h - 0.4, 1]} />)}
      <mesh geometry={UNIT_PLANE} material={GLASS} position={[cx + out * w / 2, Y0 + h / 2, scz]} rotation={[0, out * Math.PI / 2, 0]} scale={[fd - 0.3, h - 0.4, 1]} />
      {fMul.map(x => <Box key={'mu' + x} p={[cx + x, Y0 + h / 2, front + 0.03]} s={[0.12, h - 0.2, 0.14]} color={MUL} cast={false} />)}
      {sMul.map(z => <Box key={'ms' + z} p={[cx + out * (w / 2 + 0.03), Y0 + h / 2, z]} s={[0.14, h - 0.2, 0.12]} color={MUL} cast={false} />)}
      {[3.55, h / 2 + 1].map(y => <group key={'tr' + y}>
        <Box p={[cx, Y0 + y, front + 0.03]} s={[w, y > 4 ? 0.35 : 0.1, 0.14]} color={y > 4 ? WHITE : MUL} cast={false} />
        <Box p={[cx + out * (w / 2 + 0.03), Y0 + y, scz]} s={[0.14, y > 4 ? 0.35 : 0.1, fd - 0.2]} color={y > 4 ? WHITE : MUL} cast={false} />
      </group>)}
      {/* losa y faja azul de marca al frente (lleva el logo) que dobla la esquina; columna de marca en la esquina */}
      <Box p={[cx, Y0 + h + 0.15, scz]} s={[w + 0.6, 0.3, fd + 0.6]} color="#E6EAF0" />
      <Round p={[cx, Y0 + h + 0.75, front + 0.32]} s={[w + 0.8, 1.5, 0.45]} rad={0.08} color={BRAND} />
      <Round p={[cx + out * (w / 2 + 0.32), Y0 + h + 0.75, front - 3]} s={[0.45, 1.3, 6.6]} rad={0.08} color={BRAND} />
      <Round p={[cx + out * (w / 2 + 0.3), (Y0 + h + 1.4) / 2, front + 0.3]} s={[0.6, Y0 + h + 1.4, 0.6]} rad={0.12} color={BRAND} />
      {/* alero sobre la entrada con dos columnas finas */}
      <Round p={[cx, Y0 + 3.9, front + 1.5]} s={[door + 3, 0.2, 3]} rad={0.08} color="#F7F9FC" />
      {[-1, 1].map(k => <Cyl key={'ec' + k} p={[cx + k * (door / 2 + 1.1), Y0 + 1.95, front + 2.75]} r={0.1} h={3.9} color="#E2E8F0" seg={10} />)}
      {/* adentro, visto a través del vidrio: piso claro, góndolas de exhibición, tarima y mostrador */}
      {!lo && <>
        <Plane2 p={[cx, Y0 + 0.02, scz]} s={[w - 0.6, fd - 0.4]} color="#F3F5F8" />
        {[-1, 0, 1].map(k => <Round key={'go' + k} p={[cx + k * 4.2, Y0 + 0.9, scz + 1.5]} s={[1.2, 1.8, 6]} rad={0.1} color={k ? '#2F62D6' : '#E2E8F0'} />)}
        <Round p={[cx + out * 4.5, Y0 + 0.25, front - 3]} s={[3.6, 0.5, 2.6]} rad={0.1} color="#DDE3EA" />
        <Round p={[cx + out * 4.5, Y0 + 1.2, front - 3]} s={[1.6, 1.4, 1.2]} rad={0.12} color="#F59E0B" />
        <Round p={[cx, Y0 + 0.6, fz0 + 2]} s={[6, 1.2, 1.2]} rad={0.12} color="#F5F7FA" />
        <Box p={[cx, Y0 + 1.22, fz0 + 2]} s={[6.1, 0.06, 1.3]} color={BRAND} cast={false} />
      </>}
      {/* puerta automática corrediza: dos hojas de vidrio con su marco (cerrada) */}
      <Box p={[cx, Y0 + 3.2, front + 0.06]} s={[door + 0.2, 0.18, 0.18]} color={MUL} cast={false} />
      {[-1, 1].map(k => <group key={'dl' + k}>
        <mesh geometry={UNIT_PLANE} material={GLASS} position={[cx + (k * door) / 4, Y0 + 1.55, front + 0.06]} scale={[door / 2 - 0.06, 3.0, 1]} />
        <Box p={[cx + k * 0.05, Y0 + 1.55, front + 0.08]} s={[0.07, 3.0, 0.07]} color={MUL} cast={false} />
      </group>)}
    </Batch>
    {/* logo ALAS sobre la faja */}
    <mesh geometry={UNIT_PLANE} material={stdMat({ map: showroomSignTex(), rough: 0.5 })} position={[cx, Y0 + h + 0.75, front + 0.56]} scale={[11, 1.15, 1]} userData={{ noMerge: true }} />
  </group>;
}
/** Plano horizontal simple (camino, piso interior), sin sombra propia. */
function Plane2({ p, s, color }: { p: [number, number, number]; s: [number, number]; color: string }) {
  return <mesh geometry={UNIT_PLANE} material={stdMat({ color })} position={p} rotation={[-Math.PI / 2, 0, 0]} scale={[s[0], s[1], 1]} receiveShadow />;
}
