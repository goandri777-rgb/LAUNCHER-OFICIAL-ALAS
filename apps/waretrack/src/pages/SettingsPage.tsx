/* Ajustes (24 dic 2026, pedido del usuario: más profesional, fácil e intuitivo, con el predio en 3D y la cámara con la que
 * abre el mapa para todos). Cuatro secciones; las dos primeras trabajan sobre el mapa 3D mismo:
 *  - Predio 3D: mover, agregar y quitar lo que hay en el predio (studio/StudioStage, PredioPanel).
 *  - Vista de inicio: cámara y luz con que abre el mapa (studio/CameraPanel).
 *  - Parámetros y Datos: lo que ya existía.
 * Lo del predio y la vista los guarda solo un administrador y vale para todos (data/predio.ts). */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Box as BoxIcon, Camera, Database, Download, Eye, History, Loader2, Minus, Pencil, Plus, Redo2, RefreshCw, RotateCcw, Save, Scan, SlidersHorizontal, SquareDashed, Undo2, Upload } from 'lucide-react';
import { useStore, useUser } from '../data/store';
import { can } from '../domain/calc';
import { cargarPredio, conServidor, leerVersion, usePredio, versiones, type VersionInfo } from '../data/predio';
import { PLAN_MAX_BYTES, planFileName, planFromFile, planToFile } from '../data/planFile';
import { CAM_SCOPES, forgetCamView } from '../scene/camView';
import { stage } from '../scene/stage';
import { defaultPlan } from '../scene/yard';
import { Btn, Modal, fdt } from '../ui/kit';
import { PageHead } from '../ui/Shell';
import { CameraPanel, Viewfinder, takeView, useMoved } from '../studio/CameraPanel';
import { avisosOf, ctxOf, samePlan } from '../studio/planOps';
import { Avisos, Inspector, Palette } from '../studio/PredioPanel';
import { StudioStage } from '../studio/StudioStage';
import { LEFT_W, RIGHT_W, TABS_3D, changesOf, studio, useStudio, type StudioTab } from '../studio/studio';
import { PANEL, Sep, Tool, useSoon } from '../studio/ui';
import { DatosTab, ParametrosTab } from './SettingsForms';
import { Banner } from './ImportWizard';

const NAV: { id: StudioTab; label: string; sub: string; icon: React.ReactNode }[] = [
  { id: 'camara', label: 'Cámara de inicio', sub: 'Vista y luz para todos', icon: <Camera size={17} /> },
  { id: 'predio', label: 'Predio 3D', sub: 'Mover y agregar', icon: <BoxIcon size={17} /> },
  { id: 'parametros', label: 'Parámetros', sub: 'Umbrales y sectores', icon: <SlidersHorizontal size={17} /> },
  { id: 'datos', label: 'Datos y usuarios', sub: 'Perfiles y auditoría', icon: <Database size={17} /> },
];

export function SettingsPage() {
  const u = useUser(); const tab = useStudio(s => s.tab), preview = useStudio(s => s.preview); const srv = usePredio(); const local = can(u, 'configurar');
  // lo de todos: con servidor decide el servidor (administradores); sin él, el perfil de este navegador
  const editable = conServidor() ? srv.canEdit : local; const in3d = TABS_3D.includes(tab);
  useLayoutEffect(() => { studio.enter(); return () => studio.leave(); }, []);
  // llegó algo nuevo del servidor y no hay nada sin guardar: se edita sobre eso
  useEffect(() => { const s = useStudio.getState(); if (s.open && s.base !== srv.version && !s.saving && !changesOf(s).length) studio.reset(); }, [srv.version]);
  if (!in3d) return <div className="wt-aj flex h-full gap-4 px-4 pb-4">
    <aside className="shrink-0 pt-1" style={{ width: LEFT_W }}><Nav tab={tab} /></aside>
    <div className="min-w-0 flex-1 space-y-4 overflow-y-auto pb-6 pr-1 pt-1">
      <PageHead title={tab === 'parametros' ? 'Parámetros' : 'Datos y usuarios'} sub={tab === 'parametros' ? 'Umbrales de análisis, valorización y sectores de cada depósito.' : 'Perfiles, almacenamiento y últimos cambios.'} />
      {!local && <Banner tone="amber">Tu perfil puede ver la configuración pero no modificarla.</Banner>}
      {tab === 'parametros' ? <ParametrosTab /> : <DatosTab />}
    </div></div>;
  return <>
    <div className={`fixed inset-0 overflow-hidden transition-opacity duration-300 ${preview ? 'opacity-0' : ''}`}>{!preview && (tab === 'predio' ? <StudioStage editable={editable} /> : <Viewfinder />)}</div>
    {preview ? <PreviewBar /> : <>
      <aside className="wt-aj-izq absolute bottom-4 left-4 top-1 flex flex-col gap-3 overflow-y-auto" style={{ width: LEFT_W }}>
        <Nav tab={tab} />{tab === 'predio' && editable && <Palette />}{editable && <Archivo />}
      </aside>
      <aside className="wt-aj-der absolute bottom-4 right-4 top-1 flex flex-col gap-3" style={{ width: RIGHT_W }}>
        <SaveCard editable={editable} />
        <div data-anim className={`${PANEL} min-h-0 overflow-y-auto p-4`}>{tab === 'predio' ? <Inspector editable={editable} /> : <CameraPanel editable={editable} />}</div>
        {tab === 'predio' && <div data-anim className={`${PANEL} max-h-[38%] shrink-0 overflow-y-auto p-3`}><Avisos editable={editable} /></div>}
      </aside>
      <Toolbar tab={tab} editable={editable} />
    </>}
    <Llegada tab={tab} />
  </>;
}
/** Al entrar a Predio 3D la cámara muestra todo; en la vista previa se repite la llegada del usuario. (La vista de inicio la ubica CameraPanel.) */
function Llegada({ tab }: { tab: StudioTab }) {
  const preview = useStudio(s => s.preview);
  useSoon(() => { if (preview) stage.rig?.replay(); else if (tab === 'predio') stage.rig?.fly('todo', 1.1); }, [tab, preview]); return null;
}

function Nav({ tab }: { tab: StudioTab }) {
  const ch = useStudio(s => changesOf(s).join());
  return <nav data-anim className={`wt-aj-nav ${PANEL} p-2`} aria-label="Secciones de Ajustes"><div className="px-2.5 pb-1.5 pt-1 text-[22px] font-light tracking-[-0.01em] text-brand-700/80">Ajustes</div>
    {NAV.map(n => { const on = n.id === tab, dot = (n.id === 'predio' && ch.includes('plano')) || (n.id === 'camara' && (ch.includes('vista') || ch.includes('luz')));
      return <button key={n.id} type="button" aria-current={on ? 'page' : undefined} onClick={() => studio.setTab(n.id)} className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors ${on ? 'bg-brand-600 text-white' : 'text-ink-700 hover:bg-brand-50'}`}>
        <span className={on ? 'text-white' : 'text-brand-600'}>{n.icon}</span><span className="min-w-0 flex-1"><span className="block text-[13px] font-bold leading-tight">{n.label}</span><span className={`block truncate text-[11px] ${on ? 'text-white/75' : 'text-ink-400'}`}>{n.sub}</span></span>
        {dot && <i title="Cambios sin guardar" className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />}</button>; })}</nav>;
}

function SaveCard({ editable }: { editable: boolean }) {
  const srv = usePredio(); const st = useStudio(); const whs = useStore(s => s.ds.warehouses); const notify = useStore(s => s.notify); const moved = useMoved() && st.tab === 'camara'; const [conf, setConf] = useState(false);
  const ch = changesOf(st); const errs = useMemo(() => avisosOf(ctxOf(whs, st.plan)).filter(a => a.level === 'error').length, [whs, st.plan]); const list = moved && !ch.includes('vista de inicio') ? [...ch, 'vista de inicio'] : ch;
  if (!editable) return <div data-anim className={`${PANEL} shrink-0 p-4 text-[12px] leading-snug text-ink-600`}><b className="block text-[13px] text-ink-900">Solo lectura</b>{conServidor() ? srv.status === 'cargando' ? 'Consultando el servidor…' : srv.status === 'error' ? 'No hay conexión con el servidor.' : 'El predio y la vista de inicio los cambia solo un administrador.' : 'Tu perfil puede ver la configuración pero no modificarla.'}</div>;
  const web = conServidor(); const blocked = errs > 0 && ch.includes('plano');
  const save = async () => { if (moved) takeView(); const { views, saved } = useStudio.getState(); const r = await studio.save();
    // quien fija la vista de todos la ve: se olvida la propia de ese alcance, que la taparía
    if (r.ok) for (const k of CAM_SCOPES) if (views[k] && JSON.stringify(views[k]) !== JSON.stringify(saved.views[k])) forgetCamView(k);
    if (r.ok) notify(r.donde === 'servidor' ? 'Guardado: así lo ven todos' : 'Guardado en este navegador'); else { notify(r.error, 'err'); if (r.conflicto) setConf(true); } };
  const info = list.length ? `Sin guardar: ${list.join(', ')}` : web ? (srv.updatedAt ? `Guardado ${fdt(srv.updatedAt)}${srv.updatedBy ? ` por ${srv.updatedBy}` : ''}` : srv.status === 'sin-activar' ? 'El servidor todavía no guarda para todos' : 'Todavía nadie guardó cambios') : 'Todo guardado';
  return <div data-anim className={`${PANEL} shrink-0 p-3`}>
    <div className="flex items-center gap-2 px-1 pb-2.5 text-[12px] font-semibold text-ink-600"><i className={`h-2 w-2 shrink-0 rounded-full ${list.length ? 'bg-amber-400' : 'bg-emerald-500'}`} /><span className="min-w-0 flex-1 truncate" title={info}>{info}</span></div>
    <div className="flex gap-2"><button type="button" onClick={() => void save()} disabled={!list.length || blocked || st.saving} title={blocked ? 'Corregí los problemas del plano para poder guardar' : undefined}
      className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 text-[13px] font-bold text-white shadow-pill transition hover:bg-brand-700 active:scale-[.98] disabled:bg-ink-100 disabled:text-ink-400 disabled:shadow-none">{st.saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}{web ? 'Guardar para todos' : 'Guardar'}</button>
      {ch.length > 0 && <Btn onClick={() => { studio.reset(); if (st.tab === 'camara') requestAnimationFrame(() => requestAnimationFrame(() => stage.rig?.fly('inicio'))); }}>Descartar</Btn>}</div>
    {!web && <p className="px-1 pt-2 text-[11px] leading-snug text-ink-400">Sin conexión al launcher: queda en este navegador. Con «Exportar» lo pasás al launcher.</p>}
    {conf && <Modal title="Otro administrador guardó cambios" onClose={() => setConf(false)} footer={<><Btn onClick={() => setConf(false)}>Seguir con lo mío</Btn><Btn kind="primary" onClick={async () => { await cargarPredio(); studio.reset(); setConf(false); }}><RefreshCw size={15} />Cargar lo último</Btn></>}>
      <p className="text-[13px] text-ink-700">Mientras editabas se guardó otra versión. Si cargás lo último se pierde lo que no guardaste; antes podés exportarlo a un archivo.</p></Modal>}
  </div>;
}

function Toolbar({ tab, editable }: { tab: StudioTab; editable: boolean }) {
  const past = useStudio(s => s.past.length > 0), future = useStudio(s => s.future.length > 0); const moved = useMoved();
  return <div className="wt-aj-bar pointer-events-none absolute bottom-4 flex justify-center" style={{ left: LEFT_W + 28, right: RIGHT_W + 28 }}><div data-anim className={`${PANEL} flex items-center gap-0.5 p-1`}>
    {tab === 'predio' && editable && <><Tool icon={<Undo2 size={16} />} t="Deshacer" k="Ctrl Z" disabled={!past} onClick={studio.undo} /><Tool icon={<Redo2 size={16} />} t="Rehacer" k="Ctrl Y" disabled={!future} onClick={studio.redo} /><Sep /></>}
    <Tool icon={<Minus size={16} />} t={'Alejar\nTambién con la rueda del mouse'} onClick={() => stage.rig?.step(1 / 1.4)} /><Tool icon={<Plus size={16} />} t={'Acercar\nTambién con la rueda del mouse'} onClick={() => stage.rig?.step(1.4)} />
    {tab === 'predio' && <><Sep /><Tool icon={<Scan size={15} />} t="Ver todo el predio" onClick={() => stage.rig?.fly('todo')}>Todo</Tool><Tool icon={<SquareDashed size={15} />} t={'Desde arriba\nPara ubicar con precisión, como en un plano'} onClick={() => stage.rig?.fly('arriba')}>Desde arriba</Tool></>}
    {tab === 'camara' && <><Sep /><Tool icon={<Undo2 size={15} />} t={'Volver a la vista fijada\nLa cámara vuelve a donde abre hoy'} disabled={!moved} onClick={() => stage.rig?.fly('inicio')}>Volver</Tool></>}
    <Sep /><Tool icon={<Eye size={15} />} t={'Ver como usuario\nEl mapa con estos cambios, sin guardarlos'} onClick={() => { if (tab === 'camara' && moved && editable) takeView(); useStudio.setState({ preview: true }); }}>Ver como usuario</Tool>
  </div></div>;
}
function PreviewBar() {
  const tab = useStudio(s => s.tab);
  return <div className="pointer-events-none absolute inset-x-0 bottom-[88px] flex justify-center"><div className={`${PANEL} flex items-center gap-1 p-1 pl-4`}><span className="pr-2 text-[12.5px] font-bold text-ink-900">Así se abre el mapa para todos</span>
    <Tool icon={<RotateCcw size={14} />} t="Repetir la entrada" onClick={() => stage.rig?.replay()}>Repetir</Tool><button type="button" onClick={() => useStudio.setState({ preview: false })} className="flex h-10 items-center gap-1.5 rounded-xl bg-brand-600 px-4 text-[13px] font-bold text-white transition hover:bg-brand-700"><Pencil size={13} />{tab === 'predio' ? 'Seguir editando' : 'Seguir ajustando'}</button></div></div>;
}

/** Llevar y traer: archivo, plano estándar y versiones anteriores. */
function Archivo() {
  const whs = useStore(s => s.ds.warehouses); const notify = useStore(s => s.notify); const plan = useStudio(s => s.plan); const file = useRef<HTMLInputElement>(null); const [vers, setVers] = useState<VersionInfo[] | null>(null); const [busy, setBusy] = useState(false); const std = useMemo(() => defaultPlan({ warehouses: whs }), [whs]);
  const out = () => { const s = useStudio.getState(), now = new Date(); const url = URL.createObjectURL(new Blob([planToFile(s.plan, now, { views: s.views, light: s.light })], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = planFileName(now); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); notify('Archivo descargado: plano, vista de inicio y luz'); };
  const inn = async (f?: File) => { if (!f) return; if (f.size > PLAN_MAX_BYTES) { notify('El archivo es demasiado grande para ser un plano del predio.', 'err'); return; } const r = planFromFile(await f.text(), whs); if (!r.ok) { notify(r.error, 'err'); return; } studio.load({ plan: r.plan, ...r.extras }); notify('Cargado en el editor: revisalo y guardalo'); };
  const row = (icon: React.ReactNode, label: string, f: () => void, off = false, t?: string) => <button type="button" disabled={off} onClick={f} title={t} className="flex h-9 min-w-0 items-center gap-2 rounded-xl px-2.5 text-[12px] font-semibold text-ink-700 transition-colors hover:bg-brand-50 hover:text-brand-700 disabled:opacity-40"><span className="text-ink-400">{icon}</span>{label}</button>;
  return <section data-anim className={`${PANEL} grid shrink-0 grid-cols-2 p-1.5`}>
    {row(<Download size={15} />, 'Exportar', out, false, 'Exportar a un archivo\nPlano, vista de inicio y luz')}{row(<Upload size={15} />, 'Importar', () => file.current?.click(), false, 'Importar de un archivo\nSe carga en el editor para revisarlo')}
    {row(<RotateCcw size={15} />, 'Estándar', () => studio.edit(std, null), samePlan(plan, std), 'Volver al plano estándar\nSe puede deshacer')}
    {conServidor() && row(busy ? <Loader2 size={15} className="animate-spin" /> : <History size={15} />, 'Versiones', async () => { setBusy(true); setVers(await versiones()); setBusy(false); }, busy, 'Versiones anteriores\nCada guardado queda registrado')}
    <input ref={file} type="file" accept=".json,application/json" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void inn(f); }} />
    {vers && <Modal title="Versiones anteriores" sub="Se cargan en el editor; nadie las ve hasta que guardes." onClose={() => setVers(null)}>
      {vers.length ? <ul className="divide-y divide-ink-100">{vers.map((v, i) => <li key={v.version} className="flex items-center justify-between gap-3 py-2.5 text-[13px]"><span><b className="text-ink-900">{fdt(v.updatedAt)}</b>{v.updatedBy && <span className="text-ink-500"> · {v.updatedBy}</span>}</span>{i === 0 ? <span className="text-[12px] font-semibold text-emerald-700">Actual</span> : <Btn small onClick={async () => { const p = await leerVersion(v.version); if (!p) { notify('No se pudo leer esa versión', 'err'); return; } studio.load({ plan: p.plan ?? std, views: p.views, light: p.light }); setVers(null); notify('Versión cargada en el editor'); }}>Cargar</Btn>}</li>)}</ul> : <p className="text-[13px] text-ink-600">Todavía no hay versiones guardadas.</p>}</Modal>}
  </section>;
}
