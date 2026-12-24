/* Formulario de una tarea en la sección Calendario de Waretrack (23 dic 2026).
 * Los mismos campos y reglas que el Calendario de tareas (apps/inventario/src/features/calendario/TareaFormModal.tsx):
 *  - tipo de tarea (es el título); con OTROS la descripción es obligatoria;
 *  - descripción, responsable, fecha;
 *  - al editar: estado y almacén (solo los habilitados); en Fábrica, el sector es obligatorio;
 *  - la hora ya no se pide: la de una tarea vieja se conserva;
 *  - borrar pide confirmación en dos pasos. */
import { useId, useMemo, useState } from 'react';
import { AlertTriangle, Check, PackageOpen, PackagePlus, PenLine, Recycle, Tag, Trash2, Wrench, type LucideIcon } from 'lucide-react';
import {
  DEPOSITO_DE, ESTADOS, SECTORES_FABRICA, TAREA_TIPOS, createTarea, deleteTarea, esOtros, isoLocal, updateTarea, validarTarea,
  type DatosTarea, type EstadoTarea, type Tarea,
} from '../data/tareas';
import { useStore } from '../data/store';
import { Btn, Field, Modal, inputCls } from '../ui/kit';
import { EST } from './TareasPanel';

const TIPO_ICON: Record<string, LucideIcon> = {
  'DESCARGA': PackageOpen, 'REPOSICIÓN': PackagePlus, 'ARREGLO': Wrench, 'CARGA DE BASURA': Trash2, 'CARGA DE CHATARRA': Recycle, 'OTROS': PenLine,
};
export const iconoTipo = (titulo: string): LucideIcon => TIPO_ICON[titulo.trim().toUpperCase()] ?? Tag;

export function TareaForm({ tarea, deposito, fecha, almacenes, responsables, demo, onClose, onSaved }: {
  /** null = nueva */ tarea: Tarea | null;
  /** almacén de la tarea nueva (el elegido arriba) */ deposito: string;
  /** día de la tarea nueva (el elegido en la semana) */ fecha: string;
  /** almacenes habilitados del usuario (para mover una tarea) */ almacenes: string[];
  /** responsables que ya aparecen (sugerencias) */ responsables: string[];
  demo: boolean;
  onClose: () => void;
  /** `cambio` = la tarea guardada (null si se borró) */ onSaved: (cambio: Tarea | null, msg: string) => void;
}) {
  const notify = useStore(s => s.notify);
  const [d, setD] = useState<DatosTarea>(() => tarea
    ? { titulo: tarea.titulo, descripcion: tarea.descripcion, fecha: tarea.fecha, hora: tarea.hora, responsable: tarea.responsable, deposito: tarea.deposito, sector: tarea.sector ?? null, estado: tarea.estado }
    : { titulo: '', descripcion: null, fecha: fecha || isoLocal(new Date()), hora: null, responsable: null, deposito, sector: null, estado: 'Pendiente' });
  const up = (p: Partial<DatosTarea>) => setD(x => ({ ...x, ...p }));
  const [saving, setSaving] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fab = d.deposito === DEPOSITO_DE.FAB;
  const listId = useId();
  // un título libre viejo (de antes de los tipos) se muestra tal cual hasta que se elija un tipo
  const libre = d.titulo.trim() && !TAREA_TIPOS.includes(d.titulo.trim().toUpperCase() as typeof TAREA_TIPOS[number]) ? d.titulo.trim() : '';
  const opcionesAlmacen = useMemo(() => Array.from(new Set([...almacenes, d.deposito])), [almacenes, d.deposito]);

  async function guardar() {
    const err = validarTarea(d); if (err) { setError(err); return; }
    setSaving(true); setError(null);
    const r = tarea ? await updateTarea(tarea, d) : await createTarea(d);
    setSaving(false);
    if (!r.ok) { setError(r.error); return; }
    onSaved(r.tarea, tarea ? 'Tarea actualizada' : 'Tarea creada');
  }
  async function borrar() {
    if (!tarea) return;
    setSaving(true);
    const r = await deleteTarea(tarea);
    setSaving(false);
    if (!r.ok) { setConfirmar(false); notify(r.error, 'err'); return; }
    onSaved(null, 'Tarea eliminada');
  }

  const chip = (on: boolean) => `inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3 text-[12.5px] font-bold ring-1 transition active:scale-[0.97] ${on ? 'bg-brand-600 text-white ring-brand-600 shadow-pill' : 'bg-white text-ink-700 ring-ink-200 hover:ring-brand-300 hover:text-brand-700'}`;

  return <Modal wide title={tarea ? 'Editar tarea' : 'Nueva tarea'}
    sub={tarea ? (tarea.usuario ? `Cargada por ${tarea.usuario}` : undefined) : `${d.deposito}${demo ? ' · demostración: no se guarda' : ''}`}
    onClose={() => { if (!saving) onClose(); }}
    footer={<>
      {tarea && (!confirmar
        ? <button type="button" disabled={saving} onClick={() => setConfirmar(true)} className="mr-auto inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-[13px] font-bold text-red-600 transition hover:bg-red-50 disabled:opacity-50"><Trash2 size={16} />Eliminar</button>
        : <div role="alert" className="mr-auto flex flex-wrap items-center gap-2 rounded-xl bg-red-50 px-3 py-1.5 ring-1 ring-red-200">
          <span className="flex items-center gap-1.5 text-[12.5px] font-bold text-red-700"><AlertTriangle size={16} />¿Eliminar? No se puede deshacer.</span>
          <button type="button" disabled={saving} onClick={() => setConfirmar(false)} className="h-8 rounded-lg bg-white px-3 text-xs font-bold text-ink-700 ring-1 ring-ink-200 hover:bg-ink-50">No</button>
          <button type="button" disabled={saving} onClick={borrar} className="h-8 rounded-lg bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-700">Sí, eliminar</button>
        </div>)}
      <Btn kind="ghost" disabled={saving} onClick={onClose}>Cancelar</Btn>
      <Btn kind="primary" disabled={saving} onClick={guardar}><Check size={15} />{saving ? 'Guardando…' : 'Guardar'}</Btn>
    </>}>
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-4">
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-ink-700">¿Qué tarea hay que hacer? *</span>
          <div className="grid grid-cols-3 gap-2 max-sm:grid-cols-2" role="radiogroup" aria-label="Tipo de tarea">
            {TAREA_TIPOS.map(tp => { const on = d.titulo.trim().toUpperCase() === tp; const I = TIPO_ICON[tp];
              return <button key={tp} type="button" role="radio" aria-checked={on} onClick={() => { up({ titulo: tp }); setError(null); }}
                className={`relative flex min-h-[76px] flex-col items-start justify-between gap-2 rounded-xl p-3 text-left text-[11.5px] font-extrabold leading-tight ring-1 transition active:scale-[0.97] ${on ? 'bg-brand-600 text-white ring-brand-600 shadow-[0_8px_20px_-8px_rgba(13,91,131,.55)]' : 'bg-ink-50/70 text-ink-700 ring-ink-200 hover:ring-brand-300'}`}>
                <span className={`grid h-8 w-8 place-items-center rounded-lg ${on ? 'bg-white/20 text-white' : 'bg-brand-50 text-brand-600'}`}><I size={17} strokeWidth={2.1} /></span>
                <span>{tp}</span>
                {on && <span className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full bg-white text-brand-600"><Check size={13} strokeWidth={3} /></span>}
              </button>; })}
          </div>
          {libre && <p className="mt-1.5 text-[11.5px] text-ink-500">Título actual: <b className="text-ink-700">{libre}</b> (de antes de los tipos). Si elegís un tipo, se reemplaza.</p>}
        </div>
        <Field label={esOtros(d.titulo) ? 'Descripción * (contá qué hay que hacer)' : 'Descripción (opcional)'} hint="Se muestra en las anotaciones del día.">
          <textarea value={d.descripcion ?? ''} onChange={e => up({ descripcion: e.target.value })} rows={4} placeholder="Agregá instrucciones o detalles importantes…" className={`${inputCls} min-h-[104px] resize-y`} />
        </Field>
        <Field label="Responsable">
          <input value={d.responsable ?? ''} onChange={e => up({ responsable: e.target.value })} list={listId} autoComplete="off" placeholder="Nombre del responsable" className={inputCls} />
          <datalist id={listId}>{responsables.map(r => <option key={r} value={r} />)}</datalist>
        </Field>
      </div>

      <aside className="min-w-0 space-y-4 self-start rounded-2xl bg-ink-50/70 p-4 ring-1 ring-ink-200">
        <Field label="Fecha *"><input type="date" value={d.fecha} onChange={e => up({ fecha: e.target.value })} className={`${inputCls} bg-white`} /></Field>
        {tarea && <div>
          <span className="mb-1.5 block text-xs font-semibold text-ink-700">Estado</span>
          <div className="grid grid-cols-3 gap-1.5">{ESTADOS.map(e => <EstadoBtn key={e} e={e} on={d.estado === e} onClick={() => up({ estado: e })} />)}</div>
        </div>}
        {tarea && opcionesAlmacen.length > 1 && <div>
          <span className="mb-1.5 block text-xs font-semibold text-ink-700">Almacén</span>
          <div className="grid gap-1.5">{opcionesAlmacen.map(a => <button key={a} type="button" aria-pressed={d.deposito === a} onClick={() => up({ deposito: a })} className={`${chip(d.deposito === a)} justify-start`}>{a}</button>)}</div>
        </div>}
        {!tarea && <div className="grid gap-1.5 text-[12.5px]">
          <div className="flex justify-between gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-ink-200"><span className="text-ink-500">Almacén</span><b className="text-ink-800">{d.deposito}</b></div>
          <div className="flex justify-between gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-ink-200"><span className="text-ink-500">Estado inicial</span><b className="text-amber-700">Pendiente</b></div>
        </div>}
        {fab && <div>
          <span className="mb-1.5 block text-xs font-semibold text-ink-700">Sector de Fábrica *</span>
          <div className="grid grid-cols-2 gap-1.5">{SECTORES_FABRICA.map(s => <button key={s} type="button" aria-pressed={d.sector === s} onClick={() => { up({ sector: s }); setError(null); }} className={chip(d.sector === s)}>{s}</button>)}</div>
        </div>}
      </aside>
    </div>
    {error && <div role="alert" className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-[12.5px] font-semibold text-red-700 ring-1 ring-red-200">{error}</div>}
  </Modal>;
}

export function EstadoBtn({ e, on, onClick, small, disabled }: { e: EstadoTarea; on: boolean; onClick: () => void; small?: boolean; disabled?: boolean }) {
  const E = EST[e];
  return <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick} title={on ? `Estado: ${e}` : `Pasar a ${e}`}
    className={`inline-flex items-center justify-center gap-1 rounded-lg font-bold ring-1 transition active:scale-[0.96] disabled:opacity-50 ${small ? 'h-7 px-2 text-[11px]' : 'min-h-[40px] px-2 text-[12px]'} ${on ? `${E.chip} ring-transparent` : 'bg-white text-ink-500 ring-ink-200 hover:text-ink-800'}`}>
    <E.icon size={small ? 12 : 14} />{e}
  </button>;
}
