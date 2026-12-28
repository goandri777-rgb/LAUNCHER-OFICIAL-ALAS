/* Formulario de una tarea en el modal del almacén (23 dic 2026). Se abre al tocar su tarjeta: arriba, el estado se cambia con un
 * toque (guarda y cierra); "No terminada" la pasa al día siguiente como pendiente, igual que el launcher (24 dic 2026).
 * Los mismos campos y reglas que el Calendario de tareas (apps/inventario/src/features/calendario/TareaFormModal.tsx):
 *  - tipo de tarea (es el título); con OTROS la descripción es obligatoria;
 *  - descripción, responsable, fecha;
 *  - al editar: almacén (solo los habilitados); en Fábrica, el sector es obligatorio;
 *  - la hora ya no se pide: la de una tarea vieja se conserva;
 *  - borrar pide confirmación en dos pasos. */
import { useId, useMemo, useState } from 'react';
import { AlertTriangle, Check, PackageOpen, PackagePlus, PenLine, Recycle, Tag, Trash2, Wrench, X, type LucideIcon } from 'lucide-react';
import {
  DEPOSITO_DE, ESTADOS, SECTORES_FABRICA, TAREA_TIPOS, cambiarEstado, createTarea, deleteTarea, esOtros, diaSiguiente, isoLocal, pasarAlDia, updateTarea, validarTarea,
  type DatosTarea, type EstadoTarea, type Tarea,
} from '../data/tareas';
import { useStore } from '../data/store';
import { Btn, Field, Modal, inputCls } from '../ui/kit';
import { EST } from './TareasPanel';

const TIPO_ICON: Record<string, LucideIcon> = {
  'DESCARGA': PackageOpen, 'REPOSICIÓN': PackagePlus, 'ARREGLO': Wrench, 'CARGA DE BASURA': Trash2, 'CARGA DE CHATARRA': Recycle, 'OTROS': PenLine,
};
export const iconoTipo = (titulo: string): LucideIcon => TIPO_ICON[titulo.trim().toUpperCase()] ?? Tag;

const EN_FRASE: Record<EstadoTarea, string> = { Pendiente: 'pendiente', 'En curso': 'en curso', Hecho: 'hecha' };
const diaCorto = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');

export function TareaForm({ tarea, deposito, fecha, sector = null, almacenes, responsables, demo, onClose, onSaved }: {
  /** null = nueva */ tarea: Tarea | null;
  /** almacén de la tarea nueva (el elegido arriba) */ deposito: string;
  /** día de la tarea nueva (el elegido en el mes) */ fecha: string;
  /** sector de la tarea nueva (el filtrado en Fábrica) */ sector?: string | null;
  /** almacenes habilitados del usuario (para mover una tarea) */ almacenes: string[];
  /** responsables que ya aparecen (sugerencias) */ responsables: string[];
  demo: boolean;
  onClose: () => void;
  /** `cambio` = la tarea guardada (null si se borró) */ onSaved: (cambio: Tarea | null, msg: string, /** seguir en el mismo día aunque la tarea haya cambiado de fecha */ quedarse?: boolean) => void;
}) {
  const notify = useStore(s => s.notify);
  const [d, setD] = useState<DatosTarea>(() => tarea
    ? { titulo: tarea.titulo, descripcion: tarea.descripcion, fecha: tarea.fecha, hora: tarea.hora, responsable: tarea.responsable, deposito: tarea.deposito, sector: tarea.sector ?? null, estado: tarea.estado }
    : { titulo: '', descripcion: null, fecha: fecha || isoLocal(new Date()), hora: null, responsable: null, deposito, sector: deposito === DEPOSITO_DE.FAB ? sector : null, estado: 'Pendiente' });
  const [d0] = useState(d); // como se abrió: si no se editó nada, un botón de estado cambia solo eso
  const up = (p: Partial<DatosTarea>) => setD(x => ({ ...x, ...p }));
  const [saving, setSaving] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fab = d.deposito === DEPOSITO_DE.FAB;
  const listId = useId();
  // un título libre viejo (de antes de los tipos) se muestra tal cual hasta que se elija un tipo
  const libre = d.titulo.trim() && !TAREA_TIPOS.includes(d.titulo.trim().toUpperCase() as typeof TAREA_TIPOS[number]) ? d.titulo.trim() : '';
  const opcionesAlmacen = useMemo(() => Array.from(new Set([...almacenes, d.deposito])), [almacenes, d.deposito]);

  /** Botones de estado: guardan y cierran. Sin otras ediciones cambian solo el estado (una tarea vieja sin sector también se
   *  puede marcar); si se editó algo, va todo junto y se revisa como siempre. */
  async function mover(estado: EstadoTarea, msg: string, fecha?: string) {
    if (!tarea) return;
    if (d !== d0 && JSON.stringify(d) !== JSON.stringify(d0)) return guardar({ estado, ...(fecha ? { fecha } : {}) }, msg, !!fecha);
    setSaving(true); setError(null);
    const r = fecha ? await pasarAlDia(tarea, fecha) : await cambiarEstado(tarea, estado);
    setSaving(false);
    if (!r.ok) { setError(r.error); return; }
    onSaved(r.tarea ?? { ...tarea, estado, ...(fecha ? { fecha, orden: null } : {}) }, msg, !!fecha);
  }
  async function guardar(p: Partial<DatosTarea> = {}, msg?: string, quedarse = false) {
    const x = { ...d, ...p }; const err = validarTarea(x); if (err) { setError(err); return; }
    setSaving(true); setError(null);
    const r = tarea ? await updateTarea(tarea, x) : await createTarea(x);
    setSaving(false);
    if (!r.ok) { setError(r.error); return; }
    onSaved(r.tarea, msg ?? (tarea ? 'Tarea actualizada' : 'Tarea creada'), quedarse);
  }
  async function borrar() {
    if (!tarea) return;
    setSaving(true);
    const r = await deleteTarea(tarea);
    setSaving(false);
    if (!r.ok) { setConfirmar(false); notify(r.error, 'err'); return; }
    onSaved(null, 'Tarea eliminada');
  }

  const sig = tarea ? diaSiguiente(tarea.fecha) : '';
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
      <Btn kind="primary" disabled={saving} onClick={() => void guardar()}><Check size={15} />{saving ? 'Guardando…' : 'Guardar'}</Btn>
    </>}>
    {tarea && <div role="group" aria-label="Estado de la tarea" className="mb-5 grid grid-cols-4 gap-2 max-sm:grid-cols-2">
      {ESTADOS.map(e => { const on = tarea.estado === e, E = EST[e];
        return <button key={e} type="button" aria-pressed={on} disabled={saving} onClick={() => { if (on) return; void mover(e, e === 'Hecho' ? 'Tarea hecha' : e === 'En curso' ? 'Tarea en curso' : 'Tarea pendiente'); }} title={on ? `Está ${EN_FRASE[e]}` : `Pasar a ${EN_FRASE[e]}\nSe guarda al tocar`}
          className={`flex min-h-[52px] items-center justify-center gap-2 rounded-xl text-[13px] font-bold ring-1 transition active:scale-[.97] disabled:opacity-50 ${on ? `${E.chip} ring-transparent` : 'bg-white text-ink-700 ring-ink-200 hover:ring-brand-300 hover:text-brand-700'}`}><E.icon size={17} strokeWidth={2.4} style={on ? undefined : { color: E.dot }} />{e}</button>; })}
      <button type="button" disabled={saving} onClick={() => void mover('Pendiente', `No terminada: pasó al ${diaCorto(sig)}`, sig)} title={`No terminada\nPasa al ${diaCorto(sig)}, pendiente`}
        className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-white text-[13px] font-bold text-ink-700 ring-1 ring-ink-200 transition hover:text-rose-600 hover:ring-rose-300 active:scale-[.97] disabled:opacity-50"><X size={17} strokeWidth={2.6} className="text-rose-500" />No terminada</button>
    </div>}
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
        <Field label={esOtros(d.titulo) ? 'Descripción * (contá qué hay que hacer)' : 'Descripción (opcional)'} hint="Se muestra debajo de la tarea en la lista del día.">
          <textarea value={d.descripcion ?? ''} onChange={e => up({ descripcion: e.target.value })} rows={4} placeholder="Agregá instrucciones o detalles importantes…" className={`${inputCls} min-h-[104px] resize-y`} />
        </Field>
        <Field label="Responsable">
          <input value={d.responsable ?? ''} onChange={e => up({ responsable: e.target.value })} list={listId} autoComplete="off" placeholder="Nombre del responsable" className={inputCls} />
          <datalist id={listId}>{responsables.map(r => <option key={r} value={r} />)}</datalist>
        </Field>
      </div>

      <aside className="min-w-0 space-y-4 self-start rounded-2xl bg-ink-50/70 p-4 ring-1 ring-ink-200">
        <Field label="Fecha *"><input type="date" value={d.fecha} onChange={e => up({ fecha: e.target.value })} className={`${inputCls} bg-white`} /></Field>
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
