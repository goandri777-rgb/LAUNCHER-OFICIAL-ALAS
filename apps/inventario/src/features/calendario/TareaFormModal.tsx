import { useEffect, useRef, useState } from 'react';
import {
  Check, Trash2, ChevronDown, Tag,
  AlertTriangle, Pencil, Plus, CalendarClock, type LucideIcon,
} from 'lucide-react';
import gsap from 'gsap';
import { Modal } from '@/components/ui/Modal';
import { Popover } from '@/components/ui/Popover';
import { toast } from '@/components/ui/toast';
import { useSession } from '@/store/session';
import { cn } from '@/lib/utils';
import { createTarea, updateTarea, deleteTarea } from './calendarioApi';
import { DEPOSITOS, SECTORES_FABRICA, tieneSectores, type Tarea } from './types';
import { TAREA_TIPOS, TIPO_ICONS } from './tipos';
import { DEP_CORTO, DEP_ICON, SECTOR_ICON, ESTADO_KEYS, ESTADO_LABEL, EST_ICON, SOLID, todayISO, reduceMotion, type EstadoKey } from './estados';


interface Props {
  open: boolean;
  tarea: Tarea | null;         // null = nueva
  defaultFecha: string;        // YYYY-MM-DD para nueva
  defaultDeposito: string;     // depósito seleccionado
  defaultSector?: string;      // sector de Fábrica elegido en el sub-filtro ('' = ninguno)
  almacenes?: readonly string[];        // almacenes habilitados para el usuario
  onClose: () => void;
  onSaved: () => void;
}

export function TareaFormModal({ open, tarea, defaultFecha, defaultDeposito, defaultSector = '', almacenes = DEPOSITOS, onClose, onSaved }: Props) {
  const { user } = useSession();
  const [titulo, setTitulo] = useState('');
  const [fecha, setFecha] = useState(defaultFecha);
  // La hora ya no se usa: no se muestra ni se pide. Se conserva la que tenga una
  // tarea vieja para no borrarla al editar; las nuevas se guardan sin hora.
  const [hora, setHora] = useState('');
  const [responsable, setResponsable] = useState('');
  const [deposito, setDeposito] = useState(defaultDeposito);
  const [sector, setSector] = useState(defaultSector);
  const conSectores = tieneSectores(deposito);
  const [estado, setEstado] = useState('Pendiente');
  const [descripcion, setDescripcion] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const DepositoIcon = DEP_ICON[deposito] ?? Tag;

  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    if (tarea) {
      setTitulo(tarea.titulo); setFecha(tarea.fecha); setHora(tarea.hora ?? '');
      setResponsable(tarea.responsable ?? ''); setDeposito(tarea.deposito ?? defaultDeposito); setSector(tarea.sector ?? '');
      setEstado(tarea.estado); setDescripcion(tarea.descripcion ?? '');
    } else {
      setTitulo(''); setFecha(defaultFecha || todayISO()); setHora(''); setResponsable('');
      setDeposito(defaultDeposito); setSector(defaultSector); setEstado('Pendiente'); setDescripcion('');
    }
  }, [open, tarea, defaultFecha, defaultDeposito, defaultSector]);

  async function save() {
    if (!titulo.trim()) { toast('Elegí el tipo de tarea.', 'err'); return; }
    if (titulo.trim().toUpperCase() === 'OTROS' && !descripcion.trim()) { toast('Con OTROS, contá en la descripción qué hay que hacer.', 'err'); return; }
    if (!fecha) { toast('Elegí una fecha.', 'err'); return; }
    if (conSectores && !sector) { toast('Elegí el sector de Fábrica.', 'err'); return; }
    setSaving(true);
    const payload = {
      titulo: titulo.trim(), fecha, hora: hora || null, responsable: responsable.trim() || null,
      deposito: deposito || null, sector: conSectores ? sector || null : null, estado, descripcion: descripcion.trim() || null, usuario: user.nombre,
    };
    try {
      if (tarea) { await updateTarea(tarea.id, payload); toast('Tarea actualizada.', 'ok'); }
      else { await createTarea(payload); toast('Tarea creada.', 'ok'); }
      onSaved();
    } catch (e) { toast((e as Error).message || 'No se pudo guardar.', 'err'); }
    finally { setSaving(false); }
  }

  async function remove() {
    if (!tarea) return;
    setSaving(true);
    try { await deleteTarea(tarea.id); toast('Tarea eliminada.', 'ok'); onSaved(); }
    catch (e) { toast((e as Error).message || 'No se pudo eliminar.', 'err'); }
    finally { setSaving(false); }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tarea ? 'Editar tarea' : 'Nueva tarea'}
      subtitle={tarea ? (tarea.usuario ? `Cargada por ${tarea.usuario}` : undefined) : undefined}
      icon={tarea ? <Pencil className="h-5 w-5" strokeWidth={2.3} /> : <Plus className="h-6 w-6" strokeWidth={2.5} />}
      closeOnOutside={false}
      size="lg"
      footer={
        /* Solo Cancelar y Guardar. "Eliminar" estaba acá al lado de Guardar,
           los tres estirados al mismo ancho en móvil y sin confirmación: un
           toque errado borraba la tarea. Ahora vive al final del formulario. */
        <>
          {/* Eliminar: chico y a la izquierda, con confirmación en dos pasos */}
          {tarea && (!confirmDelete ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmDelete(true)}
              aria-label="Eliminar tarea"
              className="mr-auto inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-[13px] font-bold text-red-600 ring-1 ring-transparent transition-colors hover:bg-red-50 hover:ring-red-200 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" /><span className="hidden sm:inline">Eliminar</span>
            </button>
          ) : (
            <div className="mr-auto flex w-full flex-wrap items-center gap-2 rounded-xl bg-red-50 px-3 py-1.5 ring-1 ring-red-200 sm:w-auto" role="alert">
              <span className="flex items-center gap-1.5 text-[12.5px] font-bold text-red-700">
                <AlertTriangle className="h-4 w-4 shrink-0" />¿Eliminar? No se puede deshacer.
              </span>
              <span className="ml-auto flex gap-1.5">
                <button type="button" disabled={saving} onClick={() => setConfirmDelete(false)} className="h-8 rounded-lg bg-white px-3 text-xs font-bold text-ink-2 ring-1 ring-border hover:bg-surface-2">No</button>
                <button type="button" disabled={saving} onClick={remove} className="h-8 rounded-lg bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-700">Sí, eliminar</button>
              </span>
            </div>
          ))}
          <button type="button" className="btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
          <button type="button" className="btn-primary" onClick={save} disabled={saving}>
            <Check className="h-4 w-4" strokeWidth={2.5} /> {saving ? 'Guardando…' : 'Guardar'}
          </button>
        </>
      }
    >
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_360px] md:gap-6">
        {/* Columna izquierda: qué hay que hacer */}
        <div className="min-w-0 space-y-4">
        <Field label="¿Qué tarea hay que hacer? *">
          <TipoSelect value={titulo} onPick={setTitulo} />
        </Field>

        <Field label={titulo.trim().toUpperCase() === 'OTROS' ? 'Descripción * (contá qué hay que hacer)' : 'Descripción (opcional)'}>
          <textarea
            className="input min-h-[88px] resize-y py-2.5 md:min-h-[140px]"
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Agregá instrucciones o detalles importantes…"
            aria-label="Descripción"
            autoCapitalize="sentences"
            enterKeyHint="next"
          />
          <p className="mt-1.5 text-[11px] font-medium text-ink-3">Se mostrará debajo del título en la tarjeta.</p>
        </Field>

        <Field label="Responsable">
          <input
            className="input min-h-[48px]"
            value={responsable}
            onChange={(e) => setResponsable(e.target.value)}
            placeholder="Nombre del responsable"
            aria-label="Responsable"
            autoCapitalize="words"
            autoComplete="off"
            enterKeyHint="next"
          />
        </Field>
        </div>

        {/* Columna derecha: cuándo, estado y almacén */}
        <aside className="min-w-0 space-y-4 self-start rounded-2xl border border-border bg-surface-2/70 p-4">
          <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-3">
            <CalendarClock className="h-4 w-4 text-brand" /> Programación
          </div>
        <Field label="Fecha *">
          <input type="date" aria-label="Fecha de la tarea" className="input min-h-[48px] min-w-0" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </Field>

        {tarea && (
          <Field label="Estado">
            <EstadoButtons value={estado} onChange={setEstado} />
          </Field>
        )}

        {tarea && (
          <Field label="Almacén">
            <DepositoButtons value={deposito} onChange={setDeposito} opciones={almacenes} />
          </Field>
        )}

        {tarea && conSectores && (
          <Field label="Sector de Fábrica *">
            <SectorButtons value={sector} onChange={setSector} />
          </Field>
        )}


        {/* Nueva tarea: el almacén sale de la pestaña elegida y arranca pendiente. */}
        {!tarea && (
          <div className="grid gap-2">
            <InfoDato icon={DepositoIcon} label="Almacén" value={deposito} />
            <InfoDato icon={EST_ICON.pendiente} label="Estado inicial" value="Pendiente" />
          </div>
        )}

        {!tarea && conSectores && (
          <Field label="Sector de Fábrica *">
            <SectorButtons value={sector} onChange={setSector} />
          </Field>
        )}
        </aside>

      </div>
    </Modal>
  );
}

/** Botones de estado con feedback GSAP inmediato (pop rápido al tocar). */
function EstadoButtons({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  function pick(k: EstadoKey) {
    const label = ESTADO_LABEL[k];
    if (label !== value) onChange(label);
    const el = refs.current[label];
    if (!el || reduceMotion()) return;
    gsap.fromTo(el, { scale: 0.9 }, { scale: 1, duration: 0.28, ease: 'back.out(3)' });
    const ic = el.querySelector('svg');
    if (ic) gsap.fromTo(ic, { rotate: -18, scale: 0.7 }, { rotate: 0, scale: 1, duration: 0.32, ease: 'back.out(4)' });
  }

  return (
    <div className="flex gap-1 rounded-xl border border-border bg-surface p-1" role="radiogroup" aria-label="Estado">
      {ESTADO_KEYS.map((k) => {
        const label = ESTADO_LABEL[k];
        const on = label === value;
        const Icon = EST_ICON[k];
        return (
          <button
            key={k}
            type="button"
            ref={(n) => { refs.current[label] = n; }}
            onClick={() => pick(k)}
            role="radio"
            aria-checked={on}
            className={cn(
              'flex min-h-[38px] min-w-0 flex-1 select-none items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors duration-150 active:scale-[0.97]',
              on ? cn(SOLID[k], 'shadow-sm') : 'text-ink-2 hover:bg-surface-2',
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={2.4} />
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** Selector de tipo en cuadrícula: permite reconocer cada tarea por su ícono
 * y mantiene las seis opciones visibles sin una lista larga en el teléfono. */
function TipoSelect({ value, onPick }: { value: string; onPick: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const sel = TAREA_TIPOS.find((t) => t === value.trim().toUpperCase()) || '';
  // Tareas viejas con título libre: se muestra tal cual hasta que se elija un tipo.
  const libre = !sel && value.trim() ? value.trim() : '';
  const SelIcon = sel ? (TIPO_ICONS[sel] ?? Tag) : Tag;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex min-h-[48px] w-full items-center justify-between gap-2 rounded-xl border px-3 text-sm font-bold transition-colors',
          sel || libre ? 'border-brand bg-brand-soft/40 text-brand' : 'border-border bg-surface text-ink-2',
          open && 'border-brand ring-2 ring-brand/30',
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-lg', sel ? 'bg-gradient-to-br from-[#1478b8] to-brand text-white' : 'bg-surface-3 text-ink-3')}>
            <SelIcon className="h-4 w-4" />
          </span>
          <span className="truncate">{sel || libre || 'Elegí el tipo de tarea'}</span>
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>

      <Popover open={open} anchorRef={btnRef} onClose={() => setOpen(false)} minWidth={340} className="rounded-2xl">
        <div className="grid grid-cols-2 gap-2">
          {TAREA_TIPOS.map((tp) => {
            const on = tp === sel;
            const Icon = TIPO_ICONS[tp] ?? Tag;
            return (
              <button
                key={tp}
                type="button"
                aria-pressed={on}
                onClick={() => { onPick(tp); setOpen(false); }}
                className={cn(
                  'relative flex min-h-[84px] min-w-0 flex-col items-start justify-between gap-2 rounded-xl border p-3 text-left text-xs font-extrabold leading-tight transition-all active:scale-[0.97]',
                  on
                    ? 'border-brand bg-gradient-to-br from-[#1478b8] to-brand text-white shadow-[0_8px_20px_rgba(20,120,184,0.28)]'
                    : 'border-border bg-surface-2/60 text-ink-2 active:border-brand/40 active:bg-brand-soft/40',
                )}
              >
                <span className={cn(
                  'grid h-9 w-9 shrink-0 place-items-center rounded-xl',
                  on ? 'bg-white/20 text-white ring-1 ring-white/25' : 'bg-brand-soft text-brand',
                )}>
                  <Icon className="h-5 w-5" strokeWidth={2.1} />
                </span>
                <span className="max-w-full break-words">{tp}</span>
                {on && (
                  <span className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full bg-white text-brand shadow-sm">
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </Popover>
    </>
  );
}

/** Almacenes: una columna en el teléfono — en `grid-cols-3` "Depósito Luque
 *  Sanber" a 11px se partía en tres líneas dentro de una columna de ~105px. */
function DepositoButtons({ value, onChange, opciones = DEPOSITOS }: { value: string; onChange: (v: string) => void; opciones?: readonly string[] }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  function pick(v: string) {
    if (v !== value) onChange(v);
    const el = refs.current[v];
    if (!el || reduceMotion()) return;
    gsap.fromTo(el, { scale: 0.96 }, { scale: 1, duration: 0.28, ease: 'back.out(3)' });
    const ic = el.querySelector('svg');
    if (ic) gsap.fromTo(ic, { scale: 0.6 }, { scale: 1, duration: 0.34, ease: 'back.out(4)' });
  }

  return (
    <div className="flex gap-1 rounded-xl border border-border bg-surface p-1" role="radiogroup" aria-label="Almacén">
      {opciones.map((d) => {
        const on = d === value;
        const Icon = DEP_ICON[d] ?? Tag;
        return (
          <button
            key={d}
            type="button"
            ref={(n) => { refs.current[d] = n; }}
            onClick={() => pick(d)}
            role="radio"
            aria-checked={on}
            title={d}
            className={cn(
              'flex min-h-[38px] min-w-0 flex-auto select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-xs font-bold transition-colors duration-150 active:scale-[0.97]',
              on ? 'bg-gradient-to-br from-[#1478b8] to-brand text-white shadow-sm' : 'text-ink-2 hover:bg-surface-2',
            )}
          >
            <Icon className={cn('h-3.5 w-3.5 shrink-0', on ? 'text-white' : 'text-brand')} strokeWidth={2.2} />
            <span className="truncate">{DEP_CORTO[d] ?? d}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Sectores de Fábrica en cuadrícula de dos columnas (el último ocupa las dos). */
function SectorButtons({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1" role="radiogroup" aria-label="Sector de Fábrica">
      {SECTORES_FABRICA.map((x, i) => {
        const on = x === value;
        const Icon = SECTOR_ICON[x] ?? Tag;
        return (
          <button
            key={x}
            type="button"
            onClick={() => onChange(x)}
            role="radio"
            aria-checked={on}
            className={cn(
              'flex min-h-[40px] min-w-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-xs font-bold transition-colors duration-150 active:scale-[0.97]',
              i === SECTORES_FABRICA.length - 1 && SECTORES_FABRICA.length % 2 === 1 && 'col-span-2',
              on ? 'bg-gradient-to-br from-[#1478b8] to-brand text-white shadow-sm' : 'text-ink-2 hover:bg-surface-2',
            )}
          >
            <Icon className={cn('h-3.5 w-3.5 shrink-0', on ? 'text-white' : 'text-brand')} strokeWidth={2.2} />
            <span className="truncate">{x}</span>
          </button>
        );
      })}
    </div>
  );
}

function InfoDato({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-xl border border-border bg-surface px-3 py-2.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand"><Icon className="h-4 w-4" strokeWidth={2.2} /></span>
      <span className="min-w-0">
        <span className="block text-[10px] font-bold uppercase tracking-wide text-ink-3">{label}</span>
        <span className="block truncate text-xs font-extrabold text-ink" title={value}>{value}</span>
      </span>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="block min-w-0">
      <span className="mb-1.5 block text-xs font-semibold text-ink-2">{label}</span>
      {children}
    </div>
  );
}
