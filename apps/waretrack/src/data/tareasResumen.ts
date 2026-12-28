/* Resumen de tareas por almacén para los carteles del mapa 3D (24 dic 2026, pedido del usuario: "que los tooltips
 * sean referente a las tareas"). Lee del Calendario de tareas lo de hoy y lo que quedó pendiente de días anteriores
 * (atrasadas, hasta 30 días). Una sola lectura para los tres almacenes; se vuelve a leer cuando el contador de cambios
 * de la tabla cambia (mismo mecanismo y frecuencia que el panel de tareas). Sin plataforma: tareas de demostración. */
import { useEffect } from 'react';
import { create } from 'zustand';
import { launcherActive, onLauncherActive } from './alasSso';
import { DEPOSITO_DE, isoLocal, listTareas, sumarDias, versionTareas, type OrigenTareas, type Tarea } from './tareas';
import type { ErpSite } from './erpStock';

export interface ResumenTareas {
  hoy: number;          // tareas con fecha de hoy
  hechas: number;       // de hoy, terminadas
  enCurso: number;      // de hoy, en curso
  pendientes: number;   // de hoy, sin empezar
  atrasadas: number;    // de días anteriores y no terminadas
  /** la próxima por hacer hoy (primero en curso, después pendientes; con hora, la más temprana) */
  proxima: { titulo: string; hora: string | null } | null;
}
export const DIAS_ATRASO = 30;

/** Cuenta las tareas de un almacén: las de `hoy` por estado, y las anteriores sin terminar como atrasadas. */
export function resumir(rows: Tarea[], deposito: string, hoy: string): ResumenTareas {
  const r: ResumenTareas = { hoy: 0, hechas: 0, enCurso: 0, pendientes: 0, atrasadas: 0, proxima: null };
  const porHacer: Tarea[] = [];
  for (const t of rows) {
    if (t.deposito !== deposito || t.fecha > hoy) continue;
    if (t.fecha < hoy) { if (t.estado !== 'Hecho') r.atrasadas++; continue; }
    r.hoy++;
    if (t.estado === 'Hecho') r.hechas++; else { if (t.estado === 'En curso') r.enCurso++; else r.pendientes++; porHacer.push(t); }
  }
  const rango = (t: Tarea) => (t.estado === 'En curso' ? 0 : 1);
  porHacer.sort((a, b) => rango(a) - rango(b) || (a.hora ?? '99:99').localeCompare(b.hora ?? '99:99') || (a.orden ?? 0) - (b.orden ?? 0));
  if (porHacer[0]) r.proxima = { titulo: porHacer[0].titulo, hora: porHacer[0].hora };
  return r;
}

type Estado = {
  /** null = todavía cargando */
  porSitio: Record<ErpSite, ResumenTareas> | null;
  origen: OrigenTareas | null;
  /** el usuario no tiene el Calendario de tareas: los carteles vuelven a mostrar el stock */
  sinPermiso: boolean;
  error: string | null;
};
export const useTareasResumen = create<Estado>(() => ({ porSitio: null, origen: null, sinPermiso: false, error: null }));

const POLL_MS = 30000;
let iniciado = false, version: number | null = null, leyendo = false;
async function cargar() {
  if (leyendo) return; leyendo = true;
  try {
    const hoy = isoLocal(new Date());
    const res = await listTareas(sumarDias(hoy, -DIAS_ATRASO), hoy);
    if (res.error) { useTareasResumen.setState({ error: res.error, origen: res.origen }); return; }
    const porSitio = Object.fromEntries((Object.keys(DEPOSITO_DE) as ErpSite[]).map(s => [s, resumir(res.rows, DEPOSITO_DE[s], hoy)])) as Record<ErpSite, ResumenTareas>;
    useTareasResumen.setState({ porSitio, origen: res.origen, sinPermiso: res.sinPermiso, error: null });
  } finally { leyendo = false; }
}
async function revisar() {
  if (!launcherActive() || (typeof document !== 'undefined' && document.visibilityState !== 'visible')) return;
  const v = await versionTareas();
  // sin plataforma no hay contador: lo de demostración no cambia. A medianoche cambia el "hoy": se relee igual.
  const dia = isoLocal(new Date());
  if ((v !== null && version !== null && v !== version) || dia !== ultimoDia) { ultimoDia = dia; void cargar(); }
  if (v !== null) version = v;
}
let ultimoDia = '';
/** Arranca la lectura (una sola vez por página; la usan los carteles del mapa). */
export function iniciarResumen() {
  if (iniciado || typeof window === 'undefined') return; iniciado = true;
  ultimoDia = isoLocal(new Date()); void cargar();
  setInterval(revisar, POLL_MS);
  onLauncherActive(on => { if (on) void revisar(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void revisar(); });
}
/** Para el panel de tareas: después de guardar algo, que el mapa lo muestre enseguida. */
export const refrescarResumen = () => { if (iniciado) void cargar(); };

/** Lo que muestra el cartel de un almacén: sus tareas, o el stock si el usuario no tiene el Calendario de tareas. */
export type CartelTareas = { r: ResumenTareas | null; error: string | null; demo: boolean };
export function useCartelTareas(site: ErpSite): CartelTareas | null {
  const r = useTareasResumen(s => s.porSitio?.[site] ?? null), error = useTareasResumen(s => s.error);
  const sinPermiso = useTareasResumen(s => s.sinPermiso), demo = useTareasResumen(s => s.origen === 'demo');
  useEffect(iniciarResumen, []);
  return sinPermiso ? null : { r, error: r ? null : error, demo };
}
