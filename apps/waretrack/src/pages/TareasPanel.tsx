/* Tareas de un almacén: en su modal del mapa (24 dic 2026, pedido del usuario: "que aparezca el mes
 * completo arriba pero horizontalmente y según la fecha que elijamos aparezcan las tareas").
 *  - Arriba, el mes entero en una sola fila: cada día es una casilla cuadrada con su cantidad y una barra con los colores de estado. Clic = ese día.
 *  - En Fábrica, los sectores del Calendario de tareas con su ícono y la cantidad del mes ("Todos" primero, para que ninguna
 *    quede escondida). El sector filtra la tira del mes y la lista.
 *  - Abajo, la lista del día como en el Calendario del launcher: búsqueda, estado con contador, responsable y las tareas
 *    numeradas en tarjetas (dos o tres por fila según el ancho), con un sello verde las hechas; se toca la tarjeta para cambiar el estado o editarla (TareaForm). */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Anvil, ArrowRight, CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, CircleHelp, Clock, Factory, LayoutGrid, ListChecks, Loader, MessageSquareWarning, Moon, Pause, Play, Plus, Search, StickyNote, User, Warehouse, X, type LucideIcon } from 'lucide-react';
import {
  ESTADOS, SECTORES_FABRICA, SIN_FILTROS, SIN_SECTOR, cambiarEstado, diaSiguiente, fechaDe, filtrarTareas, isoLocal, listTareas, mesDe, moverMes, ordenar, pasarAlDia, terminadasAbajo, versionTareas,
  type EstadoTarea, type FiltrosTareas, type ResultadoTareas, type Tarea,
} from '../data/tareas';
import { launcherActive, onLauncherActive } from '../data/alasSso';
import { Select } from '../ui/Select';
import { reduced, useSlidePill } from '../ui/motion';
import { n0 } from '../ui/kit';
import { TareaForm, iconoTipo } from './TareaForm';
import { useStore } from '../data/store';

/** Colores e íconos de estado: los del Calendario de tareas (apps/inventario/src/features/calendario/estados.ts). */
export const EST: Record<EstadoTarea, { chip: string; dot: string; icon: LucideIcon; card: string }> = {
  'Pendiente': { chip: 'bg-amber-100 text-amber-800', dot: '#FBBF24', icon: Clock, card: 'bg-white ring-ink-200' },
  'En curso': { chip: 'bg-blue-100 text-blue-700', dot: '#3B82F6', icon: Loader, card: 'bg-blue-50/50 ring-blue-200' },
  'Hecho': { chip: 'bg-emerald-100 text-emerald-700', dot: '#10B981', icon: CheckCircle2, card: 'bg-emerald-50/40 ring-emerald-200/80' },
};
const EN_LISTA: Record<EstadoTarea, string> = { 'Pendiente': 'Pendientes', 'En curso': 'En curso', 'Hecho': 'Hechas' };
/** Ícono de cada sector de Fábrica: los mismos del Calendario de tareas. */
const SECTOR_ICON: Record<string, LucideIcon> = { 'Depósito': Warehouse, 'Fábrica': Factory, 'Metalúrgica': Anvil, 'Reclamos': MessageSquareWarning, 'Trabajo nocturno': Moon, 'Notas': StickyNote };
const DIA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const POLL_MS = 30000;
const AZUL = 'bg-gradient-to-r from-[#1A86C8] to-brand-600';
/* ancho máximo del contenido (2048 px): en 2560 y 4K queda centrado en vez de estirarse de punta a punta */
const GUTTER = 'px-[max(1rem,calc((100%_-_2048px)/2))] max-sm:px-3';
const MARGEN = 'mx-[max(1rem,calc((100%_-_2048px)/2))] max-sm:mx-3';
const RESUMEN = 'inline-flex items-center gap-1 max-sm:flex-col max-sm:justify-center max-sm:gap-0 max-sm:rounded-lg max-sm:bg-ink-50 max-sm:py-1 max-sm:leading-tight';

const diaNombre = (iso: string) => fechaDe(iso).toLocaleDateString('es-PY', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
const diaLargo = (iso: string) => { const s = diaNombre(iso); return s.charAt(0).toUpperCase() + s.slice(1); };
const cuantas = (n: number) => `${n0(n)} ${n === 1 ? 'tarea' : 'tareas'}`;

/* Círculo de iniciales: siempre el mismo color para la misma persona. */
const AVATAR = ['bg-sky-100 text-sky-700', 'bg-violet-100 text-violet-700', 'bg-emerald-100 text-emerald-700', 'bg-amber-100 text-amber-800', 'bg-rose-100 text-rose-700', 'bg-teal-100 text-teal-700', 'bg-indigo-100 text-indigo-700'];
const iniciales = (n: string) => n.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('');
const colorDe = (n: string) => AVATAR[[...n].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATAR.length];

export function TareasPanel({ deposito, conSector, almacenes = [] }: {
  deposito: string; conSector: boolean;
  /** almacenes habilitados (para mover una tarea de almacén al editarla) */ almacenes?: string[];
}) {
  const notify = useStore(s => s.notify);
  /** formulario abierto: 'nueva' o la tarea a editar */
  const [form, setForm] = useState<Tarea | 'nueva' | null>(null);
  const hoy = isoLocal(new Date());
  const [dia, setDia] = useState(hoy);
  const mes = dia.slice(0, 7); const dias = useMemo(() => mesDe(mes + '-01'), [mes]);
  /** -1 = se fue para atrás (lo nuevo entra desde la izquierda), 1 = para adelante */
  const [dir, setDir] = useState(0); const [dirMes, setDirMes] = useState(0);
  const [res, setRes] = useState<ResultadoTareas | null>(null);
  const [f, setF] = useState<FiltrosTareas>(SIN_FILTROS);

  // lectura: al abrir, al cambiar de mes, cuando alguien cambia una tarea (contador de la tabla) y al volver a la pestaña
  const pedido = useRef(0); const version = useRef<number | null>(null);
  const cargar = useCallback((quieto = false) => {
    const n = ++pedido.current;
    if (!quieto) setRes(null); // mes nuevo: esqueleto hasta que llegan
    listTareas(dias[0], dias[dias.length - 1], deposito).then(r => { if (n === pedido.current) setRes(r); });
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
  // con el formulario abierto, Esc cierra solo el formulario (y no la tabla del almacén que está detrás)
  useEffect(() => { if (!form) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setForm(null); } };
    document.addEventListener('keydown', k, true); return () => document.removeEventListener('keydown', k, true); }, [form]);

  const elegir = (d: string) => { if (d === dia) return; setDir(d < dia ? -1 : 1); if (d.slice(0, 7) !== mes) setDirMes(d < dia ? -1 : 1); setDia(d); };
  const irMes = (n: number) => { const m = moverMes(mes, n); elegir(hoy.startsWith(m) ? hoy : m + '-01'); };

  // cambio guardado: la lista se actualiza enseguida (sin esperar la próxima lectura) y después se relee en silencio
  const enMes = (d: string) => d >= dias[0] && d <= dias[dias.length - 1];
  const aplicar = (id: number | null, t: Tarea | null) => setRes(r => {
    if (!r) return r;
    let rows = id === null ? r.rows : r.rows.filter(x => x.id !== id);
    if (t && t.deposito === deposito && enMes(t.fecha)) rows = ordenar([...rows, t]);
    return { ...r, rows };
  });
  const releer = () => { if (res?.origen === 'plataforma') cargar(true); };
  const guardado = (antes: Tarea | null, t: Tarea | null, msg: string, /** no terminada: la tarea se va al otro día, la pantalla queda en este */ quedarse = false) => {
    setForm(null); aplicar(antes?.id ?? null, t);
    if (quedarse) notify(msg); else if (t && !enMes(t.fecha)) notify(`${msg}: quedó para el ${diaNombre(t.fecha)}`); else { notify(msg); if (t && t.fecha !== dia) elegir(t.fecha); }
    // en Fábrica, si quedó en otro sector que el filtrado, se muestran todos: que no parezca que desapareció
    if (t && f.sector !== 'ALL' && t.sector !== f.sector) set('sector', 'ALL');
    releer();
  };

  /** Botones de la tarjeta: se ve al instante y, si no se pudo guardar, vuelve a como estaba. */ const [cambiando, setCambiando] = useState<number | null>(null);
  const rapido = async (t: Tarea, estado: EstadoTarea, /** no terminada: a qué día pasa */ fecha?: string) => {
    if (cambiando !== null) return; setCambiando(t.id); aplicar(t.id, { ...t, estado, ...(fecha ? { fecha, orden: null } : {}) });
    const r = fecha ? await pasarAlDia(t, fecha) : await cambiarEstado(t, estado); setCambiando(null);
    if (!r.ok) { aplicar(t.id, t); notify(r.error, 'err'); return; }
    if (fecha) notify(`No terminada: pasó al ${diaNombre(fecha)}`); releer();
  };

  const rows = res?.rows ?? []; const cargando = res === null; const bloqueado = cargando || !!res?.sinPermiso;
  const vis = useMemo(() => filtrarTareas(rows, f), [rows, f]);
  const porDia = useMemo(() => { const m = new Map<string, Tarea[]>(); for (const t of vis) { const l = m.get(t.fecha); if (l) l.push(t); else m.set(t.fecha, [t]); } return m; }, [vis]);
  const delDia = useMemo(() => terminadasAbajo(porDia.get(dia) ?? []), [porDia, dia]);
  const porEstado = useMemo(() => { const base = filtrarTareas(rows, f, true).filter(t => t.fecha === dia); return { ALL: base.length, ...Object.fromEntries(ESTADOS.map(e => [e, base.filter(t => t.estado === e).length])) } as Record<'ALL' | EstadoTarea, number>; }, [rows, f, dia]);
  const responsables = useMemo(() => { const m = new Map<string, number>(); for (const t of rows) if (t.responsable) m.set(t.responsable, (m.get(t.responsable) ?? 0) + 1); return [...m].sort((a, b) => a[0].localeCompare(b[0])); }, [rows]);
  const sectores = useMemo(() => { const sin = rows.filter(t => !t.sector).length;
    return [{ id: 'ALL', label: 'Todos', icon: LayoutGrid, n: rows.length }, ...SECTORES_FABRICA.map(s => ({ id: s as string, label: s as string, icon: SECTOR_ICON[s], n: rows.filter(t => t.sector === s).length })), ...(sin ? [{ id: SIN_SECTOR, label: 'Sin sector', icon: CircleHelp, n: sin }] : [])]; }, [rows]);
  useEffect(() => { if (res && f.sector === SIN_SECTOR && !rows.some(t => !t.sector)) set('sector', 'ALL'); }, [res]); // eslint-disable-line react-hooks/exhaustive-deps
  const filtrado = f.q !== '' || f.estado !== 'ALL' || f.responsable !== 'ALL';
  const set = <K extends keyof FiltrosTareas>(k: K, v: FiltrosTareas[K]) => setF(x => ({ ...x, [k]: v }));
  const proxima = delDia.length ? undefined : dias.find(d => d > dia && porDia.get(d)?.some(t => t.estado !== 'Hecho'));
  const lugar = conSector && f.sector !== 'ALL' ? `${deposito} · ${f.sector === SIN_SECTOR ? 'Sin sector' : f.sector}` : deposito;
  // las tareas vuelven a entrar en cascada con cada día y filtro (y no con cada lectura en segundo plano)
  const listKey = [dia, f.q, f.estado, f.responsable, f.sector, cargando].join('|');
  const lista = useAcomodo(listKey, delDia.map(t => t.id).join());
  const icono = 'grid h-9 w-9 place-items-center rounded-[10px] text-brand-700 transition hover:bg-brand-50 active:scale-95 max-md:h-10 max-md:w-10';

  /* Todas las resoluciones (28 dic 2026, pedido del usuario): en celular y en ventanas muy bajas se desplaza el panel
     entero (no una lista chiquita adentro); en pantallas muy anchas el contenido no pasa de ANCHO y queda centrado;
     en alturas cortas (1366×768, 1280×720) los márgenes se achican para que entren más tareas. */
  return <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden bg-[#F6F9FC] max-md:overflow-y-auto max-md:overscroll-contain [@media(max-height:620px)]:overflow-y-auto [@media(max-height:620px)]:overscroll-contain">
    {/* el mes, en una sola fila */}
    <div data-in className={`shrink-0 border-b border-ink-100 bg-white pb-3 pt-3 [@media(max-height:800px)]:pb-2 [@media(max-height:800px)]:pt-2 ${GUTTER}`}>
      <div className="mb-2 flex flex-wrap items-center gap-x-1 gap-y-2 max-sm:mb-2.5">
        <button onClick={() => irMes(-1)} aria-label="Mes anterior" title="Mes anterior" className={icono}><ChevronLeft size={19} /></button>
        <h3 className="min-w-[168px] text-center text-[19px] font-light tracking-tight text-brand-700 max-sm:min-w-[132px] max-sm:text-[17px]" aria-live="polite">{MESES[+mes.slice(5) - 1]} <span className="text-brand-700/60">{mes.slice(0, 4)}</span></h3>
        <button onClick={() => irMes(1)} aria-label="Mes siguiente" title="Mes siguiente" className={icono}><ChevronRight size={19} /></button>
        <button onClick={() => elegir(hoy)} disabled={dia === hoy} className="ml-1 h-9 rounded-[10px] px-3.5 text-[12.5px] font-bold text-brand-700 ring-1 ring-ink-200 transition hover:ring-brand-300 active:scale-95 disabled:opacity-40 max-md:h-10">Hoy</button>
        {res?.origen === 'demo' && <span className="ml-2 whitespace-nowrap rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200 max-sm:ml-auto max-sm:px-2.5" title="Sin el launcher no se leen las tareas reales: estas son inventadas y los cambios no se guardan."><span className="sm:hidden">Demo</span><span className="max-sm:hidden">Tareas de demostración</span></span>}
        {/* resumen del mes: en una línea a la derecha; en celular, cuatro cifras parejas debajo del mes */}
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-500 max-sm:ml-0 max-sm:grid max-sm:basis-full max-sm:grid-cols-4 max-sm:gap-1 max-sm:text-[11px]">
          {!cargando && <><span className={RESUMEN}><b className="text-[13px] text-brand-800">{n0(vis.length)}</b> en el mes</span>
            {ESTADOS.map(e => <span key={e} className={RESUMEN}><span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: EST[e].dot }} /><span className="max-sm:text-[13px] max-sm:font-bold max-sm:text-brand-800">{n0(vis.filter(t => t.estado === e).length)}</span></span> {EN_LISTA[e].toLowerCase()}</span>)}</>}
        </div>
      </div>
      <TiraMes dias={dias} dia={dia} hoy={hoy} dir={dirMes} porDia={porDia} cargando={cargando} onDia={elegir} />
    </div>

    {conSector && <Sectores items={sectores} v={f.sector} set={v => set('sector', v)} />}

    {res?.sinPermiso && <div role="alert" className={`${MARGEN} mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[12px] font-semibold text-amber-800 ring-1 ring-amber-200`}>No tenés habilitado el Calendario de tareas. Si lo necesitás, pedile al administrador que te lo habilite.</div>}
    {res?.error && <div role="alert" className={`${MARGEN} mt-3 rounded-xl bg-red-50 px-3 py-2 text-[12px] font-semibold text-red-700 ring-1 ring-red-200`}>{res.error} Las tareas pueden estar; probá de nuevo en un momento.</div>}

    {/* la lista del día elegido */}
    <section data-in aria-label={diaLargo(dia)} className={`${MARGEN} my-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-ink-200 shadow-[0_10px_28px_-20px_rgba(13,91,131,.55)] max-md:flex-none max-sm:my-3 [@media(max-height:800px)]:my-3 [@media(max-height:620px)]:flex-none`}>
      <header className={`flex items-center gap-3 px-4 py-3 text-white max-sm:px-3 [@media(max-height:800px)]:py-2.5 ${AZUL}`}>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25 max-sm:hidden [@media(max-height:800px)]:h-10 [@media(max-height:800px)]:w-10"><ListChecks size={21} /></span>
        <div key={dia} className="wt-swap min-w-0 flex-1" style={{ ['--sx' as string]: `${dir * 24}px` }}>
          <h4 className="flex min-w-0 items-center gap-2 text-[18px] font-extrabold leading-tight tracking-tight max-sm:text-[16px]"><span className="truncate">{diaLargo(dia)}</span>{dia === hoy && <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-bold">Hoy</span>}</h4>
          <p className="truncate text-[12.5px] text-white/85">{cargando ? 'Leyendo tareas…' : `${cuantas(porEstado.ALL)} · ${lugar}`}</p>
        </div>
        <button onClick={() => setForm('nueva')} disabled={bloqueado} title={`Nueva tarea para el ${diaNombre(dia)}`}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full bg-white px-4 text-[13px] font-extrabold text-brand-700 shadow-[0_8px_18px_-10px_rgba(0,0,0,.5)] transition hover:bg-brand-50 active:scale-95 disabled:opacity-60 max-[479px]:h-11 max-[479px]:w-11 max-[479px]:px-0"><Plus size={17} strokeWidth={2.8} className="max-[479px]:h-5 max-[479px]:w-5" /><span className="max-[479px]:sr-only">Nueva tarea</span></button>
      </header>
      {/* búsqueda arriba de los filtros cuando no entran en una fila; en celular cada cosa ocupa todo el ancho */}
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 px-4 py-3 max-sm:px-3 [@media(max-height:800px)]:py-2.5">
        <label className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl bg-ink-50 px-3.5 ring-1 ring-ink-200 transition focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-400 max-lg:basis-full lg:min-w-[260px] max-md:h-11">
          <Search size={17} className="shrink-0 text-brand-600" />
          <input value={f.q} onChange={e => set('q', e.target.value)} placeholder="Buscar tarea o responsable…" aria-label="Buscar tarea o responsable" className="w-full min-w-0 bg-transparent text-[13.5px] text-ink-900 outline-none placeholder:text-ink-400 max-md:text-[16px]" />
          {f.q && <button onClick={() => set('q', '')} aria-label="Borrar búsqueda" className="-mr-2 grid h-9 w-9 shrink-0 place-items-center text-ink-400 hover:text-ink-700"><X size={15} /></button>}
        </label>
        <EstadoChips v={f.estado} n={porEstado} set={v => set('estado', v)} />
        <Select label="Responsable" placeholder="Responsable" value={f.responsable} onChange={v => set('responsable', v)} width="w-full sm:w-[180px]" menuWidth="w-[260px] max-w-[calc(100vw-2.5rem)]" align="right" tone="field" className="ml-auto max-sm:ml-0 max-sm:basis-full"
          options={[{ id: 'ALL', label: 'Todos los responsables' }, ...responsables.map(([r, n]) => ({ id: r, label: r, n }))]} />
      </div>
      <div className="min-h-[200px] flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin] max-md:flex-none max-md:overflow-visible [@media(max-height:620px)]:flex-none [@media(max-height:620px)]:overflow-visible">
        {cargando ? <div className="grid gap-3 p-4 max-sm:p-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(430px, 100%), 1fr))' }}>{[0, 1, 2].map(k => <div key={k} className="h-[140px] animate-pulse rounded-2xl bg-ink-100/70" />)}</div>
          : delDia.length ? <ol key={listKey} ref={lista} className="wt-cards grid gap-3 p-4 max-sm:p-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(430px, 100%), 1fr))' }}>
            {delDia.map((t, i) => <Fila key={t.id} t={t} i={i} sector={conSector} ocupado={cambiando === t.id} onAbrir={() => setForm(t)} onEstado={(e, fecha) => rapido(t, e, fecha)} />)}
            <li data-id="nueva" style={{ ['--d' as string]: `${Math.min(delDia.length, 10) * 40}ms` }}><button onClick={() => setForm('nueva')} disabled={bloqueado} title={`Nueva tarea para el ${diaNombre(dia)}`}
              className="group flex h-full min-h-[92px] w-full items-center justify-center gap-2.5 rounded-2xl border-[1.5px] border-dashed border-ink-300 text-[13px] font-bold text-ink-500 outline-none transition hover:border-brand-400 hover:bg-brand-50/60 hover:text-brand-700 focus-visible:ring-2 focus-visible:ring-brand-400 disabled:opacity-50">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-50 text-brand-600 transition group-hover:bg-white"><Plus size={17} strokeWidth={2.6} /></span>Agregar a este día</button></li>
          </ol>
            : <div key={listKey} className="wt-swap grid h-full min-h-[200px] place-items-center p-6 text-center"><div>
              <CalendarDays size={30} strokeWidth={1.4} className="mx-auto text-brand-300" />
              <p className="mt-2 text-[14px] font-semibold text-ink-700">{filtrado && rows.some(t => t.fecha === dia) ? 'Nada este día con esos filtros' : f.sector !== 'ALL' && rows.some(t => t.fecha === dia) ? 'Sin tareas de este sector este día' : 'Sin tareas este día'}</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {filtrado && <button onClick={() => setF(x => ({ ...SIN_FILTROS, sector: x.sector }))} className="h-9 rounded-xl px-3.5 text-[12.5px] font-bold text-brand-700 ring-1 ring-ink-200 transition hover:ring-brand-300 active:scale-95">Quitar filtros</button>}
                {proxima && <button onClick={() => elegir(proxima)} className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-[12.5px] font-bold text-brand-700 ring-1 ring-ink-200 transition hover:ring-brand-300 active:scale-95">Ir al {diaNombre(proxima)}<ArrowRight size={14} /></button>}
              </div></div></div>}
      </div>
    </section>
    {form && createPortal(<TareaForm tarea={form === 'nueva' ? null : form} deposito={deposito} fecha={dia} sector={f.sector === 'ALL' || f.sector === SIN_SECTOR ? null : f.sector} almacenes={almacenes} demo={res?.origen === 'demo'}
      responsables={responsables.map(([r]) => r)} onClose={() => setForm(null)} onSaved={(t, msg, quedarse) => guardado(form === 'nueva' ? null : form, t, msg, quedarse)} />, document.body)}
  </div>;
}

/** Fila que se desplaza de costado (tira del mes, sectores, estados): el borde del lado donde hay más se desvanece,
 *  la rueda del mouse la corre de costado (sin barra a la vista no habría cómo en una computadora) y el elegido
 *  ([data-active=true]) queda centrado cada vez que cambia `activo`. Con movimiento reducido salta sin deslizar. */
function useCarril<T extends HTMLElement>(activo: unknown) {
  const ref = useRef<T>(null); const montado = useRef(false);
  const centrar = useCallback((suave: boolean) => {
    const c = ref.current, b = c?.querySelector<HTMLElement>('[data-active=true]'); if (!c || !b || c.scrollWidth <= c.clientWidth + 1) return;
    const rc = c.getBoundingClientRect(), rb = b.getBoundingClientRect();
    c.scrollTo({ left: c.scrollLeft + rb.left - rc.left - (c.clientWidth - rb.width) / 2, behavior: suave && !reduced() ? 'smooth' : 'auto' });
  }, []);
  useEffect(() => { centrar(montado.current); montado.current = true; }, [activo, centrar]);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const bordes = () => { const max = c.scrollWidth - c.clientWidth; c.toggleAttribute('data-fl', c.scrollLeft > 2); c.toggleAttribute('data-fr', c.scrollLeft < max - 2); };
    const rueda = (e: WheelEvent) => {
      const max = c.scrollWidth - c.clientWidth; if (e.ctrlKey || max <= 1 || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      if ((e.deltaY < 0 && c.scrollLeft <= 0) || (e.deltaY > 0 && c.scrollLeft >= max - 1)) return; // en la punta: que siga la página
      e.preventDefault(); c.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    };
    bordes(); c.addEventListener('scroll', bordes, { passive: true }); c.addEventListener('wheel', rueda, { passive: false });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { centrar(false); bordes(); });
    ro?.observe(c); if (c.firstElementChild) ro?.observe(c.firstElementChild);
    return () => { c.removeEventListener('scroll', bordes); c.removeEventListener('wheel', rueda); ro?.disconnect(); };
  }, [centrar]);
  return ref;
}

/** Todos los días del mes en una fila. Con el teclado: ← → cambian de día, Inicio y Fin van a las puntas.
 *  Cada casilla tiene un mínimo (--celda: 44 px en celular para el dedo, 40 en tablet, 36 en computadora): si el mes no
 *  entra, la fila se desplaza de costado (con imán en pantallas táctiles) y se centra sola en el día elegido. */
function TiraMes({ dias, dia, hoy, dir, porDia, cargando, onDia }: { dias: string[]; dia: string; hoy: string; dir: number; porDia: Map<string, Tarea[]>; cargando: boolean; onDia: (d: string) => void }) {
  const pill = useSlidePill(dia); const box = useCarril<HTMLDivElement>(dia);
  const tecla = (e: React.KeyboardEvent) => { const i = dias.indexOf(dia); const j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? dias.length - 1 : -1;
    if (j < 0 || j >= dias.length) return; e.preventDefault(); onDia(dias[j]); requestAnimationFrame(() => box.current?.querySelector<HTMLElement>('[data-active=true]')?.focus({ preventScroll: true })); };
  const cols = { gridTemplateColumns: `repeat(${dias.length}, minmax(var(--celda), 1fr))` };
  return <div ref={box} className="wt-fade -mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [@media(pointer:coarse)]:snap-x">
    <div className="w-max min-w-full px-0.5 [--celda:44px] md:[--celda:40px] lg:[--celda:36px]">
      <div aria-hidden className="grid gap-1 pb-1.5 max-md:gap-1.5" style={cols}>{dias.map(d => { const w = fechaDe(d).getDay(); return <span key={d} className={`text-center text-[11px] font-bold ${d === dia ? 'text-brand-700' : w === 0 ? 'text-ink-300' : 'text-ink-400'}`}>{DIA[w]}</span>; })}</div>
      <div ref={pill as React.RefObject<HTMLDivElement>} onKeyDown={tecla} role="group" aria-label="Días del mes" className="wt-week relative grid gap-1 max-md:gap-1.5" style={{ ...cols, ['--dx' as string]: `${dir * 40}px` }}>
        <span data-pill className={`pointer-events-none invisible absolute left-0 top-0 rounded-[11px] shadow-[0_10px_18px_-9px_rgba(13,91,131,.9)] ${AZUL}`} />
        {dias.map((d, i) => { const fd = fechaDe(d), w = fd.getDay(), on = d === dia, l = porDia.get(d) ?? [];
          return <button key={d} data-col data-active={on} tabIndex={on ? 0 : -1} aria-pressed={on} onClick={() => onDia(d)} style={{ ['--d' as string]: `${i * 8}ms` }}
            aria-label={`${diaNombre(d)}, ${cuantas(l.length)}`} title={`${diaLargo(d)}${d === hoy ? ' · hoy' : ''}\n${l.length ? ESTADOS.map(e => [e, l.filter(t => t.estado === e).length] as const).filter(x => x[1]).map(([e, n]) => `${n} ${n === 1 && e !== 'En curso' ? (e === 'Hecho' ? 'hecha' : 'pendiente') : EN_LISTA[e].toLowerCase()}`).join(' · ') : 'Sin tareas'}`}
            className={`relative aspect-square min-w-0 rounded-[11px] outline-none ring-inset transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-brand-400 [@media(pointer:coarse)]:snap-center ${on ? 'text-white' : `${w === 0 || w === 6 ? 'bg-ink-50' : 'bg-white'} ${w === 0 ? 'text-ink-400' : 'text-ink-800'} hover:bg-brand-50 ${d === hoy ? 'ring-2 ring-brand-400' : 'ring-1 ring-ink-200 hover:ring-brand-300'}`}`}>
            <span className={`absolute left-[14%] top-[13%] text-[17px] leading-none max-[1500px]:text-[15px] tabular-nums tracking-tight ${on || d === hoy ? 'font-bold' : 'font-normal'} ${d === hoy && !on ? 'text-brand-700' : ''}`}>{fd.getDate()}</span>
            {!cargando && l.length > 0 && <>
              <span className={`absolute bottom-[24%] right-[14%] text-[11px] font-extrabold leading-none max-[1500px]:text-[10px] tabular-nums ${on ? 'text-white/90' : 'text-brand-600'}`}>{l.length}</span>
              <span className="absolute inset-x-[14%] bottom-[11%] flex h-[4px] gap-px overflow-hidden rounded-full">{ESTADOS.map(e => { const n = l.filter(t => t.estado === e).length; return n ? <i key={e} style={{ flexGrow: n, background: EST[e].dot }} /> : null; })}</span>
            </>}
          </button>; })}
      </div>
    </div>
  </div>;
}

/** Sectores de Fábrica: ícono, nombre y cantidad del mes, separados por una línea fina. Si no entran, se desplazan de
 *  costado (bordes desvanecidos) y el elegido queda a la vista. */
function Sectores({ items, v, set }: { items: { id: string; label: string; icon: LucideIcon; n: number }[]; v: string; set: (v: string) => void }) {
  const ref = useSlidePill(`${v}|${items.length}`); const carril = useCarril<HTMLElement>(v);
  return <nav ref={carril} data-in aria-label="Sector de Fábrica" className={`wt-fade -mb-3 flex shrink-0 overflow-x-auto pb-4 pt-3 [scrollbar-width:none] [@media(max-height:800px)]:pb-3 [@media(max-height:800px)]:pt-2 [@media(pointer:coarse)]:snap-x ${GUTTER}`}>
    <div ref={ref as React.RefObject<HTMLDivElement>} className="relative mx-auto flex shrink-0 items-center rounded-full bg-white p-1 ring-1 ring-ink-200 shadow-[0_6px_18px_-12px_rgba(13,91,131,.5)]">
      <span data-pill className={`pointer-events-none invisible absolute left-0 top-0 rounded-full shadow-[0_8px_18px_-8px_rgba(13,91,131,.8)] ${AZUL}`} />
      {items.map((x, i) => { const on = v === x.id, I = x.icon; const linea = i > 0 && !on && items[i - 1].id !== v;
        return <button key={x.id} data-active={on} aria-pressed={on} onClick={() => set(x.id)} title={`${x.label}\n${cuantas(x.n)} en el mes`}
          className={`relative flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 text-[13px] font-bold transition-colors duration-200 max-sm:px-3.5 [@media(pointer:coarse)]:snap-center ${on ? 'text-white' : 'text-ink-600 hover:text-brand-700'}`}>
          <i aria-hidden className={`absolute left-0 top-1/2 h-5 w-px -translate-y-1/2 bg-ink-200 transition-opacity ${linea ? '' : 'opacity-0'}`} />
          <I size={16} strokeWidth={2.2} />{x.label}
          <span className={`grid h-[21px] min-w-[21px] place-items-center rounded-full px-1.5 text-[11px] font-extrabold tabular-nums ${on ? 'bg-white/25 text-white' : 'bg-ink-100 text-ink-500'}`}>{n0(x.n)}</span>
        </button>; })}
    </div>
  </nav>;
}

/** Estados con su cantidad. En celular ocupan todo el ancho (botones de 40 px); si no entran, se desplazan de costado. */
function EstadoChips({ v, n, set }: { v: FiltrosTareas['estado']; n: Record<'ALL' | EstadoTarea, number>; set: (v: FiltrosTareas['estado']) => void }) {
  const ref = useSlidePill(v); const carril = useCarril<HTMLDivElement>(v);
  return <div ref={carril} className="wt-fade min-w-0 overflow-x-auto rounded-xl [scrollbar-width:none] max-sm:basis-full">
    <div ref={ref as React.RefObject<HTMLDivElement>} role="group" aria-label="Estado" className="relative flex w-max min-w-full items-center gap-0.5 rounded-xl bg-ink-50 p-1 ring-1 ring-inset ring-ink-200">
      <span data-pill className={`pointer-events-none invisible absolute left-0 top-0 rounded-[9px] ${AZUL}`} />
      {(['ALL', ...ESTADOS] as const).map(e => { const on = v === e;
        return <button key={e} data-active={on} aria-pressed={on} onClick={() => set(on ? 'ALL' : e)} className={`relative flex h-8 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[9px] px-3 text-[12.5px] font-bold transition-colors duration-200 max-sm:h-10 max-sm:flex-1 max-sm:gap-1.5 max-sm:px-2.5 ${on ? 'text-white' : 'text-ink-600 hover:text-brand-700'}`}>
          {e !== 'ALL' && <i className={`h-2 w-2 shrink-0 rounded-full ${on ? 'ring-1 ring-white/70' : ''}`} style={{ background: EST[e].dot }} />}{e === 'ALL' ? 'Todas' : EN_LISTA[e]}
          <span className={`text-[12px] font-extrabold tabular-nums ${on ? 'text-white/85' : 'text-ink-400'}`}>{n0(n[e])}</span>
        </button>; })}
    </div>
  </div>;
}

/** Cuando cambia el orden (una tarea se terminó, se reabrió o se fue a otro día), cada tarjeta se desliza desde donde estaba.
 *  La recién terminada espera a que se estampe el sello y baja por encima de las demás. */
function useAcomodo(key: string, ids: string) {
  const ref = useRef<HTMLOListElement>(null); const antes = useRef<{ key: string; ids: string; m: Map<string, { x: number; y: number; hecha: boolean }> } | null>(null);
  useLayoutEffect(() => {
    const lis = Array.from(ref.current?.children ?? []) as HTMLElement[], a = antes.current; const m = new Map(lis.map(l => [l.dataset.id!, { x: l.offsetLeft, y: l.offsetTop, hecha: l.dataset.hecha === 'true' }]));
    antes.current = { key, ids, m }; if (!a || a.key !== key || a.ids === ids) return;
    const sella = lis.some(l => l.dataset.hecha === 'true' && a.m.get(l.dataset.id!)?.hecha === false);
    for (const l of lis) { const p = a.m.get(l.dataset.id!), n = m.get(l.dataset.id!)!; if (!p) continue;
      // al moverse en la página, el navegador repetiría la entrada de la tarjeta y el sello de las que ya estaban hechas
      l.style.animation = 'none'; if (p.hecha && n.hecha) l.querySelector<SVGElement>('.wt-sello')?.style.setProperty('animation', 'none');
      if (reduced() || (p.x === n.x && p.y === n.y)) continue; const cambio = p.hecha !== n.hecha;
      l.animate([{ translate: `${p.x - n.x}px ${p.y - n.y}px`, zIndex: cambio ? 2 : 1 }, { translate: '0 0', zIndex: cambio ? 2 : 1 }], { duration: cambio ? 700 : 560, delay: sella ? 420 : 0, easing: 'cubic-bezier(.3,.9,.25,1)', fill: 'backwards' }); }
  });
  return ref;
}

/** Sello de tarea hecha, minimalista (pedido del usuario, 24 dic 2026): como tinta sobre papel, dos aros finos y el check, sin texto. */
const Sello = () => <svg viewBox="0 0 64 64" role="img" aria-label="Hecha" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" className="wt-sello h-[60px] w-[60px] shrink-0 self-center text-emerald-600">
  <circle cx="32" cy="32" r="29" strokeWidth="3.2" /><circle cx="32" cy="32" r="23.5" strokeWidth="1.2" /><path d="M21.5 33 l7.5 7.5 l14.5 -16" strokeWidth="5" />
</svg>;

/** Una tarea en su tarjeta: número de orden, ícono del tipo, título, descripción, responsable y sector; las hechas llevan el
 *  sello verde. Sin botones (pedido del usuario, 24 dic 2026): se toca la tarjeta y adentro se cambia el estado o se edita. */
function Fila({ t, i, sector, ocupado, onAbrir, onEstado }: { t: Tarea; i: number; sector: boolean; ocupado: boolean; onAbrir: () => void; onEstado: (e: EstadoTarea, fecha?: string) => void }) {
  const E = EST[t.estado], Tipo = iconoTipo(t.titulo), hecha = t.estado === 'Hecho', curso = t.estado === 'En curso'; const resp = t.responsable?.trim() ?? ''; const SI = t.sector ? SECTOR_ICON[t.sector] : undefined;
  const b = 'pointer-events-auto grid h-9 w-9 max-sm:h-10 max-sm:w-10 place-items-center rounded-xl ring-1 transition duration-150 hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 active:scale-90 disabled:opacity-50', manana = diaSiguiente(t.fecha);
  return <li data-id={t.id} data-hecha={hecha} className="relative" style={{ ['--d' as string]: `${Math.min(i, 10) * 40}ms` }}>
    <button onClick={onAbrir} title={`${t.titulo}\n${hecha ? 'Tocá para verla o cambiarle el estado' : 'Tocá para verla o editarla'}`}
      className={`relative flex h-full w-full items-start gap-3.5 overflow-hidden rounded-2xl py-4 pl-5 pr-4 text-left max-sm:gap-3 max-sm:pl-4 max-sm:pr-3 ${hecha ? '' : 'max-sm:pb-[64px]'} outline-none ring-1 transition duration-200 hover:shadow-[0_16px_30px_-18px_rgba(13,59,85,.6)] focus-visible:ring-2 focus-visible:ring-brand-400 active:scale-[.99] ${curso ? 'bg-gradient-to-br from-blue-50 to-white ring-blue-200' : 'bg-white ring-ink-200 hover:ring-brand-300'}`}>
      <span className="absolute inset-y-3 left-0 w-1 rounded-r-full" style={{ background: E.dot }} />
      <span className={`relative grid h-12 w-12 shrink-0 place-items-center rounded-xl ${hecha ? 'bg-ink-100 text-ink-500' : 'bg-gradient-to-br from-[#1A86C8] to-brand-600 text-white shadow-[0_8px_18px_-8px_rgba(20,120,184,.8)]'}`}><Tipo size={21} strokeWidth={2} />
        <span aria-label={`Tarea ${i + 1}`} className="absolute -left-1.5 -top-1.5 grid h-[21px] min-w-[21px] place-items-center rounded-full bg-white px-1 text-[11px] font-extrabold tabular-nums text-brand-700 shadow-[0_2px_6px_rgba(13,59,85,.25)] ring-1 ring-ink-200">{i + 1}</span></span>
      <span className="flex min-w-0 flex-1 flex-col self-stretch">
        <span className="flex min-w-0 items-center gap-2">
          <span className={`truncate text-[14.5px] font-extrabold tracking-tight ${hecha ? 'text-ink-500' : 'text-ink-900'}`}>{t.titulo}</span>
          {!hecha && <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${E.chip}`}>{curso ? <i className="h-1.5 w-1.5 rounded-full bg-blue-500" /> : <E.icon size={11} strokeWidth={2.5} />}{t.estado}</span>}
          {t.hora && <span className="shrink-0 text-[11.5px] font-semibold tabular-nums text-ink-500">{t.hora}</span>}
        </span>
        <span className={`mt-1 line-clamp-2 min-h-[34px] whitespace-pre-line text-[12.5px] leading-snug ${t.descripcion ? (hecha ? 'text-ink-400' : 'text-ink-600') : 'text-ink-300'}`}>{t.descripcion ?? 'Sin descripción'}</span>
        <span className={`mt-auto flex min-w-0 items-center gap-1.5 pt-2.5 text-[12px] max-sm:flex-wrap max-sm:gap-y-1 ${hecha ? '' : 'pr-[126px] max-sm:pr-0'}`}>
          {resp ? <><span className={`grid h-[23px] w-[23px] shrink-0 place-items-center rounded-full text-[9.5px] font-extrabold ${colorDe(resp)}`}>{iniciales(resp)}</span><span className="truncate font-semibold text-ink-700">{resp}</span></>
            : <><span className="grid h-[23px] w-[23px] shrink-0 place-items-center rounded-full border border-dashed border-ink-300 text-ink-400"><User size={12} /></span><span className="truncate text-ink-400">Sin responsable</span></>}
          {sector && t.sector && <span className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-md bg-brand-50 px-1.5 py-0.5 text-[10.5px] font-bold text-brand-700">{SI && <SI size={12} strokeWidth={2.3} />}{t.sector}</span>}
        </span>
      </span>
      {hecha && <Sello />}
    </button>
    {!hecha && <div className="pointer-events-none absolute bottom-3 right-3.5 flex gap-1.5" role="group" aria-label={`Estado de ${t.titulo}`}>
      <button disabled={ocupado} aria-pressed={curso} onClick={() => onEstado(curso ? 'Pendiente' : 'En curso')} aria-label={curso ? 'Volver a pendiente' : 'Poner en curso'} title={curso ? 'Volver a pendiente\nPausa la tarea' : 'Poner en curso\nMarca que ya se está haciendo'}
        className={`${b} focus-visible:ring-blue-300 ${curso ? 'bg-blue-500 text-white ring-blue-500 hover:bg-blue-600' : 'bg-blue-50 text-blue-600 ring-blue-100 hover:bg-blue-100'}`}>{curso ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="translate-x-px" />}</button>
      <button disabled={ocupado} onClick={() => onEstado('Hecho')} aria-label="Marcar terminada" title={'Marcar terminada\nLe pone el sello y baja al final'} className={`${b} bg-emerald-50 text-emerald-600 ring-emerald-100 hover:bg-emerald-100 focus-visible:ring-emerald-300`}><Check size={18} strokeWidth={3} /></button>
      <button disabled={ocupado} onClick={() => onEstado('Pendiente', manana)} aria-label={`No terminada: pasar al ${diaNombre(manana)}`} title={`No terminada\nPasa al ${diaNombre(manana)}, pendiente`} className={`${b} bg-rose-50 text-rose-600 ring-rose-100 hover:bg-rose-100 focus-visible:ring-rose-300`}><X size={18} strokeWidth={3} /></button>
    </div>}
  </li>;
}
