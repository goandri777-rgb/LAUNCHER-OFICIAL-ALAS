import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import gsap from 'gsap';
import {
  DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor,
  closestCenter, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {
  ChevronLeft, ChevronRight, Plus, CalendarDays, Warehouse, X, ListTodo, Search,
  User, Users, ChevronDown, CalendarX2, LogOut, AlertTriangle, RefreshCw, Lock, CircleHelp, MousePointerClick, Map as MapIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useMediaQuery, TOUCH_QUERY } from '@/lib/useMediaQuery';
import { useSession } from '@/store/session';
import { SegStrip } from '@/components/SegStrip';
import { Popover } from '@/components/ui/Popover';
import { toast } from '@/components/ui/toast';
import { listTareas, misAlmacenes, changeEstadoTarea, updateTarea, deleteTarea, reorderTareas, subscribeTareas } from './calendarioApi';
import { TareaFormModal } from './TareaFormModal';
import { SlideSeg, type SlideItem } from './SlideSeg';
import { VistaTransicion } from './VistaTransicion';
import { VISTA_CALENDARIO } from '@/lib/vista';
import './calendario-movil.css';
import { TareaCardMobile } from './TareaCardMobile';
import { TareaRowDesktop } from './TareaRowDesktop';
import { TareaActionSheet } from './TareaActionSheet';
import { CalendarLoader } from './CalendarLoader';
import { estadoKey, DEPOSITOS, SECTORES_FABRICA, tieneSectores, type Tarea } from './types';
import { soloCalendario } from '@/lib/vista';
import {
  BAR, CHIP, DEP_CORTO, DEP_ICON, SECTOR_ICON, ESTADO_LABEL, DIAS, DIAS_CORTO, MESES, EST_ICON, EST_SOFT, EST_TEXT,
  diaRelativo, diaSiguiente, fmtDiaNombre, fmtDiaTitulo, isoOf, norm, reduceMotion, todayISO, type EstadoKey,
} from './estados';

const EST_FILTERS: { k: string; label: string }[] = [
  { k: 'all', label: 'Todas' },
  { k: 'pendiente', label: 'Pendientes' },
  { k: 'en_curso', label: 'En curso' },
  { k: 'hecho', label: 'Hechas' },
];
const EST_ACTIVE: Record<string, string> = {
  all: 'bg-gradient-to-br from-[#1478b8] to-brand text-white border-brand',
  pendiente: 'bg-amber-500 text-white border-amber-500',
  en_curso: 'bg-blue-600 text-white border-blue-600',
  hecho: 'bg-emerald-600 text-white border-emerald-600',
};

const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;
const DAY_PREFIX = 'day:';
const CHIP_PREFIX = 'chip:';
const MIN_LIST_LOADER_MS = 350;

/* Última lista vista de cada mes, para mostrarla al instante al volver a
   abrir el Calendario (sessionStorage: se borra al cerrar la pestaña). La
   consulta igual corre y actualiza por detrás, sin cartel de carga. */
const CACHE_PREFIX = 'alas.cal.tareas.v1:';
function leerCache(key: string): Tarea[] | null {
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + key);
    return raw ? (JSON.parse(raw) as Tarea[]) : null;
  } catch { return null; }
}
function guardarCache(key: string, rows: Tarea[]) {
  try { sessionStorage.setItem(CACHE_PREFIX + key, JSON.stringify(rows)); } catch { /* sin espacio: no pasa nada */ }
}
/** Mismo array para los días sin tareas: no rompe el memo de DayCell. */
const EMPTY_TAREAS: Tarea[] = [];

/** Sub-filtro de sectores dentro de Fábrica. "Sin sector" aparece solo si hay
 *  tareas viejas sin sector, para poder encontrarlas y asignarles uno. En el
 *  teléfono se desliza de costado, de borde a borde, con los extremos difuminados. */
function SectorFilter({ value, counts, onChange }: { value: string; counts: Record<string, number>; onChange: (v: string) => void }) {
  const items: SlideItem[] = [
    ...SECTORES_FABRICA.map((x) => ({ k: x, label: x, icon: SECTOR_ICON[x] ?? Warehouse, count: counts[x] ?? 0 })),
    ...((counts[''] ?? 0) > 0 ? [{ k: '', label: 'Sin sector', icon: CircleHelp, count: counts[''] ?? 0, tone: 'warn' as const }] : []),
  ];
  return (
    <nav className="sector-seg -mx-3 shrink-0 md:mx-0" aria-label="Sector de Fábrica">
      <SlideSeg
        items={items}
        value={value}
        onChange={onChange}
        ariaLabel="Sector de Fábrica"
        className="cal-fade-x px-3 py-1 md:flex md:justify-center md:px-1"
      />
    </nav>
  );
}

export function CalendarioView() {
  const { user, signOut } = useSession();
  const isTouch = useMediaQuery(TOUCH_QUERY);

  const [cursor, setCursor] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [deposito, setDeposito] = useState<string>(DEPOSITOS[0]);
  // Sub-filtro de Fábrica: siempre hay un sector elegido ('' = tareas sin sector).
  const [sector, setSector] = useState<string>(SECTORES_FABRICA[0]);
  const conSectores = tieneSectores(deposito);
  useEffect(() => { setSector(SECTORES_FABRICA[0]); }, [deposito]);
  // Almacenes que este usuario puede usar (Permisos del panel admin).
  const [almacenes, setAlmacenes] = useState<readonly string[]>(DEPOSITOS);
  useEffect(() => {
    let vivo = true;
    misAlmacenes().then((lista) => {
      if (!vivo) return;
      setAlmacenes(lista);
      setDeposito((actual) => (lista.includes(actual) ? actual : (lista[0] ?? actual)));
    });
    return () => { vivo = false; };
  }, []);
  const [tareas, setTareas] = useState<Tarea[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // false = no hay conexión con el servidor y se está mostrando data de mentira.
  const [live, setLive] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedDay, setSelectedDay] = useState<string | null>(() => todayISO());
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Tarea | null>(null);
  const [formFecha, setFormFecha] = useState(todayISO());
  const [menuTarea, setMenuTarea] = useState<Tarea | null>(null);
  const [fEstado, setFEstado] = useState('all');
  const [fResp, setFResp] = useState('');
  const [fSearch, setFSearch] = useState('');
  const [dragging, setDragging] = useState<Tarea | null>(null);
  // Tooltip del día (escritorio): resumen al pasar el mouse por una celda con tareas.
  const [tip, setTip] = useState<{ iso: string; rect: DOMRect } | null>(null);
  const [overDay, setOverDay] = useState<string | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const addBtnRef = useRef<HTMLButtonElement>(null);
  // Botón flotante del teléfono: chico mientras se baja por la lista.
  const [fabMini, setFabMini] = useState(false);
  useEffect(() => {
    const sc = rootRef.current?.closest('main');
    if (!sc) return;
    let last = sc.scrollTop;
    const onScroll = () => {
      const y = sc.scrollTop;
      if (y > last + 6 && y > 120) setFabMini(true);
      else if (y < last - 6 || y < 40) setFabMini(false);
      last = y;
    };
    sc.addEventListener('scroll', onScroll, { passive: true });
    return () => sc.removeEventListener('scroll', onScroll);
  }, []);
  // El botón "Nueva tarea" hace un pequeño pop al elegir otro día.
  const primerDia = useRef(true);
  useEffect(() => {
    if (primerDia.current) { primerDia.current = false; return; }
    if (!addBtnRef.current || reduceMotion()) return;
    gsap.fromTo(addBtnRef.current, { scale: 0.86 }, { scale: 1, duration: 0.5, ease: 'back.out(2.8)', clearProps: 'transform' });
  }, [selectedDay]);
  const gridRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  // FLIP: solo para los reacomodos que NO vienen del drag (dnd-kit ya anima ese).
  const flipFirst = useRef<Map<number, number>>(new Map());
  const flipPending = useRef(false);

  const cells = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1);
    const startOffset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate();
    const total = Math.ceil((startOffset + daysInMonth) / 7) * 7;
    const start = new Date(cursor.y, cursor.m, 1 - startOffset);
    return Array.from({ length: total }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  }, [cursor]);
  const weeks = cells.length / 7;
  const monthDays = useMemo(() => cells.filter((d) => d.getMonth() === cursor.m), [cells, cursor.m]);

  /* ── Carga: ahora con loading y error de verdad ─────────────────────────
     Antes el error se tragaba y la pantalla decía "Sin tareas": con mala señal
     en el depósito el operario podía volver a cargar algo que ya existía.
     Se traen los tres depósitos en una sola consulta porque el segmentado
     muestra el contador de cada uno; filtrar en el servidor obligaría a tres. */
  /* Solo se muestra «Cargando tareas» la primera vez que se ve un mes. Las
     recargas (cambios en vivo, después de guardar) y los meses ya vistos
     actualizan por detrás: la lista no parpadea. */
  const shownRange = useRef<string | null>(null);
  useEffect(() => {
    if (cells.length === 0) return;
    const from = isoOf(cells[0]!);
    const to = isoOf(cells[cells.length - 1]!);
    const rangeKey = `${from}_${to}`;
    let alive = true;
    let finishTimer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = performance.now();
    let quiet = shownRange.current === rangeKey;
    if (!quiet) {
      const cached = leerCache(rangeKey);
      if (cached) {
        setTareas(cached);
        setLoadError(null);
        setLoading(false);
        shownRange.current = rangeKey;
        quiet = true;
      } else {
        setLoading(true);
      }
    }
    listTareas(from, to)
      .then((res) => {
        if (!alive) return;
        // Con error y algo ya en pantalla, se deja lo que hay y se avisa.
        if (res.error && quiet) { toast('No se pudo actualizar la lista. Se muestra la última cargada.', 'err'); return; }
        setTareas(res.rows);
        setLoadError(res.error);
        setLive(res.live);
        if (!res.error) { shownRange.current = rangeKey; if (res.live) guardarCache(rangeKey, res.rows); }
      })
      .catch((e: Error) => {
        if (!alive) return;
        if (quiet) toast('No se pudo actualizar la lista. Se muestra la última cargada.', 'err');
        else setLoadError(e.message || 'No se pudieron cargar las tareas.');
      })
      .finally(() => {
        if (!alive || quiet) return;
        const remaining = Math.max(0, MIN_LIST_LOADER_MS - (performance.now() - startedAt));
        finishTimer = setTimeout(() => { if (alive) setLoading(false); }, remaining);
      });
    return () => { alive = false; clearTimeout(finishTimer); };
  }, [cells, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  /* ── En vivo: dos operarios en dos teléfonos ahora se ven ───────────────── */
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = subscribeTareas(() => {
      // Agrupa ráfagas (un reorder toca varias filas) en un solo refetch.
      clearTimeout(timer);
      timer = setTimeout(reload, 400);
    });
    return () => { clearTimeout(timer); stop(); };
  }, [reload]);

  useEffect(() => {
    const visibleMonth = `${cursor.y}-${String(cursor.m + 1).padStart(2, '0')}`;
    setSelectedDay((current) => current?.startsWith(visibleMonth) ? current : null);
    setFResp('');
  }, [cursor, deposito]);

  const almTareas = useMemo(() => tareas.filter((t) => t.deposito === deposito), [tareas, deposito]);
  const sectorCounts = useMemo(() => {
    const c: Record<string, number> = { all: almTareas.length, '': 0 };
    SECTORES_FABRICA.forEach((x) => { c[x] = 0; });
    almTareas.forEach((t) => {
      const k = t.sector && t.sector in c ? t.sector : '';
      c[k] = (c[k] ?? 0) + 1;
    });
    return c;
  }, [almTareas]);
  const depTareas = useMemo(() => {
    if (!conSectores || sector === 'all') return almTareas;
    if (sector === '') return almTareas.filter((t) => !t.sector || !(SECTORES_FABRICA as readonly string[]).includes(t.sector));
    return almTareas.filter((t) => t.sector === sector);
  }, [almTareas, conSectores, sector]);
  // Si ya no quedan tareas sin sector, el chip desaparece: volver al primer sector.
  useEffect(() => { if (sector === '' && (sectorCounts[''] ?? 0) === 0) setSector(SECTORES_FABRICA[0]); }, [sector, sectorCounts]);
  /** Lo que se muestra como "dónde": Fábrica · Metalúrgica, o el almacén solo. */
  const lugar = conSectores && sector !== 'all' ? `${DEP_CORTO[deposito] ?? deposito} · ${sector || 'Sin sector'}` : deposito;
  const depCounts = useMemo(() => {
    const c: Record<string, number> = {};
    almacenes.forEach((d) => { c[d] = 0; });
    tareas.forEach((t) => { const d = t.deposito; if (d && d in c) c[d] = (c[d] ?? 0) + 1; });
    return c;
  }, [tareas, almacenes]);

  const byDate = useMemo(() => {
    const m = new Map<string, Tarea[]>();
    depTareas.forEach((t) => { const a = m.get(t.fecha) ?? []; a.push(t); m.set(t.fecha, a); });
    return m;
  }, [depTareas]);

  const resps = useMemo(() => {
    const s = new Set<string>();
    depTareas.forEach((t) => { if (t.responsable) s.add(t.responsable); });
    return Array.from(s).sort();
  }, [depTareas]);

  const statusCounts = useMemo(() => {
    const rows = selectedDay ? depTareas.filter((t) => t.fecha === selectedDay) : depTareas;
    const counts: Record<string, number> = { all: rows.length, pendiente: 0, en_curso: 0, hecho: 0 };
    rows.forEach((t) => { const key = estadoKey(t.estado); counts[key] = (counts[key] ?? 0) + 1; });
    return counts;
  }, [depTareas, selectedDay]);
  /** Avance (0–100) y alcance de lo que se ve, para la cabecera del teléfono. */
  const avance = statusCounts.all ? Math.round(((statusCounts.hecho ?? 0) / statusCounts.all) * 100) : 0;
  const alcance = selectedDay
    ? (diaRelativo(selectedDay) ?? fmtDiaTitulo(selectedDay))
    : `Todo ${MESES[cursor.m] ?? ''}`;

  const tISO = todayISO();

  /** Orden canónico: fecha primero, después el orden manual DENTRO del día. */
  const sortTareas = useCallback((rows: Tarea[]) => [...rows].sort((a, b) => {
    if (a.fecha !== b.fecha) return a.fecha.localeCompare(b.fecha);
    const oa = a.orden ?? 1e9, ob = b.orden ?? 1e9;
    if (oa !== ob) return oa - ob;
    return a.id - b.id;
  }), []);

  const listTasks = useMemo(() => {
    let rows = selectedDay ? depTareas.filter((t) => t.fecha === selectedDay) : depTareas;
    if (fEstado !== 'all') rows = rows.filter((t) => estadoKey(t.estado) === fEstado);
    if (fResp) rows = rows.filter((t) => (t.responsable ?? '') === fResp);
    const term = norm(fSearch).trim();
    if (term) rows = rows.filter((t) => norm(t.titulo).includes(term) || norm(t.responsable).includes(term) || norm(t.descripcion).includes(term));
    return sortTareas(rows);
  }, [depTareas, selectedDay, fEstado, fResp, fSearch, sortTareas]);

  const filtersActive = fEstado !== 'all' || !!fResp || fSearch.trim() !== '';
  /* Con filtros activos hay tareas ocultas: renumerar sobre la lista visible
     escribiría `orden` pisando las que no se ven. Mejor bloquearlo y decirlo. */
  const reorderEnabled = !filtersActive;

  /* Qué apartado se está mirando, en orden de importancia. Cuando cambia, la
     lista sale hacia un lado y la nueva entra del otro (adelante = derecha).
     La búsqueda no cuenta: animar en cada letra que se escribe molesta. */
  const partesVista = [
    (DEPOSITOS as readonly string[]).indexOf(deposito),
    tieneSectores(deposito) ? (sector === '' ? SECTORES_FABRICA.length : (SECTORES_FABRICA as readonly string[]).indexOf(sector)) : null,
    cursor.y * 12 + cursor.m,
    selectedDay,
    EST_FILTERS.findIndex((f) => f.k === fEstado),
    fResp || null,
  ];

  const clearFilters = () => { setFEstado('all'); setFResp(''); setFSearch(''); };

  /* ── Animaciones de entrada ─────────────────────────────────────────────── */
  useEffect(() => {
    if (!rootRef.current || reduceMotion()) return;
    const ctx = gsap.context(() => {
      gsap.from('.dep-seg', { opacity: 0, y: -8, duration: 0.45, ease: 'back.out(1.6)', clearProps: 'all' });
    }, rootRef.current);
    return () => ctx.revert();
  }, []);

  useEffect(() => {
    if (!gridRef.current || reduceMotion()) return;
    const ctx = gsap.context(() => {
      // transition:'none' mientras dura: el transition-all de la celda re-interpolaba cada cuadro de GSAP.
      gsap.from('.cal-cell', { opacity: 0, scale: 0.94, y: 6, transition: 'none', duration: 0.34, stagger: 0.004, ease: 'power2.out', clearProps: 'all' });
    }, gridRef.current);
    return () => ctx.revert();
  }, [cells, deposito]);

  /* El riel arrancaba siempre en el día 1: el 23 del mes el operario abría la
     app y veía los días 1 al 7. Ahora se centra en el día activo. */
  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const target = rail.querySelector<HTMLElement>(`[data-iso="${selectedDay ?? tISO}"]`);
    if (!target) return;
    rail.scrollTo({
      left: target.offsetLeft - rail.clientWidth / 2 + target.clientWidth / 2,
      behavior: reduceMotion() ? 'auto' : 'smooth',
    });
  }, [cursor, selectedDay, tISO, loading]);

  const flipCapture = () => {
    const m = new Map<number, number>();
    listRef.current?.querySelectorAll<HTMLElement>('[data-rowid]').forEach((el) => {
      m.set(Number(el.getAttribute('data-rowid')), el.getBoundingClientRect().top);
    });
    flipFirst.current = m; flipPending.current = true;
  };

  useLayoutEffect(() => {
    if (!flipPending.current) return;
    flipPending.current = false;
    if (reduceMotion()) { flipFirst.current = new Map(); return; }
    const first = flipFirst.current;
    listRef.current?.querySelectorAll<HTMLElement>('[data-rowid]').forEach((el) => {
      const prev = first.get(Number(el.getAttribute('data-rowid')));
      if (prev == null) return;
      const delta = prev - el.getBoundingClientRect().top;
      if (Math.abs(delta) > 1) gsap.fromTo(el, { y: delta }, { y: 0, duration: 0.5, ease: 'power3.out' });
    });
    flipFirst.current = new Map();
  }, [listTasks]);

  /* ── Acciones ───────────────────────────────────────────────────────────── */
  const goMonth = (delta: number) => setCursor((c) => { const d = new Date(c.y, c.m + delta, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const goToday = () => { const d = new Date(); setCursor({ y: d.getFullYear(), m: d.getMonth() }); setSelectedDay(todayISO()); };
  // useCallback: estables para no re-renderizar las 42 celdas.
  const openEdit = useCallback((t: Tarea) => { setEditing(t); setFormOpen(true); }, []);
  /** Desde el panel: la tarea nueva arranca en el día elegido (o hoy, viendo el mes). */
  const openNewEn = useCallback((fecha: string) => { setEditing(null); setFormFecha(fecha); setFormOpen(true); }, []);
  const toggleDay = useCallback((iso: string) => setSelectedDay((cur) => (cur === iso ? null : iso)), []);

  /** Cambio de estado optimista — y si falla, ahora se avisa. */
  const setEstado = useCallback(async (t: Tarea, next: EstadoKey) => {
    const label = ESTADO_LABEL[next];
    if (label === t.estado) return;
    setTareas((prev) => prev.map((x) => (x.id === t.id ? { ...x, estado: label } : x)));
    try {
      await changeEstadoTarea(t.id, label);
    } catch (e) {
      toast((e as Error).message || 'No se pudo cambiar el estado.', 'err');
      reload();
    }
  }, [reload]);

  const moveTarea = useCallback(async (id: number, fecha: string) => {
    const cur = tareas.find((x) => x.id === id);
    if (!cur || cur.fecha === fecha) return;
    flipCapture();
    setTareas((prev) => prev.map((x) => (x.id === id ? { ...x, fecha, orden: null } : x)));
    if (!reduceMotion()) requestAnimationFrame(() => {
      const el = gridRef.current?.querySelector(`[data-iso="${fecha}"]`) ?? railRef.current?.querySelector(`[data-iso="${fecha}"]`);
      if (el) gsap.fromTo(el, { scale: 0.9 }, { scale: 1, duration: 0.4, ease: 'back.out(2.2)' });
    });
    try {
      await updateTarea(id, { fecha, orden: null });
      toast('Tarea reprogramada.', 'ok');
    } catch (e) {
      toast((e as Error).message || 'No se pudo reprogramar.', 'err');
      reload();
    }
  }, [tareas, reload]);

  /** ✓ Terminado: la marca hecha; si ya estaba hecha, vuelve a pendiente. */
  const terminada = useCallback((t: Tarea) => {
    void setEstado(t, estadoKey(t.estado) === 'hecho' ? 'pendiente' : 'hecho');
  }, [setEstado]);

  /** ▶ En curso: la marca en curso; si ya lo estaba, vuelve a pendiente. */
  const enCurso = useCallback((t: Tarea) => {
    void setEstado(t, estadoKey(t.estado) === 'en_curso' ? 'pendiente' : 'en_curso');
  }, [setEstado]);

  /** ✗ No terminado: queda pendiente y pasa al día siguiente. */
  const noTerminada = useCallback(async (t: Tarea) => {
    const fecha = diaSiguiente(t.fecha);
    const estado = ESTADO_LABEL.pendiente;
    flipCapture();
    setTareas((prev) => prev.map((x) => (x.id === t.id ? { ...x, fecha, estado, orden: null } : x)));
    if (!reduceMotion()) requestAnimationFrame(() => {
      const el = gridRef.current?.querySelector(`[data-iso="${fecha}"]`) ?? railRef.current?.querySelector(`[data-iso="${fecha}"]`);
      if (el) gsap.fromTo(el, { scale: 0.9 }, { scale: 1, duration: 0.4, ease: 'back.out(2.2)' });
    });
    try {
      await updateTarea(t.id, { fecha, estado, orden: null });
      toast(`No terminada: pasó al ${fmtDiaNombre(fecha)}.`, 'info');
    } catch (e) {
      toast((e as Error).message || 'No se pudo pasar la tarea al día siguiente.', 'err');
      reload();
    }
  }, [reload]);

  const removeTarea = useCallback(async (t: Tarea) => {
    setTareas((prev) => prev.filter((x) => x.id !== t.id));
    try {
      await deleteTarea(t.id);
      toast('Tarea eliminada.', 'ok');
    } catch (e) {
      toast((e as Error).message || 'No se pudo eliminar.', 'err');
      reload();
    }
  }, [reload]);

  /**
   * Reordenar. El `orden` es relativo a (depósito, fecha) — antes se escribía
   * 0..n sobre la lista visible, así que reordenar el día 5 desordenaba el mes
   * entero. Si la tarea cae en un grupo de otra fecha, además se reprograma.
   */
  const applySort = useCallback(async (activeId: number, overId: number) => {
    const from = listTasks.findIndex((t) => t.id === activeId);
    const to = listTasks.findIndex((t) => t.id === overId);
    if (from < 0 || to < 0 || from === to) return;

    const moved = listTasks[from]!;
    const next = arrayMove(listTasks, from, to);
    // La tarea adopta la fecha del grupo donde quedó (vecino de arriba, o el de
    // abajo si quedó primera). Así arrastrar entre días también reprograma.
    const neighbour = next[to - 1] ?? next[to + 1];
    const newFecha = neighbour && neighbour.id !== activeId ? neighbour.fecha : moved.fecha;
    const rebased = next.map((t) => (t.id === activeId ? { ...t, fecha: newFecha } : t));

    // Renumerar 0..n dentro de cada fecha del depósito actual.
    const counters = new Map<string, number>();
    const ordenById = new Map<number, number>();
    for (const t of rebased) {
      const n = counters.get(t.fecha) ?? 0;
      ordenById.set(t.id, n);
      counters.set(t.fecha, n + 1);
    }

    const changed = rebased
      .filter((t) => t.orden !== ordenById.get(t.id) || t.id === activeId)
      .map((t) => ({ id: t.id, orden: ordenById.get(t.id)! }));

    setTareas((prev) => prev.map((t) => {
      if (!ordenById.has(t.id)) return t;
      return { ...t, orden: ordenById.get(t.id)!, fecha: t.id === activeId ? newFecha : t.fecha };
    }));

    try {
      if (newFecha !== moved.fecha) await updateTarea(activeId, { fecha: newFecha });
      await reorderTareas(changed);
    } catch (e) {
      toast((e as Error).message || 'No se pudo guardar el orden.', 'err');
      reload();
    }
  }, [listTasks, reload]);

  /* ── dnd-kit ────────────────────────────────────────────────────────────── */
  const sensors = useSensors(
    // El arrastre siempre arranca desde el asa (⠿), nunca desde el cuerpo de la
    // tarjeta: así el scroll de la lista y el swipe horizontal quedan libres.
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 12 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragStart(e: DragStartEvent) {
    const raw = String(e.active.id);
    const id = Number(raw.startsWith(CHIP_PREFIX) ? raw.slice(CHIP_PREFIX.length) : raw);
    setDragging(tareas.find((t) => t.id === id) ?? null);
    setTip(null);
  }

  function onDragEnd(e: DragEndEvent) {
    setDragging(null);
    setOverDay(null);
    const { active, over } = e;
    if (!over) return;

    const rawActive = String(active.id);
    const activeId = Number(rawActive.startsWith(CHIP_PREFIX) ? rawActive.slice(CHIP_PREFIX.length) : rawActive);
    const rawOver = String(over.id);

    if (rawOver.startsWith(DAY_PREFIX)) { void moveTarea(activeId, rawOver.slice(DAY_PREFIX.length)); return; }
    if (rawActive.startsWith(CHIP_PREFIX)) return; // chip solo se suelta en un día
    void applySort(activeId, Number(rawOver));
  }

  const sortableIds = useMemo(() => listTasks.map((t) => t.id), [listTasks]);
  const listEmpty = !loading && !loadError && listTasks.length === 0;

  return (
    <div ref={rootRef} className="flex min-h-full flex-col gap-3 bg-gradient-to-b from-brand-soft/25 to-transparent p-3 md:h-full md:p-5">
      {/* ── Cabecera ─────────────────────────────────────────────────────────
          En móvil el AppShell oculta el Topbar y el sidebar, así que esta era
          la única pantalla de la app sin título, sin usuario y sin salir. */}
      {/* Cabecera del teléfono, de borde a borde: título, sesión, avance del
          día y los almacenes en un segmentado sobre el azul (antes eran dos tarjetas). */}
      <header className="relative -mx-3 -mt-3 overflow-hidden rounded-b-[28px] bg-gradient-to-br from-[#1478b8] via-brand to-brand-dark px-4 pb-4 pt-4 text-white shadow-[0_14px_34px_rgba(8,72,106,0.28)] md:hidden">
        <span className="pointer-events-none absolute -right-8 -top-12 h-36 w-36 rounded-full bg-white/10" />
        <span className="pointer-events-none absolute -bottom-16 left-10 h-32 w-32 rounded-full bg-sky-300/10" />
        <div className="relative flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/20">
            <CalendarDays className="h-5 w-5" strokeWidth={2.3} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/65">Organizá tu jornada</p>
            <h1 className="truncate text-lg font-extrabold leading-tight">Calendario de tareas</h1>
          </div>
          <UserMenu nombre={user.nombre} onSignOut={signOut} />
        </div>

        {/* Avance de lo que se está viendo (el día elegido o el mes). */}
        <div className="relative mt-3.5">
          <div className="flex items-baseline justify-between gap-2 text-xs font-semibold">
            <span className="truncate text-white/85">{alcance} · {conSectores ? (sector || 'Sin sector') : (DEP_CORTO[deposito] ?? deposito)}</span>
            <span className="shrink-0 font-extrabold tabular-nums">
              {loading ? '…' : statusCounts.all === 0 ? 'Sin tareas' : `${statusCounts.hecho ?? 0} de ${statusCounts.all} hechas`}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/20">
            <div className="cal-progress-fill h-full rounded-full bg-gradient-to-r from-sky-300 to-emerald-300" style={{ width: `${avance}%` }} />
          </div>
        </div>

        {almacenes.length > 1 && (
          <SlideSeg
            variant="glass"
            equal
            stacked
            className="relative mt-3.5"
            ariaLabel="Elegir almacén"
            items={almacenes.map((d) => ({ k: d, label: DEP_CORTO[d] ?? d, icon: DEP_ICON[d] ?? Warehouse, count: depCounts[d] ?? 0 }))}
            value={deposito}
            onChange={setDeposito}
          />
        )}
      </header>

      {/* Cabecera completa de escritorio. */}
      <div className="hidden shrink-0 items-center gap-4 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <div className="flex min-w-0 items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#1478b8] to-brand text-white shadow-[0_6px_16px_rgba(20,120,184,0.35)]">
          <CalendarDays className="h-5 w-5" strokeWidth={2.2} />
        </span>
        <div className="min-w-0 flex-1 md:flex-none">
          <h1 className="truncate text-base font-extrabold leading-tight text-ink md:text-xl">Calendario de tareas</h1>
          <p className="truncate text-2xs font-semibold text-ink-3">
            {loading ? 'Cargando…' : `${listTasks.length} tarea${listTasks.length === 1 ? '' : 's'} · ${lugar}`}
          </p>
        </div>

        </div>

        {/* Segmentado de depósitos: centrado respecto de la página, no del espacio libre */}
        {/* El ancho va en un contenedor interno: la animación de entrada limpia los estilos de .dep-seg. */}
        <div className="dep-seg hidden min-w-0 justify-center md:flex">
          <div style={{ width: `min(${almacenes.length * 210}px, 48vw)` }}>
          <SegStrip
            equal
            className="w-full"
            items={almacenes.map((d) => ({ value: d, label: d, icon: DEP_ICON[d] ?? Warehouse, count: depCounts[d] ?? 0 }))}
            value={deposito}
            onChange={setDeposito}
          />
          </div>
        </div>
        {/* "Ver mapa" (24 dic 2026): en la PC el Calendario de tareas abre en el mapa 3D (Waretrack);
            desde el mes completo se vuelve con este botón, en la misma pestaña del launcher. */}
        {VISTA_CALENDARIO && !isTouch && window.Alas?.canOpenView?.()
          ? <button type="button" onClick={() => window.Alas?.openView?.('mapa')} title="Ver mapa: los almacenes en 3D con sus tareas y su stock"
              className="inline-flex h-10 items-center gap-2 justify-self-end rounded-xl bg-white px-4 text-sm font-bold text-brand ring-1 ring-border shadow-[0_6px_16px_rgba(20,120,184,0.12)] transition hover:ring-brand/40 active:scale-[0.97]">
              <MapIcon className="h-4 w-4" strokeWidth={2.3} />Ver mapa
            </button>
          : <div aria-hidden />}
      </div>


      {conSectores && (
        <SectorFilter value={sector} counts={sectorCounts} onChange={setSector} />
      )}

      {/* Sin esto, faltar una env var se veía igual que funcionar bien: la app
          mostraba 5 tareas inventadas y "Tarea creada" al guardar, pero nada
          se persistía. Un operario podía cargar toda su jornada al vacío. */}
      {!live && !loading && (
        <div role="alert" className="flex shrink-0 items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" strokeWidth={2.2} />
          <div className="min-w-0 text-amber-900">
            <p className="text-sm font-extrabold">No hay conexión con la base</p>
            <p className="mt-0.5 text-xs font-semibold leading-snug">
              Estas tareas son de ejemplo y <strong>lo que cargues no se va a guardar</strong>.
              No cargues nada y avisá al administrador.
            </p>
            {/* El detalle técnico solo en desarrollo: al operario no le dice nada. */}
            {import.meta.env.DEV && (
              <p className="mt-1.5 font-mono text-[10px] leading-snug text-amber-700">
                No cargó alas-client.js (window.Alas)
              </p>
            )}
          </div>
        </div>
      )}

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => { setDragging(null); setOverDay(null); }}
        onDragOver={(e) => {
          const id = String(e.over?.id ?? '');
          setOverDay(id.startsWith(DAY_PREFIX) ? id.slice(DAY_PREFIX.length) : null);
        }}
      >
        <div className="flex flex-col gap-3 md:min-h-0 md:flex-1 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:gap-4">
          {/* ── Calendario mensual (escritorio) ── */}
          <div className="cal-panel card hidden min-h-0 flex-col overflow-hidden p-0 ring-1 ring-brand/10 lg:flex">
            <div className="flex shrink-0 items-center gap-2 bg-gradient-to-r from-[#1478b8] to-brand px-4 py-3 text-white shadow-[0_2px_10px_rgba(20,120,184,0.25)]">
              <button className="grid h-9 w-9 place-items-center rounded-lg bg-white/15 p-0 text-white transition-colors hover:bg-white/25" onClick={() => goMonth(-1)} aria-label="Mes anterior"><ChevronLeft className="h-4 w-4" /></button>
              <button className="grid h-9 w-9 place-items-center rounded-lg bg-white/15 p-0 text-white transition-colors hover:bg-white/25" onClick={() => goMonth(1)} aria-label="Mes siguiente"><ChevronRight className="h-4 w-4" /></button>
              <h2 className="ml-1 text-lg font-extrabold capitalize text-white">{MESES[cursor.m]} <span className="text-white/75">{cursor.y}</span></h2>
              <button className="ml-auto h-9 rounded-lg bg-white/15 px-3.5 font-bold text-white transition-colors hover:bg-white/25" onClick={goToday}>Hoy</button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col p-3">
              <div className="mb-1.5 grid shrink-0 grid-cols-7 gap-1.5 rounded-lg bg-brand-soft/40 py-1.5">
                {DIAS.map((d) => <div key={d} className="text-center text-2xs font-bold uppercase tracking-wide text-brand/70">{d}</div>)}
              </div>
              <div ref={gridRef} className="grid min-h-0 flex-1 grid-cols-7 gap-1.5" style={{ gridTemplateRows: `repeat(${weeks}, minmax(0, 1fr))` }}>
                {cells.map((d) => {
                  const iso = isoOf(d);
                  return (
                    <DayCell
                      key={iso}
                      iso={iso}
                      day={d.getDate()}
                      inMonth={d.getMonth() === cursor.m}
                      isToday={iso === tISO}
                      isSelected={iso === selectedDay}
                      isOver={overDay === iso}
                      weekend={isWeekend(d)}
                      tasks={byDate.get(iso) ?? EMPTY_TAREAS}
                      dragging={!!dragging}
                      onToggle={toggleDay}
                      onHover={setTip}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {/* ── Riel de días (móvil / tablet): fijo arriba al hacer scroll. En el
              teléfono va de borde a borde; cada día muestra puntos de color con
              los estados de sus tareas. ── */}
          <div className="cal-panel sticky top-0 z-30 -mx-3 flex shrink-0 flex-col gap-2 border-b border-brand/10 bg-white/90 px-3 pb-2.5 pt-2.5 shadow-[0_14px_26px_-18px_rgba(15,36,64,0.45)] backdrop-blur-xl md:mx-0 md:rounded-2xl md:border md:p-3 lg:hidden">
            <div className="flex items-center gap-2">
              <h2 className="min-w-0 flex-1 truncate text-[17px] font-extrabold capitalize text-ink">{MESES[cursor.m]} <span className="text-brand">{cursor.y}</span></h2>
              <button
                type="button"
                onClick={goToday}
                className={cn('h-9 shrink-0 rounded-full px-3.5 text-xs font-extrabold transition-colors', selectedDay === tISO ? 'bg-surface-3 text-ink-3' : 'bg-brand-soft text-brand active:bg-brand-soft/70')}
              >
                Hoy
              </button>
              <button type="button" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border bg-surface text-ink-2 active:bg-surface-3" onClick={() => goMonth(-1)} aria-label="Mes anterior"><ChevronLeft className="h-[18px] w-[18px]" /></button>
              <button type="button" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border bg-surface text-ink-2 active:bg-surface-3" onClick={() => goMonth(1)} aria-label="Mes siguiente"><ChevronRight className="h-[18px] w-[18px]" /></button>
            </div>
            <div ref={railRef} className="cal-fade-x -mx-3 flex snap-x gap-1.5 overflow-x-auto px-3 pb-1 no-scrollbar md:mx-0 md:px-0">
              {monthDays.map((d) => {
                const iso = isoOf(d);
                const delDia = byDate.get(iso) ?? EMPTY_TAREAS;
                return (
                  <DayPill
                    key={iso}
                    iso={iso}
                    day={d.getDate()}
                    weekday={DIAS_CORTO[(d.getDay() + 6) % 7] ?? ''}
                    count={delDia.length}
                    estados={estadosDe(delDia)}
                    isToday={iso === tISO}
                    isSelected={iso === selectedDay}
                    isOver={overDay === iso}
                    dragging={!!dragging}
                    onToggle={toggleDay}
                  />
                );
              })}
            </div>
          </div>

          {/* ── Lista de tareas ── */}
          <div className="cal-panel cal-task-panel card flex flex-col overflow-hidden ring-1 ring-brand/10 md:min-h-0 md:flex-1">
            {/* En móvil esta cabecera repetía mes, cantidad y depósito que ya
                aparecen arriba. Se conserva completa donde sí aporta: escritorio. */}
            <div className="hidden shrink-0 items-center justify-between gap-2 bg-gradient-to-r from-[#1478b8] to-brand px-4 py-3 text-white shadow-[0_2px_10px_rgba(20,120,184,0.25)] md:flex">
              <div className="flex min-w-0 items-center gap-2">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/20 text-white"><ListTodo className="h-4 w-4" /></span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-extrabold text-white">
                    {selectedDay ? <span>{fmtDiaTitulo(selectedDay)}</span> : `Tareas de ${MESES[cursor.m]}`}
                  </div>
                  <div className="truncate text-2xs font-semibold text-white/70">{listTasks.length} tarea{listTasks.length === 1 ? '' : 's'} · {lugar}</div>
                </div>
                <button
                  ref={addBtnRef}
                  type="button"
                  onClick={() => openNewEn(selectedDay ?? tISO)}
                  aria-label={selectedDay ? `Nueva tarea para el ${fmtDiaTitulo(selectedDay)}` : 'Nueva tarea para hoy'}
                  className="noche-blanco group relative ml-2 inline-flex h-10 shrink-0 items-center gap-2 overflow-hidden rounded-full bg-white pl-1.5 pr-4 text-xs font-extrabold text-brand shadow-[0_6px_16px_rgba(4,21,38,0.28)] transition-[transform,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(4,21,38,0.38)] active:scale-95"
                >
                  {/* Destello que cruza el botón al pasar el mouse. */}
                  <span aria-hidden className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-sky-200/80 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-[460%]" />
                  <span className="relative grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-[#1478b8] to-brand text-white shadow-sm transition-transform duration-500 [transition-timing-function:cubic-bezier(0.34,1.56,0.64,1)] group-hover:rotate-90 group-hover:scale-110">
                    <Plus className="h-4 w-4" strokeWidth={2.8} />
                  </span>
                  <span className="relative whitespace-nowrap">Nueva tarea</span>
                </button>
              </div>
              {selectedDay && (
                <button onClick={() => setSelectedDay(null)} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-white/20 px-3 text-2xs font-bold text-white transition-colors hover:bg-white/30">
                  <X className="h-4 w-4" /> Ver mes
                </button>
              )}
            </div>

            {/* Teléfono: resumen del día con anillo de avance. */}
            <div className="flex items-center gap-3 border-b border-border px-3.5 py-3 md:hidden">
              <DayRing hechas={statusCounts.hecho ?? 0} total={statusCounts.all ?? 0} />
              <div className="min-w-0 flex-1">
                {selectedDay && diaRelativo(selectedDay) && (
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-brand">{diaRelativo(selectedDay)}</p>
                )}
                <p key={selectedDay ?? 'mes'} className="cal-fade-up truncate text-[15px] font-extrabold leading-tight text-ink">
                  {selectedDay ? fmtDiaTitulo(selectedDay) : <span className="capitalize">Todo {MESES[cursor.m]}</span>}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-ink-3">
                  {listTasks.length} tarea{listTasks.length === 1 ? '' : 's'}
                  {(statusCounts.pendiente ?? 0) > 0 && <> · <span className="text-amber-700">{statusCounts.pendiente} pendiente{statusCounts.pendiente === 1 ? '' : 's'}</span></>}
                </p>
              </div>
              {selectedDay ? (
                <button type="button" onClick={() => setSelectedDay(null)} className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-surface-2 px-3 text-[11px] font-bold text-ink-2 active:bg-surface-3">
                  <CalendarDays className="h-3.5 w-3.5" /> Ver mes
                </button>
              ) : (
                <button type="button" onClick={goToday} className="inline-flex h-9 shrink-0 items-center rounded-full bg-brand-soft px-3 text-[11px] font-bold text-brand active:bg-brand-soft/70">
                  Ver hoy
                </button>
              )}
            </div>

            {/* Filtros: en móvil el buscador ocupa su fila y los chips se
                deslizan; todo a 44px de alto. */}
            <div className="shrink-0 border-b border-border bg-surface-2/40 px-3 py-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
                <input
                  value={fSearch}
                  onChange={(e) => setFSearch(e.target.value)}
                  type="search"
                  enterKeyHint="search"
                  placeholder="Buscar tarea o responsable…"
                  aria-label="Buscar tarea o responsable"
                  className="input h-11 w-full pl-9"
                />
              </div>
              <div className="-mx-1 mt-2 flex items-center gap-2 overflow-x-auto px-1 pb-0.5 no-scrollbar">
                {EST_FILTERS.map((f) => (
                  <button
                    key={f.k}
                    onClick={() => setFEstado(f.k)}
                    aria-pressed={fEstado === f.k}
                    className={cn(
                      'inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-colors active:scale-[0.97]',
                      fEstado === f.k ? EST_ACTIVE[f.k] : 'border-border bg-surface text-ink-2',
                    )}
                  >
                    {f.label}
                    <span className={cn(
                      'grid h-5 min-w-[20px] place-items-center rounded-full px-1 text-[10px] font-extrabold tabular-nums',
                      fEstado === f.k ? 'bg-white/20 text-white' : 'bg-surface-3 text-ink-3',
                    )}>
                      {statusCounts[f.k] ?? 0}
                    </span>
                  </button>
                ))}
                {resps.length > 0 && <RespFilter value={fResp} options={resps} onChange={setFResp} />}
                {filtersActive && (
                  <button onClick={clearFilters} className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-border bg-surface-3 px-3.5 text-xs font-bold text-ink-2">
                    <X className="h-4 w-4" /> Limpiar
                  </button>
                )}
              </div>
              {filtersActive && (
                <p className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-ink-3">
                  <Lock className="h-3 w-3 shrink-0" /> Con filtros activos no se puede reordenar.
                </p>
              )}
            </div>

            <div ref={listRef} className="p-2.5 pb-24 md:min-h-0 md:flex-1 md:overflow-y-auto md:pb-2.5">
              <VistaTransicion partes={partesVista}>
              {loading ? (
                <CalendarLoader />
              ) : loadError ? (
                <LoadError message={loadError} onRetry={reload} />
              ) : listEmpty ? (
                <EmptyList
                  filtered={filtersActive}
                  scope={selectedDay ? 'este día' : 'este mes'}
                  deposito={lugar}
                  onClear={clearFilters}
                  onNew={() => openNewEn(selectedDay ?? tISO)}
                />
              ) : (
                <SortableContext items={sortableIds} strategy={verticalListSortingStrategy}>
                  {isTouch ? (
                    <ul className="space-y-2.5">
                      {listTasks.map((t, i) => (
                        <TareaCardMobile
                          key={t.id}
                          tarea={t}
                          index={i}
                          showDate={!selectedDay}
                          reorderable={reorderEnabled}
                          onOpen={openEdit}
                          onEstado={setEstado}
                          onMenu={setMenuTarea}
                          onTerminada={terminada}
                          onNoTerminada={noTerminada}
                          onEnCurso={enCurso}
                        />
                      ))}
                    </ul>
                  ) : (
                    <div className="space-y-2.5">
                      {listTasks.map((t, i) => (
                        <div key={t.id} data-rowid={t.id}>
                          <TareaRowDesktop
                            tarea={t}
                            index={i}
                            showDate={!selectedDay}
                            reorderable={reorderEnabled}
                            onOpen={openEdit}
                            onTerminada={terminada}
                            onNoTerminada={noTerminada}
                            onEnCurso={enCurso}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </SortableContext>
              )}
              </VistaTransicion>
            </div>
          </div>
        </div>

        {/* Vista previa mientras se arrastra */}
        <DragOverlay dropAnimation={{ duration: 220, easing: 'cubic-bezier(0.16,1,0.3,1)' }}>
          {dragging && (
            <div className="flex items-center gap-2 rounded-2xl border border-brand bg-surface px-3 py-2.5 shadow-[0_20px_44px_rgba(15,36,64,0.3)]">
              <span className={cn('h-8 w-1.5 shrink-0 rounded-full', BAR[estadoKey(dragging.estado)])} />
              <span className="max-w-[240px] truncate text-sm font-bold text-ink">{dragging.titulo}</span>
            </div>
          )}
        </DragOverlay>
      </DndContext>

      {tip && !isTouch && <DayTooltip iso={tip.iso} rect={tip.rect} tasks={byDate.get(tip.iso) ?? []} />}

      {/* FAB: la única forma de crear en móvil, por eso va bien separado del nav.
          Al bajar por la lista se achica a un círculo para no tapar tarjetas;
          al subir vuelve a mostrar el texto. Crea la tarea en el día elegido. */}
      <button
        onClick={() => openNewEn(selectedDay ?? tISO)}
        className={cn(
          'cal-fab-in fixed right-4 z-40 inline-flex h-14 items-center justify-center rounded-full bg-gradient-to-br from-[#1478b8] to-brand text-sm font-extrabold text-white shadow-[0_12px_30px_rgba(20,120,184,0.45)] ring-1 ring-white/20 transition-[padding,transform] duration-300 active:scale-95 md:hidden',
          fabMini ? 'w-14 px-0' : 'gap-2 px-5',
          soloCalendario(user)
            ? 'bottom-[calc(1rem+env(safe-area-inset-bottom))]'
            : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))]',
        )}
        aria-label="Nueva tarea"
      >
        <Plus className={cn('h-5 w-5 shrink-0 transition-transform duration-300', fabMini && 'rotate-90 scale-110')} strokeWidth={2.8} />
        <span className={cn('overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-300', fabMini ? 'max-w-0 opacity-0' : 'max-w-[120px] opacity-100')}>Nueva tarea</span>
      </button>


      <TareaFormModal
        open={formOpen}
        tarea={editing}
        defaultFecha={formFecha}
        defaultDeposito={deposito}
        defaultSector={conSectores && sector !== 'all' && sector !== '' ? sector : ''}
        almacenes={almacenes}
        onClose={() => setFormOpen(false)}
        onSaved={() => { setFormOpen(false); reload(); }}
      />

      <TareaActionSheet
        tarea={menuTarea}
        onClose={() => setMenuTarea(null)}
        onEstado={setEstado}
        onReprogramar={(t, fecha) => void moveTarea(t.id, fecha)}
        onEditar={openEdit}
        onEliminar={removeTarea}
      />
    </div>
  );
}

/* ══════════════════════════ Sub-componentes ══════════════════════════ */

/** Celda del mes: solo elige el día (las tareas se manejan en el panel) y es
 *  zona donde se puede soltar una tarea del panel para reprogramarla. */
const DayCell = memo(function DayCell({
  iso, day, inMonth, isToday, isSelected, isOver, weekend, tasks, dragging, onToggle, onHover,
}: {
  iso: string; day: number; inMonth: boolean; isToday: boolean; isSelected: boolean; isOver: boolean;
  weekend: boolean; tasks: Tarea[]; dragging: boolean;
  onToggle: (iso: string) => void;
  onHover: (v: { iso: string; rect: DOMRect } | null) => void;
}) {
  const { setNodeRef } = useDroppable({ id: `${DAY_PREFIX}${iso}` });
  const shown = tasks.slice(0, 3);

  return (
    <div
      ref={setNodeRef}
      data-iso={iso}
      role="button"
      tabIndex={0}
      onClick={() => onToggle(iso)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(iso); } }}
      onMouseEnter={(e) => { if (tasks.length && !dragging) onHover({ iso, rect: e.currentTarget.getBoundingClientRect() }); }}
      onMouseLeave={() => onHover(null)}
      aria-pressed={isSelected}
      aria-label={`Día ${day}, ${tasks.length} tarea${tasks.length === 1 ? '' : 's'}`}
      className={cn(
        'cal-cell group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border p-1.5 text-left transition-all',
        inMonth ? (weekend ? 'border-border bg-brand-soft/20' : 'border-border bg-surface') : 'border-transparent bg-surface-2/30',
        inMonth && 'hover:border-brand/60 hover:shadow-[0_6px_18px_rgba(20,120,184,0.12)]',
        isToday && !isSelected && 'ring-1 ring-brand/40',
        isSelected && 'border-brand/50 bg-brand-soft/50 ring-2 ring-brand',
        dragging && inMonth && !isOver && 'border-dashed border-brand/40',
        isOver && 'scale-[1.02] border-brand bg-brand-soft/70 ring-2 ring-brand',
      )}
    >
      <div className="flex shrink-0 items-center justify-between">
        <span className={cn('text-xs font-bold tabular-nums', isToday ? 'grid h-5 w-5 place-items-center rounded-full bg-gradient-to-br from-[#1478b8] to-brand text-white shadow-sm' : inMonth ? 'text-ink-2' : 'text-ink-3/50')}>{day}</span>
      </div>
      <div className="mt-1 min-h-0 flex-1 space-y-1 overflow-hidden">
        {shown.map((t) => <CellChip key={t.id} tarea={t} />)}
        {tasks.length > shown.length && <div className="pl-1 text-[10px] font-bold text-brand">+{tasks.length - shown.length} más</div>}
      </div>
    </div>
  );
});

/** Chip dentro de una celda: solo muestra. El clic va a la celda (elige el
 *  día); las tareas se abren, editan y arrastran desde el panel. */
function CellChip({ tarea }: { tarea: Tarea }) {
  const k = estadoKey(tarea.estado);
  return (
    <div className={cn('pointer-events-none flex items-center gap-1 truncate rounded-md py-0.5 pl-1 pr-1 text-[11px] font-semibold', CHIP[k])}>
      <span className={cn('h-2.5 w-1 shrink-0 rounded-full', BAR[k])} />
      <span className="truncate">{tarea.titulo}</span>
    </div>
  );
}

const ORDEN_ESTADOS: EstadoKey[] = ['pendiente', 'en_curso', 'hecho'];
const DOT: Record<EstadoKey, string> = { pendiente: 'bg-amber-400', en_curso: 'bg-blue-500', hecho: 'bg-emerald-500' };
/** Estados presentes en las tareas de un día, en orden fijo (para los puntos). */
function estadosDe(tareas: Tarea[]): EstadoKey[] {
  if (!tareas.length) return [];
  const hay = new Set(tareas.map((t) => estadoKey(t.estado)));
  return ORDEN_ESTADOS.filter((k) => hay.has(k));
}

/** Píldora del riel móvil: día de la semana, número y un punto por cada estado
 *  presente (ámbar pendiente, azul en curso, verde hecha). También acepta que
 *  le suelten una tarea encima para pasarla a ese día. */
function DayPill({
  iso, day, weekday, count, estados, isToday, isSelected, isOver, dragging, onToggle,
}: {
  iso: string; day: number; weekday: string; count: number; estados: EstadoKey[];
  isToday: boolean; isSelected: boolean; isOver: boolean; dragging: boolean; onToggle: (iso: string) => void;
}) {
  const { setNodeRef } = useDroppable({ id: `${DAY_PREFIX}${iso}` });
  return (
    <button
      ref={setNodeRef}
      type="button"
      data-iso={iso}
      onClick={() => onToggle(iso)}
      aria-pressed={isSelected}
      aria-label={`Día ${day}, ${count} tarea${count === 1 ? '' : 's'}`}
      className={cn(
        'cal-daypill relative flex h-[66px] w-[50px] shrink-0 snap-center flex-col items-center justify-center gap-1 rounded-2xl border transition-[background-color,border-color,box-shadow,transform] duration-300 active:scale-95',
        isSelected
          ? 'border-transparent bg-gradient-to-b from-[#1478b8] to-brand text-white shadow-[0_8px_18px_rgba(20,120,184,0.38)]'
          : isToday ? 'border-brand/40 bg-brand-soft/50' : 'border-transparent bg-surface-2/80',
        isOver && 'scale-110 ring-2 ring-brand',
        dragging && !isSelected && 'border-dashed border-brand/40',
      )}
    >
      <span className={cn('text-[10px] font-bold uppercase', isSelected ? 'text-white/80' : isToday ? 'text-brand' : 'text-ink-3')}>{weekday}</span>
      <span className={cn('text-lg font-extrabold leading-none tabular-nums', isSelected ? 'text-white' : isToday ? 'text-brand' : 'text-ink')}>{day}</span>
      <span className="flex h-1.5 items-center gap-[3px]" aria-hidden>
        {estados.map((k) => (
          <span key={k} className={cn('h-1.5 w-1.5 rounded-full', DOT[k], isSelected && 'ring-1 ring-white/80')} />
        ))}
      </span>
    </button>
  );
}

/** Anillo de avance del día: tareas hechas sobre el total. */
function DayRing({ hechas, total }: { hechas: number; total: number }) {
  const R = 19, C = 2 * Math.PI * R;
  const pct = total ? hechas / total : 0;
  const lleno = total > 0 && hechas === total;
  return (
    <div className="relative grid h-12 w-12 shrink-0 place-items-center" role="img" aria-label={total ? `${hechas} de ${total} hechas` : 'Sin tareas'}>
      <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="24" cy="24" r={R} fill="none" strokeWidth="5" className="stroke-brand-soft" />
        <circle
          cx="24" cy="24" r={R} fill="none" strokeWidth="5" strokeLinecap="round"
          className={cn('cal-ring-bar', lleno ? 'stroke-emerald-500' : 'stroke-brand')}
          strokeDasharray={C} strokeDashoffset={C * (1 - pct)}
        />
      </svg>
      <span className={cn('text-[11px] font-extrabold tabular-nums', lleno ? 'text-emerald-600' : 'text-ink')}>
        {total ? `${hechas}/${total}` : '—'}
      </span>
    </div>
  );
}

/** Menú del usuario: en móvil era la única pantalla sin forma de cerrar sesión. */
function UserMenu({ nombre, onSignOut }: { nombre: string; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const inicial = (nombre || '?').charAt(0).toUpperCase();

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Sesión de ${nombre}`}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-border bg-surface text-sm font-extrabold text-brand active:bg-surface-3"
      >
        {inicial}
      </button>
      <Popover open={open} anchorRef={btnRef} onClose={() => setOpen(false)} align="end" minWidth={220}>
        <div className="px-2.5 py-2">
          <p className="text-2xs font-bold uppercase tracking-wide text-ink-3">Sesión</p>
          <p className="truncate text-sm font-bold text-ink">{nombre}</p>
        </div>
        <button
          type="button"
          onClick={() => { setOpen(false); onSignOut(); }}
          className="flex min-h-[48px] w-full items-center gap-2.5 rounded-lg px-2.5 text-sm font-semibold text-ink-2 active:bg-surface-3"
        >
          <LogOut className="h-4 w-4" /> Salir al launcher
        </button>
      </Popover>
    </>
  );
}

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 p-8 text-center" role="alert">
      <span className="grid h-16 w-16 place-items-center rounded-2xl bg-red-50 text-red-500 ring-1 ring-red-200">
        <AlertTriangle className="h-7 w-7" strokeWidth={1.8} />
      </span>
      <div>
        <div className="text-sm font-extrabold text-ink">No se pudieron cargar las tareas</div>
        <p className="mt-1 max-w-[260px] text-2xs font-semibold text-ink-3">{message}</p>
        <p className="mt-1 max-w-[260px] text-2xs font-semibold text-ink-3">
          Revisá la conexión antes de volver a cargar algo: puede que ya esté registrado.
        </p>
      </div>
      <button onClick={onRetry} className="btn-primary min-h-[44px]">
        <RefreshCw className="h-4 w-4" /> Reintentar
      </button>
    </div>
  );
}

function EmptyList({
  filtered, scope, deposito, onClear, onNew,
}: { filtered: boolean; scope: string; deposito: string; onClear: () => void; onNew: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current || reduceMotion()) return;
    gsap.from(ref.current.children, { opacity: 0, y: 12, scale: 0.96, duration: 0.4, stagger: 0.07, ease: 'back.out(1.6)', clearProps: 'all' });
  }, []);

  return (
    <div ref={ref} className="flex flex-col items-center gap-3 p-8 text-center">
      <span className="grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-brand-soft to-brand-soft/40 text-brand shadow-sm ring-1 ring-brand/10">
        <CalendarX2 className="h-7 w-7" strokeWidth={1.8} />
      </span>
      <div>
        <div className="text-sm font-extrabold text-ink">{filtered ? 'Sin coincidencias' : 'Sin tareas'}</div>
        <div className="mt-1 max-w-[240px] text-2xs font-semibold text-ink-3">
          {filtered ? 'Probá con otros filtros o limpialos.' : `No hay tareas ${scope} en ${deposito}.`}
        </div>
      </div>
      {filtered ? (
        <button onClick={onClear} className="btn-secondary min-h-[44px]"><X className="h-4 w-4" /> Limpiar filtros</button>
      ) : (
        <button onClick={onNew} className="btn-primary hidden min-h-[44px] bg-gradient-to-br from-[#1478b8] to-brand shadow-[0_6px_16px_rgba(20,120,184,0.30)] md:inline-flex">
          <Plus className="h-4 w-4" strokeWidth={2.5} /> Agregar tarea
        </button>
      )}
    </div>
  );
}



/** Filtro de responsable — ahora en portal, no se corta dentro de la barra. */
function RespFilter({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-colors',
          value ? 'border-brand bg-brand-soft/50 text-brand' : 'border-border bg-surface text-ink-2',
        )}
      >
        <User className="h-4 w-4" />
        <span className="max-w-[110px] truncate">{value || 'Responsable'}</span>
        <ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} />
      </button>
      <Popover open={open} anchorRef={btnRef} onClose={() => setOpen(false)} minWidth={220}>
        <button
          type="button"
          onClick={() => { onChange(''); setOpen(false); }}
          className={cn('flex min-h-[48px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm font-semibold transition-colors', !value ? 'bg-brand-soft text-brand' : 'text-ink-2 active:bg-surface-3')}
        >
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-surface-3 text-ink-2"><Users className="h-4 w-4" /></span> Todos
        </button>
        {options.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => { onChange(r); setOpen(false); }}
            className={cn('flex min-h-[48px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm font-semibold transition-colors', value === r ? 'bg-brand-soft text-brand' : 'text-ink active:bg-surface-3')}
          >
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-soft text-2xs font-extrabold text-brand">{r.charAt(0).toUpperCase()}</span>
            <span className="truncate">{r}</span>
          </button>
        ))}
      </Popover>
    </>
  );
}

/** Colores de la barra de avance sobre el encabezado azul. */
const TIP_BAR: Record<EstadoKey, string> = { hecho: 'bg-emerald-400', en_curso: 'bg-sky-300', pendiente: 'bg-amber-300' };
const TIP_LEYENDA: Record<EstadoKey, [string, string]> = {
  pendiente: ['pendiente', 'pendientes'], en_curso: ['en curso', 'en curso'], hecho: ['hecha', 'hechas'],
};

/**
 * Tooltip del día (escritorio): fecha legible, avance del día por estado y las
 * tareas con título completo (hasta 2 líneas) y responsable. Se ubica
 * arriba o abajo según el lugar que haya, midiendo su alto real.
 */
function DayTooltip({ iso, rect, tasks }: { iso: string; rect: DOMRect; tasks: Tarea[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean; arrow: number } | null>(null);
  const W = 312;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const h = el.offsetHeight;
    const left = Math.max(8, Math.min(rect.left + rect.width / 2 - W / 2, window.innerWidth - W - 8));
    const spaceAbove = rect.top - 14;
    const spaceBelow = window.innerHeight - rect.bottom - 14;
    const below = spaceAbove < h && spaceBelow > spaceAbove;
    const raw = below ? rect.bottom + 10 : rect.top - h - 10;
    const top = Math.max(8, Math.min(raw, window.innerHeight - h - 8));
    const arrow = Math.max(18, Math.min(rect.left + rect.width / 2 - left, W - 18));
    setPos({ left, top, below, arrow });
    if (!reduceMotion()) {
      gsap.fromTo(el, { opacity: 0, y: below ? -6 : 6, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.22, ease: 'power3.out' });
    }
  }, [iso, rect, tasks.length]);

  const total = tasks.length;
  const shown = tasks.slice(0, 5);
  const more = total - shown.length;
  const counts = tasks.reduce((a, t) => { const k = estadoKey(t.estado); a[k] = (a[k] ?? 0) + 1; return a; }, {} as Partial<Record<EstadoKey, number>>);
  const rel = diaRelativo(iso);
  const orden: EstadoKey[] = ['hecho', 'en_curso', 'pendiente'];

  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      style={{
        position: 'fixed', left: pos?.left ?? 0, top: pos?.top ?? 0, width: W, zIndex: 2147483000, pointerEvents: 'none',
        visibility: pos ? 'visible' : 'hidden',
        transformOrigin: pos ? `${pos.arrow}px ${pos.below ? '0%' : '100%'}` : 'center',
      }}
      className="rounded-2xl border border-border bg-surface shadow-[0_22px_50px_-12px_rgba(15,36,64,0.35),0_4px_12px_rgba(15,36,64,0.08)]"
    >
      {/* Flecha hacia el día */}
      {pos && (
        <span
          aria-hidden
          style={{ left: pos.arrow - 6, ...(pos.below ? { top: -6 } : { bottom: -6 }) }}
          className={cn(
            'absolute h-3 w-3 rotate-45 rounded-[3px]',
            pos.below ? 'bg-[#1478b8]' : 'border-b border-r border-border bg-surface-2',
          )}
        />
      )}

      <div className="relative overflow-hidden rounded-2xl">
        {/* Encabezado: día y avance */}
        <div className="bg-gradient-to-br from-[#1478b8] to-brand px-4 pb-3 pt-3 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {rel && <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/65">{rel}</div>}
              <div className="text-[14px] font-extrabold leading-tight">{fmtDiaTitulo(iso)}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-xl font-extrabold leading-none tabular-nums">{total}</div>
              <div className="mt-0.5 text-[10px] font-semibold text-white/70">{total === 1 ? 'tarea' : 'tareas'}</div>
            </div>
          </div>
          <div className="mt-2.5 flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-white/20">
            {orden.map((k) => (counts[k] ? (
              <span key={k} style={{ width: `${((counts[k] ?? 0) / total) * 100}%` }} className={cn('h-full first:rounded-l-full last:rounded-r-full', TIP_BAR[k])} />
            ) : null))}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] font-semibold text-white/85">
            {(['pendiente', 'en_curso', 'hecho'] as EstadoKey[]).filter((k) => counts[k]).map((k) => (
              <span key={k} className="inline-flex items-center gap-1">
                <span className={cn('h-1.5 w-1.5 rounded-full', TIP_BAR[k])} />
                {counts[k]} {TIP_LEYENDA[k][(counts[k] ?? 0) === 1 ? 0 : 1]}
              </span>
            ))}
          </div>
        </div>

        {/* Tareas */}
        <ul className="divide-y divide-border/70 px-1.5 py-1">
          {shown.map((t) => {
            const k = estadoKey(t.estado);
            const Icon = EST_ICON[k];
            return (
              <li key={t.id} className="flex items-start gap-2.5 px-2 py-2">
                <span className={cn('mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg ring-1', EST_SOFT[k])}>
                  <Icon className={cn('h-3.5 w-3.5', EST_TEXT[k])} strokeWidth={2.4} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className={cn('line-clamp-2 text-[12.5px] font-bold leading-snug text-ink', k === 'hecho' && 'text-ink-3 line-through decoration-ink-3/40')}>
                    {t.titulo}
                  </div>
                  <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[10.5px] font-medium text-ink-3">
                    <User className="h-3 w-3 shrink-0" />
                    {t.responsable ? <span className="truncate">{t.responsable}</span> : <span className="italic">Sin responsable</span>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="flex items-center justify-between gap-2 border-t border-border bg-surface-2 px-3.5 py-2 text-[10.5px] font-semibold text-ink-3">
          <span className="truncate">{more > 0 ? `+${more} tarea${more === 1 ? '' : 's'} más` : `${counts.hecho ?? 0} de ${total} hecha${total === 1 ? '' : 's'}`}</span>
          <span className="inline-flex shrink-0 items-center gap-1 text-brand"><MousePointerClick className="h-3 w-3" />Clic para ver el día</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
