/* Ajustes → Vista de inicio: la cámara y la luz con que el mapa se abre para todos. Se acomoda mirando el mapa mismo. */
import { useEffect, useState } from 'react';
import { ArrowUpFromLine, Box, Clock3, Moon, RotateCcw, Rows3, Sun, Sunset, User, Warehouse } from 'lucide-react';
import { useStore } from '../data/store';
import { forgetCamView, saveCamView, useCamViews, type CamScope } from '../scene/camView';
import { stage, useStageTick, type FrameKind } from '../scene/stage';
import { Btn } from '../ui/kit';
import { studio, useStudio } from './studio';
import { Group, Pick, Slide, useSoon } from './ui';

const SCOPE: { id: CamScope; label: string }[] = [{ id: 'ALL', label: 'Mapa' }, { id: 'CEN', label: 'Central' }, { id: 'LSB', label: 'Luque-Sanber' }, { id: 'FAB', label: 'Fábrica' }];
const READY: { id: FrameKind; label: string; icon: React.ReactNode }[] = [{ id: 'patio', label: 'Patio', icon: <Warehouse size={15} /> }, { id: 'iso', label: 'Isométrica', icon: <Box size={15} /> }, { id: 'frontal', label: 'Frontal', icon: <Rows3 size={15} /> }, { id: 'arriba', label: 'Desde arriba', icon: <ArrowUpFromLine size={15} /> }];

/** ¿La cámara está en otro lado que la vista fijada para este alcance? */
export function useMoved(): boolean { useStageTick(); const scope = useStudio(s => s.scope), v = useStudio(s => s.views[s.scope]); void scope; return !!stage.rig && !stage.rig.isAt(v ?? 'inicio'); }
/** Toma la cámara actual como vista de inicio del alcance que se está armando. */
export const takeView = () => { const s = useStudio.getState(), v = stage.rig?.view(); if (v) studio.setView(s.scope, v); };

export function CameraPanel({ editable }: { editable: boolean }) {
  useStageTick(); const scope = useStudio(s => s.scope), views = useStudio(s => s.views), light = useStudio(s => s.light), saved = useStudio(s => s.saved.views); const own = useCamViews()[scope]; const notify = useStore(s => s.notify);
  const moved = useMoved(), fixed = views[scope];
  // sin Fábrica en el plano no hay vista que armar
  const hayFab = useStudio(s => !!s.plan.props?.some(q => q.kind === 'fabrica')); useEffect(() => { if (scope === 'FAB' && !hayFab) useStudio.setState({ scope: 'ALL' }); }, [scope, hayFab]);
  // al entrar o cambiar de alcance, la cámara va a la vista con la que abre hoy
  useSoon(() => stage.rig?.fly('inicio', 1.1), [scope]);
  const p = stage.rig?.pose() ?? { az: 0, el: 40, zoom: 4, fov: 26 }; const z0 = useZoomRange(scope); const zoomK = Math.log(p.zoom / z0.lo) / Math.log(z0.hi / z0.lo) * 100;
  const what = scope === 'ALL' ? 'el mapa' : `la entrada a ${SCOPE.find(s => s.id === scope)!.label}`;
  const state = moved ? 'Moviste la cámara: todavía no está fijada.' : fixed ? (JSON.stringify(fixed) === JSON.stringify(saved[scope]) ? `Así se abre hoy ${what} para todos.` : 'Vista lista. Falta guardar.') : `Hoy ${what} usa la vista estándar.`;
  return <div className="space-y-3.5">
    <div><h3 className="text-[15px] font-extrabold text-ink-900">Cámara de inicio</h3><p className="mt-0.5 text-[11.5px] leading-snug text-ink-500">Acomodá el mapa como querés que lo vean al abrirlo. Lo que está dentro del recuadro se ve en cualquier pantalla.</p></div>
    <Pick fit label="Qué vista" value={scope} options={SCOPE.filter(o => o.id !== 'FAB' || hayFab)} onChange={v => useStudio.setState({ scope: v })} />
    <div className={`flex items-start gap-2 rounded-xl px-3 py-2 text-[12px] font-semibold leading-snug ring-1 ${moved ? 'bg-amber-50 text-amber-900 ring-amber-200' : 'bg-brand-50 text-brand-800 ring-brand-100'}`}><i className={`mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full ${moved ? 'bg-amber-500' : 'bg-brand-500'}`} /><span>{state}</span></div>
    {scope === 'ALL' && <Group label="Partir de una vista lista"><div className="grid grid-cols-2 gap-1.5">{READY.map(r => <button key={r.id} type="button" onClick={() => stage.rig?.fly(r.id)} className="flex h-9 items-center gap-2 rounded-xl bg-ink-50 px-2.5 text-[12px] font-bold text-ink-700 ring-1 ring-ink-200/70 transition-colors hover:bg-brand-50 hover:text-brand-700"><span className="text-brand-600">{r.icon}</span>{r.label}</button>)}</div></Group>}
    <div className="grid grid-cols-2 gap-x-4 gap-y-2">
      <Slide label="Acercamiento" value={zoomK} min={0} max={100} step={0.5} show={`${Math.round(Math.max(0, Math.min(100, zoomK)))} %`} onChange={v => stage.rig?.set({ zoom: z0.lo * Math.pow(z0.hi / z0.lo, v / 100) })} />
      <Slide label="Altura" value={p.el} min={16} max={88} show={`${Math.round(p.el)}°`} onChange={el => stage.rig?.set({ el })} />
      <Slide label="Giro" value={p.az} min={-180} max={180} show={`${Math.round(p.az)}°`} onChange={az => stage.rig?.set({ az })} />
      <Slide label="Profundidad" value={p.fov} min={14} max={50} show={p.fov < 21 ? 'Plana' : p.fov < 32 ? 'Natural' : 'Marcada'} onChange={fov => stage.rig?.set({ fov })} />
    </div>
    <Pick label="Luz al abrir" value={light} disabled={!editable} onChange={v => studio.setLight(v)} options={[{ id: 'auto', label: <><Clock3 size={14} />Hora</>, title: 'Según la hora\nDía, atardecer o noche según el reloj de cada computadora' }, { id: 'dia', label: <Sun size={15} />, title: 'Día' }, { id: 'atardecer', label: <Sunset size={15} />, title: 'Atardecer' }, { id: 'noche', label: <Moon size={15} />, title: 'Noche' }]} />
    {editable && fixed && <Btn small title={'Volver a la vista estándar\nQuita la vista fijada para todos'} onClick={() => { studio.setView(scope, null); requestAnimationFrame(() => requestAnimationFrame(() => stage.rig?.fly('inicio'))); }}><RotateCcw size={14} />Volver a la vista estándar</Btn>}
    <div className="border-t border-ink-100 pt-3 text-[11.5px] leading-snug text-ink-500">
      {own ? <>Vos tenés una vista propia guardada: el mapa te abre con ella. <button type="button" className="font-bold text-brand-700 hover:underline" onClick={() => { forgetCamView(scope); notify('Listo: el mapa te abre con la vista de todos'); }}>Usar la de todos</button></>
        : <button type="button" className="inline-flex items-center gap-1.5 font-bold text-brand-700 hover:underline" onClick={() => { const v = stage.rig?.view(); if (v) { saveCamView(scope, v); notify('Vista guardada solo para vos, en este navegador'); } }}><User size={13} />Usar esta vista solo para mí</button>}
    </div>
  </div>;
}
/** Rango del acercamiento: del predio entero a un muelle. */
function useZoomRange(scope: CamScope) { const [r, set] = useState({ lo: 1, hi: 20 }); useEffect(() => { const t = setTimeout(() => { const l = stage.limits; if (l.hi > l.lo) set({ lo: l.lo, hi: l.hi }); }, 80); return () => clearTimeout(t); }, [scope]); return r; }

/** Visor: esquinas del área que se ve en cualquier pantalla. */
export function Viewfinder() {
  useStageTick(); const { x, y, w, h } = stage.free; if (!w) return null; const m = 10, L = 26, X0 = x + m, X1 = x + w - m, Y0 = y + m, Y1 = y + h - 62; const c = (px: number, py: number, sx: number, sy: number) => `M${px + sx * L} ${py}H${px}V${py + sy * L}`;
  const d = [c(X0, Y0, 1, 1), c(X1, Y0, -1, 1), c(X0, Y1, 1, -1), c(X1, Y1, -1, -1)].join('');
  return <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden><path d={d} fill="none" stroke="#fff" strokeWidth={5} strokeLinecap="round" strokeOpacity={0.8} /><path d={d} fill="none" stroke="#0D5B83" strokeWidth={2.5} strokeLinecap="round" /></svg>;
}
