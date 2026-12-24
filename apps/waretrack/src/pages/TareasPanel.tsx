/* Tareas de un almacén dentro de su modal del mapa (pedido del usuario, 23 dic 2026: "vista cuadriculada horizontal,
 * animada, y abajo las anotaciones, manteniendo los filtros como en Calendario de tareas").
 *  - Semana de lunes a domingo en columnas (se desplaza a lo ancho en pantallas angostas). Hoy resaltado.
 *  - Tarjetas: hora (24 h), título, responsable, sector (Fábrica) y estado con los colores del Calendario.
 *  - Filtros del Calendario: búsqueda, estado, responsable y sector de Fábrica; y la semana.
 *  - Anotaciones del día elegido: la descripción de cada tarea de ese día.
 *  - En el modal del almacén es solo lectura (con un botón para ir a la sección Calendario). En la sección Calendario
 *    (`editable`) se cargan, editan, cambian de estado y borran tareas: abajo quedan todas las del día, con su estado.
 * Animación: al cambiar de semana las columnas entran desde el lado al que se avanza; al filtrar, las tarjetas vuelven a
 * entrar en cascada. Todo con animaciones CSS (index.css, wt-week / wt-cards): el compositor las mueve sin trabar el mapa. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock, Loader, Pencil, Plus, Search, StickyNote, User, X, type LucideIcon } from 'lucide-react';
import {
  ESTADOS, SECTORES_FABRICA, SIN_FILTROS, SIN_SECTOR, cambiarEstado, filtrarTareas, fechaDe, isoLocal, listTareas, ordenar, semanaDe, sumarDias, versionTareas,
  type EstadoTarea, type FiltrosTareas, type ResultadoTareas, type Tarea,
} from '../data/tareas';
import { launcherActive, onLauncherActive } from '../data/alasSso';
import { Select } from '../ui/Select';
import { Count } from '../ui/motion';
import { n0 } from '../ui/kit';
import { Segment } from './ErpStockSheet';
import { EstadoBtn, TareaForm, iconoTipo } from './TareaForm';
import { useStore } from '../data/store';

/** Colores e íconos de estado: los del Calendario de tareas (apps/inventario/src/features/calendario/estados.ts). */
export const EST: Record<EstadoTarea, { chip: string; dot: string; icon: LucideIcon; card: string }> = {
  'Pendiente': { chip: 'bg-amber-100 text-amber-800', dot: '#FBBF24', icon: Clock, card: 'bg-white ring-ink-200' },
  'En curso': { chip: 'bg-blue-100 text-blue-700', dot: '#3B82F6', icon: Loader, card: 'bg-blue-50/50 ring-blue-200' },
  'Hecho': { chip: 'bg-emerald-100 text-emerald-700', dot: '#10B981', icon: CheckCircle2, card: 'bg-emerald-50/40 ring-emerald-200/80' },
};
const DIA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const POLL_MS = 30000;

function rangoSemana(dias: string[]) {
  const a = fechaDe(dias[0]), b = fechaDe(dias[6]);
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()} – ${b.getDate()} ${MES[b.getMonth()]}`
    : `${a.getDate()} ${MES[a.getMonth()]} – ${b.getDate()} ${MES[b.getMonth()]}`;
}
const diaLargo = (iso: string) => { const s = fechaDe(iso).toLocaleDateString('es-PY', { weekday: 'long', day: 'numeric', month: 'long' }); return s.charAt(0).toUpperCase() + s.slice(1); };

export function TareasPanel({ deposito, conSector, editable = false, almacenes = [], onIrCalendario }: {
  deposito: string; conSector: boolean;
  /** sección Calendario: cargar, editar, cambiar estado y borrar */ editable?: boolean;
  /** almacenes habilitados (para mover una tarea de almacén al editarla) */ almacenes?: string[];
  /** modal del almacén: ir a la sección Calendario */ onIrCalendario?: () => void;
}) {
  const notify = useStore(s => s.notify);
  /** formulario abierto: 'nueva' o la tarea a editar */
  const [form, setForm] = useState<Tarea | 'nueva' | null>(null);
  const [cambiando, setCambiando] = useState<number | null>(null);
  const hoy = isoLocal(new Date());
  const [lunes, setLunes] = useState(() => semanaDe(hoy)[0]);
  const dias = useMemo(() => semanaDe(lunes), [lunes]);
  /** -1 = se fue a la semana anterior (las columnas entran desde la izquierda), 1 = a la siguiente */
  const [dir, setDir] = useState(0);
  const [res, setRes] = useState<ResultadoTareas | null>(null);
  const [f, setF] = useState<FiltrosTareas>(SIN_FILTROS);
  const [dia, setDia] = useState(hoy);
  const [foco, setFoco] = useState<number | null>(null);

  // lectura: al abrir, al cambiar de semana, cuando alguien cambia una tarea (contador de la tabla) y al volver a la pestaña
  const pedido = useRef(0); const version = useRef<number | null>(null);
  const cargar = useCallback((quieto = false) => {
    const n = ++pedido.current;
    if (!quieto) setRes(null); // semana nueva: esqueleto hasta que llegan
    listTareas(dias[0], dias[6], deposito).then(r => { if (n === pedido.current) setRes(r); });
  }, [dias, deposito]);
  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => {
    const revisar = async () => {
      if (!launcherActive() || document.visibilityState !== 'visible') return;
      const v = await versionTareas(); if (v === null) return;
      if (version.current !== null && v !== version.current) cargar(true);
      version.current = v;
    };
    revisar(); const t = setInterval(revisar, POLL_MS);
    const off = onLauncherActive(on => { if (on) revisar(); });
    return () => { clearInterval(t); off(); };
  }, [cargar]);

  // cambio guardado: la lista se actualiza enseguida (sin esperar la próxima lectura) y después se relee en silencio
  const aplicar = (id: number | null, t: Tarea | null) => setRes(r => {
    if (!r) return r;
    let rows = id === null ? r.rows : r.rows.filter(x => x.id !== id);
    if (t && t.deposito === deposito && t.fecha >= dias[0] && t.fecha <= dias[6]) rows = ordenar([...rows, t]);
    return { ...r, rows };
  });
  const guardado = (antes: Tarea | null, t: Tarea | null, msg: string) => {
    setForm(null); aplicar(antes?.id ?? null, t); notify(msg);
    if (t && t.fecha !== dia && t.fecha >= dias[0] && t.fecha <= dias[6]) setDia(t.fecha);
    if (t && (t.fecha < dias[0] || t.fecha > dias[6])) notify(`${msg}: quedó para el ${diaLargo(t.fecha).toLowerCase()}`);
    if (res?.origen === 'plataforma') cargar(true);
  };
  const estadoRapido = async (t: Tarea, e: EstadoTarea) => {
    if (t.estado === e || cambiando !== null) return;
    setCambiando(t.id); aplicar(t.id, { ...t, estado: e });
    const r = await cambiarEstado(t, e);
    setCambiando(null);
    if (!r.ok) { aplicar(t.id, t); notify(r.error, 'err'); return; }
    if (res?.origen === 'plataforma') cargar(true);
  };
  const irA = (delta: number) => { setDir(delta < 0 ? -1 : 1); setLunes(l => sumarDias(l, 7 * delta)); setFoco(null); };
  const irHoy = () => { const l = semanaDe(hoy)[0]; if (l !== lunes) { setDir(l < lunes ? -1 : 1); setLunes(l); } setDia(hoy); setFoco(null); };
  // el día elegido siempre dentro de la semana: hoy si está, si no el lunes
  useEffect(() => { if (!dias.includes(dia)) setDia(dias.includes(hoy) ? hoy : dias[0]); }, [dias]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = res?.rows ?? [];
  const vis = useMemo(() => filtrarTareas(rows, f), [rows, f]);
  const porEstado = useMemo(() => { const base = filtrarTareas(rows, f, true); return Object.fromEntries(ESTADOS.map(e => [e, base.filter(t => t.estado === e).length])) as Record<EstadoTarea, number>; }, [rows, f]);
  const porDia = useMemo(() => { const m = new Map<string, Tarea[]>(dias.map(d => [d, []])); for (const t of vis) m.get(t.fecha)?.push(t); return m; }, [vis, dias]);
  const responsables = useMemo(() => { const m = new Map<string, number>(); for (const t of rows) if (t.responsable) m.set(t.responsable, (m.get(t.responsable) ?? 0) + 1); return [...m].sort((a, b) => a[0].localeCompare(b[0])); }, [rows]);
  const sinSector = rows.some(t => !t.sector);
  const filtrado = f.q !== '' || f.estado !== 'ALL' || f.responsable !== 'ALL' || f.sector !== 'ALL';
  const set = <K extends keyof FiltrosTareas>(k: K, v: FiltrosTareas[K]) => { setF(x => ({ ...x, [k]: v })); setFoco(null); };

  const delDia = porDia.get(dia) ?? [];
  const notas = editable ? delDia : delDia.filter(t => t.descripcion);
  // las tarjetas vuelven a entrar en cascada con cada filtro (y no con cada lectura en segundo plano)
  const cardsKey = [f.q, f.estado, f.responsable, f.sector].join('|');
  const total = rows.length;
  const cargando = res === null;

  const kpi = (l: string, v: number, tone: string, dot?: string) => <div className="min-w-[124px] px-5 py-2.5 text-center max-sm:min-w-[96px] max-sm:px-3">
    <div className="flex items-center justify-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-brand-700/60">{dot && <span className="h-2 w-2 rounded-full" style={{ background: dot }} />}{l}</div>
    <div className={`mt-0.5 text-[24px] font-light leading-tight tabular-nums tracking-tight ${tone}`}><Count v={v} fmt={n0} /></div></div>;
  const ghost = 'grid h-9 w-9 place-items-center rounded-[10px] text-brand-700 transition hover:bg-brand-50 active:scale-95';

  return <div className="flex min-h-0 flex-1 flex-col">
    {/* resumen de la semana */}
    <div data-in className="flex flex-wrap items-center justify-center gap-3 px-4 pt-4">
      <div className="flex max-w-full divide-x divide-ink-100 overflow-x-auto rounded-2xl bg-white ring-1 ring-ink-200 shadow-[0_6px_18px_-12px_rgba(13,91,131,.35)] [scrollbar-width:none]">
        {kpi('Tareas de la semana', total, 'text-brand-800')}
        {kpi('Pendientes', rows.filter(t => t.estado === 'Pendiente').length, 'text-amber-700', EST.Pendiente.dot)}
        {kpi('En curso', rows.filter(t => t.estado === 'En curso').length, 'text-blue-700', EST['En curso'].dot)}
        {kpi('Hechas', rows.filter(t => t.estado === 'Hecho').length, 'text-emerald-700', EST.Hecho.dot)}
      </div>
      {res?.origen === 'demo' && <span className="rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200" title="Sin el launcher no se leen las tareas reales: estas son inventadas.">Tareas de demostración</span>}
    </div>

    {/* filtros: búsqueda · estado · responsable · sector (Fábrica) · semana */}
    <div data-in className="flex justify-center px-4 pb-3 pt-3">
      <div className="flex w-[min(1340px,100%)] items-center gap-1 rounded-[14px] bg-white p-1 ring-1 ring-ink-200 shadow-[0_1px_2px_rgba(19,36,55,.05),0_6px_18px_rgba(19,36,55,.06)] max-lg:flex-wrap">
        <label className="flex h-9 w-[280px] shrink-0 items-center gap-2 rounded-[10px] bg-brand-50/70 px-3 ring-[1.5px] ring-brand-300 shadow-[0_0_0_3px_rgba(23,114,158,.08)] transition focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-500 focus-within:shadow-[0_0_0_4px_rgba(23,114,158,.14)] max-lg:w-full">
          <Search size={16} strokeWidth={2.4} className="shrink-0 text-brand-600" />
          <input value={f.q} onChange={e => set('q', e.target.value)} placeholder="Buscar tarea, responsable o anotación" className="w-full bg-transparent text-[13px] font-medium text-ink-900 outline-none placeholder:font-normal placeholder:text-brand-700/60" />
          {f.q && <button onClick={() => set('q', '')} aria-label="Borrar búsqueda" className="text-ink-400 hover:text-ink-700"><X size={14} /></button>}
        </label>
        <Segment opts={[{ id: 'ALL', label: 'Todas', n: ESTADOS.reduce((s, e) => s + porEstado[e], 0) }, ...ESTADOS.map(e => ({ id: e, label: e, n: porEstado[e], dot: EST[e].dot }))]}
          v={f.estado} set={v => set('estado', (f.estado === v ? 'ALL' : v) as FiltrosTareas['estado'])} />
        <Select label="Responsable" placeholder="Responsable" value={f.responsable} onChange={v => set('responsable', v)} width="w-[170px]" menuWidth="w-[260px]" align="right"
          options={[{ id: 'ALL', label: 'Todos los responsables' }, ...responsables.map(([r, n]) => ({ id: r, label: r, n }))]} />
        {conSector && <Select label="Sector" placeholder="Sector" value={f.sector} onChange={v => set('sector', v)} width="w-[150px]" menuWidth="w-[230px]" align="right"
          options={[{ id: 'ALL', label: 'Todos los sectores' }, ...SECTORES_FABRICA.map(s => ({ id: s, label: s, n: rows.filter(t => t.sector === s).length })), ...(sinSector ? [{ id: SIN_SECTOR, label: 'Sin sector', n: rows.filter(t => !t.sector).length }] : [])]} />}
        <div className="ml-auto flex shrink-0 items-center gap-0.5 pl-1 max-lg:ml-0 max-lg:w-full max-lg:flex-wrap">
          <button onClick={() => irA(-1)} aria-label="Semana anterior" title="Semana anterior" className={ghost}><ChevronLeft size={18} /></button>
          <div className="min-w-[112px] text-center text-[12.5px] font-extrabold tabular-nums text-brand-800" aria-live="polite">{rangoSemana(dias)}</div>
          <button onClick={() => irA(1)} aria-label="Semana siguiente" title="Semana siguiente" className={ghost}><ChevronRight size={18} /></button>
          <button onClick={irHoy} disabled={dias.includes(hoy) && dia === hoy} className="ml-1 h-9 rounded-[10px] px-3 text-[12.5px] font-bold text-brand-700 ring-1 ring-ink-200 transition hover:ring-brand-300 active:scale-95 disabled:opacity-40">Hoy</button>
          {editable && <button onClick={() => setForm('nueva')} disabled={cargando || !!res?.sinPermiso} title={`Nueva tarea para el ${diaLargo(dia).toLowerCase()}`}
            className="ml-1.5 inline-flex h-9 items-center gap-1.5 rounded-[10px] max-lg:ml-auto bg-brand-600 px-3.5 text-[12.5px] font-extrabold text-white shadow-pill transition hover:bg-brand-700 active:scale-95 disabled:opacity-45"><Plus size={16} strokeWidth={2.6} />Nueva tarea</button>}
        </div>
      </div>
    </div>

    {res?.sinPermiso && <div role="alert" className="mx-6 mb-2 rounded-xl bg-amber-50 px-3 py-2 text-[12px] font-semibold text-amber-800 ring-1 ring-amber-200">No tenés habilitado el Calendario de tareas. Si lo necesitás, pedile al administrador que te lo habilite.</div>}
    {res?.error && <div role="alert" className="mx-6 mb-2 rounded-xl bg-red-50 px-3 py-2 text-[12px] font-semibold text-red-700 ring-1 ring-red-200">{res.error} Las tareas pueden estar; probá de nuevo en un momento.</div>}

    {/* cuadrícula de la semana */}
    <div className="min-h-0 flex-1 overflow-auto border-t border-ink-100 bg-[#F6F9FC]">
      <div key={lunes} className="wt-week grid min-w-[1100px] grid-cols-7 gap-2.5 px-4 pt-4" style={{ ['--dx' as string]: `${dir * 48}px` }}>
        {dias.map((d, i) => {
          const lista = porDia.get(d) ?? []; const esHoy = d === hoy; const elegido = d === dia; const fd = fechaDe(d);
          return <section key={d} data-col style={{ ['--d' as string]: `${i * 40}ms` }} aria-label={diaLargo(d)}
            className={`flex min-h-[260px] flex-col rounded-2xl ring-1 transition-[box-shadow,background-color] duration-300 ${elegido ? 'bg-white ring-2 ring-brand-500 shadow-[0_14px_30px_-18px_rgba(13,91,131,.55)]' : esHoy ? 'bg-white/90 ring-brand-200' : 'bg-white/60 ring-ink-200/80'}`}>
            <button onClick={() => { setDia(d); setFoco(null); }} aria-pressed={elegido} className="flex items-center gap-2.5 rounded-t-2xl px-3 pb-2 pt-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[17px] font-light tabular-nums ${esHoy ? 'bg-brand-600 text-white shadow-pill' : 'bg-brand-50 text-brand-800'}`}>{fd.getDate()}</span>
              <span className="min-w-0 flex-1"><span className={`block text-[12.5px] font-extrabold ${esHoy ? 'text-brand-700' : 'text-ink-800'}`}>{DIA[i]}{esHoy && <span className="ml-1.5 text-[10.5px] font-bold text-brand-500">Hoy</span>}</span>
                <span className="block text-[11px] text-ink-400">{MES[fd.getMonth()]}</span></span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${lista.length ? 'bg-brand-50 text-brand-700' : 'text-ink-300'}`}>{lista.length || '—'}</span>
            </button>
            <div key={cardsKey} className="wt-cards flex flex-1 flex-col gap-2 px-2 pb-2">
              {cargando ? [0, 1].map(k => <div key={k} className="h-[74px] animate-pulse rounded-xl bg-ink-100/70" />)
                : lista.length ? lista.map((t, j) => <Card key={t.id} t={t} sector={conSector} foco={foco === t.id} d={i * 40 + j * 45} editable={editable}
                  onClick={() => { setDia(d); setFoco(t.id); if (editable) setForm(t); }} />)
                  : <div className="grid flex-1 place-items-center py-6 text-[11.5px] text-ink-300">{filtrado && (rows.some(x => x.fecha === d)) ? 'Nada con estos filtros' : 'Sin tareas'}</div>}
            </div>
          </section>;
        })}
      </div>

      {/* anotaciones del día elegido */}
      <div className="px-4 pb-5 pt-4">
        <div key={dia + cardsKey} className="wt-swap rounded-2xl bg-white ring-1 ring-ink-200 shadow-[0_6px_18px_-14px_rgba(13,91,131,.4)]">
          <div className="flex items-center gap-2.5 border-b border-ink-100 px-5 py-3">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600"><StickyNote size={16} /></span>
            <h3 className="text-[14px] font-extrabold text-brand-800">{editable ? 'Tareas del día' : 'Anotaciones'}</h3>
            <span className="text-[12.5px] text-ink-500">{diaLargo(dia)}</span>
            <span className="ml-auto text-[11.5px] text-ink-400">{delDia.length ? `${n0(delDia.length)} ${delDia.length === 1 ? 'tarea' : 'tareas'} · ${n0(delDia.filter(t => t.descripcion).length)} con anotación` : ''}</span>
            {editable && <button onClick={() => setForm('nueva')} disabled={cargando || !!res?.sinPermiso} className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[12px] font-bold text-brand-700 ring-1 ring-ink-200 transition hover:ring-brand-300 active:scale-95 disabled:opacity-45"><Plus size={14} />Agregar a este día</button>}
          </div>
          {cargando ? <div className="px-5 py-6 text-[12.5px] text-ink-400">Leyendo tareas…</div>
            : notas.length ? <ul className="divide-y divide-ink-100">
              {notas.map(t => { const E = EST[t.estado]; const Tipo = iconoTipo(t.titulo); return <li key={t.id} className={`grid grid-cols-[40px_1fr_auto] items-start gap-x-4 px-5 py-3 transition-colors duration-500 max-md:grid-cols-[40px_1fr] ${foco === t.id ? 'bg-brand-50/80' : ''}`}>
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600" title={t.hora ? `Hora: ${t.hora}` : undefined}><Tipo size={17} /></span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><span className="text-[13px] font-bold text-ink-900">{t.titulo}</span>
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${E.chip}`}><E.icon size={11} />{t.estado}</span>
                    {t.responsable && <span className="inline-flex items-center gap-1 text-[11.5px] text-ink-500"><User size={12} />{t.responsable}</span>}
                    {conSector && t.sector && <span className="rounded-md bg-ink-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-ink-600">{t.sector}</span>}</div>
                  {t.descripcion ? <p className="mt-1 max-w-[75ch] whitespace-pre-line text-[12.5px] leading-relaxed text-ink-600">{t.descripcion}</p>
                    : <p className="mt-1 text-[12px] text-ink-300">Sin anotación</p>}
                </div>
                {editable && <div className="flex items-center gap-1.5 max-md:col-start-2 max-md:mt-2">
                  <div className="flex gap-1" role="group" aria-label={`Estado de ${t.titulo}`}>{ESTADOS.map(e => <EstadoBtn key={e} e={e} small on={t.estado === e} disabled={cambiando === t.id} onClick={() => estadoRapido(t, e)} />)}</div>
                  <button onClick={() => setForm(t)} title="Editar tarea" aria-label={`Editar ${t.titulo}`} className="grid h-7 w-7 place-items-center rounded-lg text-ink-500 ring-1 ring-ink-200 transition hover:text-brand-700 hover:ring-brand-300"><Pencil size={13} /></button>
                </div>}</li>; })}
            </ul>
            : <div className="flex items-center gap-2 px-5 py-6 text-[12.5px] text-ink-400"><CalendarDays size={15} />{delDia.length ? 'Las tareas de este día no tienen anotaciones.' : editable ? 'Sin tareas este día. Con «Agregar a este día» cargás una.' : 'Sin tareas este día.'}</div>}
          {editable
            ? <div className="border-t border-ink-100 px-5 py-2.5 text-[11px] text-ink-400">{res?.origen === 'demo' ? 'Tareas de demostración: los cambios no se guardan.' : 'Es el mismo Calendario de tareas del launcher: los cambios se ven en los dos lados.'}</div>
            : <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 px-5 py-2.5 text-[11px] text-ink-400">
              <span>Para cargar o editar tareas, entrá a la sección Calendario.</span>
              {onIrCalendario && <button onClick={onIrCalendario} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-bold text-brand-700 ring-1 ring-ink-200 transition hover:ring-brand-300 active:scale-95">Ir a Calendario<ArrowRight size={14} /></button>}
            </div>}
        </div>
      </div>
    </div>
    {form && <TareaForm tarea={form === 'nueva' ? null : form} deposito={deposito} fecha={dia} almacenes={almacenes} demo={res?.origen === 'demo'}
      responsables={responsables.map(([r]) => r)} onClose={() => setForm(null)} onSaved={(t, msg) => guardado(form === 'nueva' ? null : form, t, msg)} />}
  </div>;
}

function Card({ t, sector, foco, d, editable, onClick }: { t: Tarea; sector: boolean; foco: boolean; d: number; editable: boolean; onClick: () => void }) {
  const E = EST[t.estado]; const Tipo = iconoTipo(t.titulo);
  return <button onClick={onClick} style={{ ['--d' as string]: `${d}ms` }} title={`${t.titulo}${t.descripcion ? '\n' + t.descripcion : ''}${editable ? '\nClic para editar' : ''}`}
    className={`group w-full rounded-xl px-2.5 py-2 text-left ring-1 transition-[box-shadow,transform] duration-200 hover:-translate-y-px hover:shadow-[0_10px_22px_-14px_rgba(13,91,131,.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${E.card} ${foco ? '!ring-2 !ring-brand-500' : ''}`}>
    <div className="flex items-center justify-between gap-2">
      <span className="flex items-center gap-1 text-[12px] font-bold tabular-nums text-brand-700"><Tipo size={13} className="text-brand-500" />{t.hora}</span>
      <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${E.chip}`}><E.icon size={10.5} />{t.estado}</span>
    </div>
    <div className={`mt-1 line-clamp-2 text-[12.5px] font-semibold leading-snug ${t.estado === 'Hecho' ? 'text-ink-500' : 'text-ink-900'}`}>{t.titulo}</div>
    <div className="mt-1 flex items-center gap-1.5 text-[11px] text-ink-500">
      {t.responsable && <span className="truncate">{t.responsable}</span>}
      {sector && t.sector && <span className="shrink-0 rounded bg-white/80 px-1 text-[10px] font-semibold text-ink-600 ring-1 ring-ink-200">{t.sector}</span>}
      {t.descripcion && <StickyNote size={11} className="ml-auto shrink-0 text-ink-400" aria-label="Tiene anotación" />}
    </div>
  </button>;
}
