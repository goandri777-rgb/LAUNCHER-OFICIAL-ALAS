/* Sección Calendario de Waretrack (23 dic 2026, paso 3 del botón combinado "Waretrack · Calendario de tareas"):
 * las mismas tareas del Calendario de tareas, para cargarlas, editarlas, cambiarles el estado y borrarlas sin salir de
 * Waretrack. Se elige el almacén arriba (solo los habilitados en el Panel Admin) y abajo queda la semana del almacén.
 * Desde el modal de un almacén del mapa, "Ir a Calendario" abre esta sección con ese almacén elegido. */
import { useEffect, useMemo, useState } from 'react';
import { DEPOSITO_DE, useIrCalendario, useTareasAcceso } from '../data/tareas';
import { Empty, Seg } from '../ui/kit';
import { PageHead } from '../ui/Shell';
import { TareasPanel } from './TareasPanel';

const KEY = 'waretrack-alas:calendario-almacen';
const CORTO: Record<string, string> = { [DEPOSITO_DE.CEN]: 'Central', [DEPOSITO_DE.LSB]: 'Luque Sanber', [DEPOSITO_DE.FAB]: 'Fábrica' };
const leer = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

export function CalendarioPage() {
  const almacenes = useTareasAcceso(s => s.almacenes);
  useEffect(() => useTareasAcceso.getState().init(), []);
  const pedido = useIrCalendario(s => s.deposito);
  const [elegido, setElegido] = useState<string | null>(() => pedido ?? leer());
  // "Ir a Calendario" desde el mapa: ese almacén (una vez)
  useEffect(() => { if (pedido) { setElegido(pedido); useIrCalendario.getState().pedir(null); } }, [pedido]);
  const lista = useMemo(() => (almacenes ?? []), [almacenes]);
  const dep = elegido && lista.includes(elegido) ? elegido : lista[0] ?? null;
  const elegir = (d: string) => { setElegido(d); try { localStorage.setItem(KEY, d); } catch { /* sin almacenamiento: no se recuerda */ } };

  return <div className="space-y-4 p-5 max-sm:p-3">
    <PageHead title="Calendario de tareas"
      sub={dep ? `${dep} · cargá, editá y seguí las tareas de la semana` : 'Las tareas de cada almacén, semana por semana'}
      right={lista.length > 1 && dep ? <Seg value={dep} onChange={elegir} options={lista.map(d => ({ id: d, label: CORTO[d] ?? d }))} /> : undefined} />
    {almacenes === null
      ? <div data-anim className="h-[420px] animate-pulse rounded-2xl bg-white/70 ring-1 ring-ink-200" aria-label="Leyendo tus almacenes" />
      : !dep
        ? <Empty title="No tenés el Calendario de tareas habilitado">Si lo necesitás, pedile al administrador que te lo habilite en el Panel Admin (Permisos y Almacenes).</Empty>
        : <div data-anim className="flex flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-ink-200 shadow-[0_10px_30px_-18px_rgba(13,91,131,.45)]">
          <TareasPanel key={dep} deposito={dep} conSector={dep === DEPOSITO_DE.FAB} editable almacenes={lista} />
        </div>}
  </div>;
}
