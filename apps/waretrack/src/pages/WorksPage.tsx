import { useState } from 'react';
import { Plus, Download } from 'lucide-react';
import { useStore, useUser } from '../data/store';
import { saveWork, uid, withAudit } from '../domain/ops';
import { can, iso } from '../domain/calc';
import type { WorkOrder, WorkStatus, WarehouseId, Employee, Truck, Forklift } from '../domain/types';
import { WORK_CATEGORIES, WORK_STATUS } from '../domain/types';
import { exportXlsx } from '../data/importers';
import { Btn, Card, Field, Modal, Pill, Table, inputCls, td, whName, fdate, Empty, Seg } from '../ui/kit';
import { PageHead } from '../ui/Shell';

const COLS: WorkStatus[] = ['pendiente', 'asignado', 'proceso', 'finalizado'];
const PR = { baja: 'slate', media: 'brand', alta: 'amber', urgente: 'red' } as const;

export function WorksPage() {
  const ds = useStore(s => s.ds); const scope = useStore(s => s.scope); const u = useUser();
  const [edit, setEdit] = useState<Partial<WorkOrder> | null>(null); const [day, setDay] = useState<'hoy' | 'todos'>('todos');
  const list = ds.works.filter(w => (scope === 'ALL' || w.warehouseId === scope) && (day === 'todos' || w.date === iso(new Date())));
  const emp = (id: string | null) => ds.employees.find(e => e.id === id)?.name ?? '—';
  const exp = () => exportXlsx('trabajos.xlsx', [{ name: 'Trabajos', rows: list.map(w => ({ Número: w.number, Fecha: w.date, Depósito: whName(w.warehouseId), Categoría: w.category, Descripción: w.description, Sector: ds.zones.find(z => z.id === w.zoneId)?.name ?? '', Responsable: emp(w.responsibleId), Personal: w.assignedIds.map(emp).join(', '), Prioridad: w.priority, Inicio: w.start ?? '', Fin: w.end ?? '', Estado: WORK_STATUS[w.status], Observaciones: w.notes })) }]);
  return (
    <div className="space-y-4 p-5">
      <PageHead title="Trabajos operativos" sub={`Recepción, control, reposición, ordenamiento, mantenimiento, limpieza, basura y más · ${whName(scope)}`}
        right={<><Btn onClick={exp}><Download size={15} />Exportar</Btn>{can(u, 'trabajos') && <Btn kind="primary" onClick={() => setEdit({ warehouseId: scope === 'ALL' ? 'CEN' : scope, date: iso(new Date()), status: 'pendiente', priority: 'media', category: WORK_CATEGORIES[0], assignedIds: [], description: '', notes: '', zoneId: null, responsibleId: null, start: null, end: null })}><Plus size={15} />Nuevo trabajo</Btn>}</>} />
      <Seg value={day} onChange={setDay} options={[{ id: 'todos', label: 'Todos' }, { id: 'hoy', label: 'Solo hoy' }]} />
      <div className="grid grid-cols-4 gap-3 max-xl:grid-cols-2 max-md:grid-cols-1">
        {COLS.map(c => { const ws = list.filter(w => w.status === c); return (
          <div key={c} className="rounded-2xl bg-ink-50 p-2.5 ring-1 ring-ink-200/70">
            <div className="flex items-center justify-between px-1.5 py-1 text-[13px] font-bold text-ink-900">{WORK_STATUS[c]}<span className="rounded-full bg-white px-2 text-[11px] text-ink-500 ring-1 ring-ink-200">{ws.length}</span></div>
            <div className="mt-1.5 space-y-2">{ws.map(w => (
              <button key={w.id} onClick={() => setEdit(w)} className="block w-full rounded-xl bg-white p-3 text-left shadow-sm ring-1 ring-ink-200 hover:ring-brand-200">
                <div className="flex items-center justify-between gap-2"><span className="text-[11px] font-bold text-brand-700">{w.number}</span><Pill tone={PR[w.priority]}>{w.priority}</Pill></div>
                <div className="mt-1 text-[13px] font-bold text-ink-900">{w.category}</div>
                <div className="text-[12px] text-ink-600">{w.description}</div>
                <div className="mt-1.5 text-[11px] text-ink-500">{whName(w.warehouseId)} · {ds.zones.find(z => z.id === w.zoneId)?.name ?? 'sin sector'} · {fdate(w.date)}</div>
                <div className="text-[11px] text-ink-500">Resp.: {emp(w.responsibleId)}{w.assignedIds.length ? ` · ${w.assignedIds.length} asignados` : ''}{w.start ? ` · ${w.start}${w.end ? '–' + w.end : ''}` : ''}</div>
              </button>))}
              {!ws.length && <div className="px-2 py-4 text-center text-[11.5px] text-ink-400">Sin trabajos</div>}
            </div>
          </div>); })}
      </div>
      {list.some(w => w.status === 'cancelado') && <Card title="Cancelados" pad={false}><Table dense head={['Número', 'Categoría', 'Descripción', 'Depósito']}>{list.filter(w => w.status === 'cancelado').map(w => <tr key={w.id}><td className={td}>{w.number}</td><td className={td}>{w.category}</td><td className={td}>{w.description}</td><td className={td}>{whName(w.warehouseId)}</td></tr>)}</Table></Card>}
      {edit && <WorkForm w={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function WorkForm({ w, onClose }: { w: Partial<WorkOrder>; onClose: () => void }) {
  const ds = useStore(s => s.ds); const commit = useStore(s => s.commit); const u = useUser();
  const [f, setF] = useState<Partial<WorkOrder>>(w); const up = (p: Partial<WorkOrder>) => setF({ ...f, ...p });
  const emps = ds.employees.filter(e => e.warehouseId === f.warehouseId && e.status === 'activo');
  const ok = can(u, 'trabajos', f.warehouseId as WarehouseId);
  return (
    <Modal wide title={w.id ? `Trabajo ${w.number}` : 'Nuevo trabajo'} onClose={onClose}
      footer={<Btn kind="primary" disabled={!ok} onClick={() => { if (commit(d => saveWork(d, f as WorkOrder), 'Trabajo guardado')) onClose(); }}>Guardar</Btn>}>
      <div className="grid grid-cols-3 gap-3 max-md:grid-cols-1">
        <Field label="Depósito"><select value={f.warehouseId} onChange={e => up({ warehouseId: e.target.value as WarehouseId, zoneId: null, assignedIds: [], responsibleId: null })} className={inputCls}><option value="CEN">Depósito Central</option><option value="LSB">Depósito Luque-Sanber</option></select></Field>
        <Field label="Categoría"><select value={f.category} onChange={e => up({ category: e.target.value })} className={inputCls}>{WORK_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Sector (escena 3D)"><select value={f.zoneId ?? ''} onChange={e => up({ zoneId: e.target.value || null })} className={inputCls}><option value="">— sin sector —</option>{ds.zones.filter(z => z.warehouseId === f.warehouseId).map(z => <option key={z.id} value={z.id}>{z.name}</option>)}</select></Field>
        <div className="col-span-3 max-md:col-span-1"><Field label="Descripción"><input value={f.description} onChange={e => up({ description: e.target.value })} className={inputCls} /></Field></div>
        <Field label="Fecha"><input type="date" value={f.date} onChange={e => up({ date: e.target.value })} className={inputCls} /></Field>
        <Field label="Prioridad"><select value={f.priority} onChange={e => up({ priority: e.target.value as WorkOrder['priority'] })} className={inputCls}>{['baja', 'media', 'alta', 'urgente'].map(p => <option key={p}>{p}</option>)}</select></Field>
        <Field label="Estado"><select value={f.status} onChange={e => { const s = e.target.value as WorkStatus; const now = new Date().toTimeString().slice(0, 5); up({ status: s, start: s === 'proceso' && !f.start ? now : f.start, end: s === 'finalizado' && !f.end ? now : f.end }); }} className={inputCls}>{Object.entries(WORK_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Hora de inicio"><input type="time" value={f.start ?? ''} onChange={e => up({ start: e.target.value || null })} className={inputCls} /></Field>
        <Field label="Hora de finalización"><input type="time" value={f.end ?? ''} onChange={e => up({ end: e.target.value || null })} className={inputCls} /></Field>
        <Field label="Responsable"><select value={f.responsibleId ?? ''} onChange={e => up({ responsibleId: e.target.value || null })} className={inputCls}><option value="">— elegir —</option>{emps.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
        <div className="col-span-3 max-md:col-span-1"><Field label="Personal asignado">
          <div className="flex flex-wrap gap-1.5">{emps.map(e => { const on = f.assignedIds?.includes(e.id); return <button key={e.id} type="button" onClick={() => up({ assignedIds: on ? f.assignedIds!.filter(x => x !== e.id) : [...(f.assignedIds ?? []), e.id], status: f.status === 'pendiente' && !on ? 'asignado' : f.status })} className={`rounded-full px-3 py-1 text-[12px] font-semibold ring-1 ${on ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-ink-700 ring-ink-200'}`}>{e.name}</button>; })}{!emps.length && <span className="text-[12px] text-ink-400">No hay personal activo cargado en este depósito.</span>}</div>
        </Field></div>
        <div className="col-span-3 max-md:col-span-1"><Field label="Observaciones"><textarea value={f.notes} onChange={e => up({ notes: e.target.value })} className={inputCls} rows={2} /></Field></div>
      </div>
      <p className="mt-3 text-[11.5px] text-ink-500">Fotografías: preparado en el esquema (adjuntos en Supabase Storage); se habilita al conectar Supabase.</p>
    </Modal>
  );
}

/* ───────── Personal, camiones y autoelevadores ───────── */
export function ResourcesPage() {
  const ds = useStore(s => s.ds); const commit = useStore(s => s.commit); const u = useUser(); const [tab, setTab] = useState<'emp' | 'trk' | 'fl'>('emp');
  const [e, setE] = useState<Partial<Employee> | null>(null); const [t, setT] = useState<Partial<Truck> | null>(null); const [fl, setFl] = useState<Partial<Forklift> | null>(null);
  const editable = can(u, 'editar_inventario');
  const saveList = <K extends 'employees' | 'trucks' | 'forklifts'>(k: K, item: Dataset_[K][number], label: string) => commit(d => {
    const arr = d[k] as Dataset_[K]; const exists = arr.some(x => x.id === item.id);
    return withAudit({ ...d, [k]: exists ? arr.map(x => (x.id === item.id ? item : x)) : [...arr, item] }, exists ? 'editar' : 'crear', label, (item as { name?: string; plate?: string; code?: string }).name ?? (item as { plate?: string }).plate ?? (item as { code?: string }).code ?? '');
  }, 'Guardado');
  return (
    <div className="space-y-4 p-5">
      <PageHead title="Personal y equipos" sub="Registros simples para asignar recursos a trabajos y traslados. Sin telemetría ni GPS: los estados son los registrados."
        right={editable && <Btn kind="primary" onClick={() => (tab === 'emp' ? setE({ warehouseId: 'CEN', status: 'activo', team: '', role: '' }) : tab === 'trk' ? setT({ warehouseId: 'CEN', status: 'disponible', dock: null, operation: '' }) : setFl({ warehouseId: 'CEN', status: 'operativo', zoneId: null, responsibleId: null, activity: '' }))}><Plus size={15} />Agregar</Btn>} />
      <Seg value={tab} onChange={setTab} options={[{ id: 'emp', label: `Personal (${ds.employees.length})` }, { id: 'trk', label: `Camiones (${ds.trucks.length})` }, { id: 'fl', label: `Autoelevadores (${ds.forklifts.length})` }]} />
      <Card pad={false}>
        {tab === 'emp' && (ds.employees.length ? <Table head={['Nombre', 'Cargo', 'Depósito', 'Equipo', 'Estado', 'Trabajos activos']}>{ds.employees.map(x => <tr key={x.id} className="cursor-pointer hover:bg-ink-50" onClick={() => editable && setE(x)}><td className={td + ' font-semibold'}>{x.name}</td><td className={td}>{x.role}</td><td className={td}>{whName(x.warehouseId)}</td><td className={td}>{x.team}</td><td className={td}><Pill tone={x.status === 'activo' ? 'green' : 'amber'}>{x.status}</Pill></td><td className={td}>{ds.works.filter(w => (w.assignedIds.includes(x.id) || w.responsibleId === x.id) && ['asignado', 'proceso'].includes(w.status)).length}</td></tr>)}</Table> : <div className="p-5"><Empty title="Sin personal cargado" /></div>)}
        {tab === 'trk' && (ds.trucks.length ? <Table head={['Identificación', 'Transportista', 'Chofer', 'Depósito', 'Muelle', 'Estado', 'Operación']}>{ds.trucks.map(x => <tr key={x.id} className="cursor-pointer hover:bg-ink-50" onClick={() => editable && setT(x)}><td className={td + ' font-mono font-bold text-brand-700'}>{x.plate}</td><td className={td}>{x.carrier}</td><td className={td}>{x.driver}</td><td className={td}>{whName(x.warehouseId)}</td><td className={td}>{x.dock ?? '—'}</td><td className={td}><Pill tone={x.status === 'en_muelle' ? 'green' : x.status === 'en_ruta' ? 'brand' : 'slate'}>{x.status.replace('_', ' ')}</Pill></td><td className={td}>{x.operation}</td></tr>)}</Table> : <div className="p-5"><Empty title="Sin camiones cargados" /></div>)}
        {tab === 'fl' && (ds.forklifts.length ? <Table head={['Identificación', 'Responsable', 'Depósito', 'Sector', 'Estado', 'Actividad actual']}>{ds.forklifts.map(x => <tr key={x.id} className="cursor-pointer hover:bg-ink-50" onClick={() => editable && setFl(x)}><td className={td + ' font-bold'}>{x.code}</td><td className={td}>{ds.employees.find(e2 => e2.id === x.responsibleId)?.name ?? '—'}</td><td className={td}>{whName(x.warehouseId)}</td><td className={td}>{ds.zones.find(z => z.id === x.zoneId)?.name ?? '—'}</td><td className={td}><Pill tone={x.status === 'en_uso' ? 'brand' : x.status === 'mantenimiento' ? 'amber' : 'green'}>{x.status.replace('_', ' ')}</Pill></td><td className={td}>{x.activity}</td></tr>)}</Table> : <div className="p-5"><Empty title="Sin autoelevadores cargados" /></div>)}
      </Card>
      {e && <Modal title={e.id ? 'Editar persona' : 'Nueva persona'} onClose={() => setE(null)} footer={<Btn kind="primary" disabled={!e.name?.trim()} onClick={() => { if (saveList('employees', { id: e.id ?? uid('emp'), name: e.name!.trim(), role: e.role ?? '', warehouseId: e.warehouseId as WarehouseId, team: e.team ?? '', status: e.status as Employee['status'] }, 'personal')) setE(null); }}>Guardar</Btn>}>
        <div className="grid grid-cols-2 gap-3"><Field label="Nombre"><input value={e.name ?? ''} onChange={x => setE({ ...e, name: x.target.value })} className={inputCls} /></Field><Field label="Cargo"><input value={e.role ?? ''} onChange={x => setE({ ...e, role: x.target.value })} className={inputCls} /></Field>
          <Field label="Depósito habitual"><WhSel v={e.warehouseId} on={v => setE({ ...e, warehouseId: v })} /></Field><Field label="Equipo"><input value={e.team ?? ''} onChange={x => setE({ ...e, team: x.target.value })} className={inputCls} /></Field>
          <Field label="Estado"><select value={e.status} onChange={x => setE({ ...e, status: x.target.value as Employee['status'] })} className={inputCls}><option value="activo">Activo</option><option value="licencia">Licencia</option><option value="inactivo">Inactivo</option></select></Field></div>
      </Modal>}
      {t && <Modal title={t.id ? 'Editar camión' : 'Nuevo camión'} onClose={() => setT(null)} footer={<Btn kind="primary" disabled={!t.plate?.trim()} onClick={() => { if (saveList('trucks', { id: t.id ?? uid('trk'), plate: t.plate!.trim().toUpperCase(), carrier: t.carrier ?? '', driver: t.driver ?? '', status: t.status as Truck['status'], warehouseId: t.warehouseId as WarehouseId, dock: t.status === 'en_muelle' ? t.dock ?? 1 : null, operation: t.operation ?? '' }, 'camión')) setT(null); }}>Guardar</Btn>}>
        <div className="grid grid-cols-2 gap-3"><Field label="Identificación / chapa"><input value={t.plate ?? ''} onChange={x => setT({ ...t, plate: x.target.value })} className={inputCls} /></Field><Field label="Transportista"><input value={t.carrier ?? ''} onChange={x => setT({ ...t, carrier: x.target.value })} className={inputCls} /></Field>
          <Field label="Chofer"><input value={t.driver ?? ''} onChange={x => setT({ ...t, driver: x.target.value })} className={inputCls} /></Field><Field label="Depósito"><WhSel v={t.warehouseId} on={v => setT({ ...t, warehouseId: v })} /></Field>
          <Field label="Estado"><select value={t.status} onChange={x => setT({ ...t, status: x.target.value as Truck['status'] })} className={inputCls}><option value="disponible">Disponible</option><option value="en_muelle">En muelle</option><option value="en_ruta">En ruta</option><option value="mantenimiento">Mantenimiento</option></select></Field>
          {t.status === 'en_muelle' && <Field label="Muelle"><input type="number" min={1} max={ds.warehouses.find(w => w.id === t.warehouseId)?.layout.docks} value={t.dock ?? 1} onChange={x => setT({ ...t, dock: +x.target.value })} className={inputCls} /></Field>}
          <Field label="Operación asociada"><input value={t.operation ?? ''} onChange={x => setT({ ...t, operation: x.target.value })} className={inputCls} /></Field></div>
      </Modal>}
      {fl && <Modal title={fl.id ? 'Editar autoelevador' : 'Nuevo autoelevador'} onClose={() => setFl(null)} footer={<Btn kind="primary" disabled={!fl.code?.trim()} onClick={() => { if (saveList('forklifts', { id: fl.id ?? uid('fl'), code: fl.code!.trim(), responsibleId: fl.responsibleId ?? null, status: fl.status as Forklift['status'], warehouseId: fl.warehouseId as WarehouseId, zoneId: fl.zoneId ?? null, activity: fl.activity ?? '' }, 'autoelevador')) setFl(null); }}>Guardar</Btn>}>
        <div className="grid grid-cols-2 gap-3"><Field label="Identificación"><input value={fl.code ?? ''} onChange={x => setFl({ ...fl, code: x.target.value })} className={inputCls} /></Field><Field label="Depósito"><WhSel v={fl.warehouseId} on={v => setFl({ ...fl, warehouseId: v, zoneId: null })} /></Field>
          <Field label="Responsable"><select value={fl.responsibleId ?? ''} onChange={x => setFl({ ...fl, responsibleId: x.target.value || null })} className={inputCls}><option value="">—</option>{ds.employees.filter(x => x.warehouseId === fl.warehouseId).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          <Field label="Sector"><select value={fl.zoneId ?? ''} onChange={x => setFl({ ...fl, zoneId: x.target.value || null })} className={inputCls}><option value="">—</option>{ds.zones.filter(z => z.warehouseId === fl.warehouseId).map(z => <option key={z.id} value={z.id}>{z.name}</option>)}</select></Field>
          <Field label="Estado"><select value={fl.status} onChange={x => setFl({ ...fl, status: x.target.value as Forklift['status'] })} className={inputCls}><option value="operativo">Operativo</option><option value="en_uso">En uso</option><option value="mantenimiento">Mantenimiento</option></select></Field>
          <Field label="Actividad actual"><input value={fl.activity ?? ''} onChange={x => setFl({ ...fl, activity: x.target.value })} className={inputCls} /></Field></div>
      </Modal>}
    </div>
  );
}
type Dataset_ = import('../domain/types').Dataset;
const WhSel = ({ v, on }: { v?: WarehouseId; on: (v: WarehouseId) => void }) => <select value={v} onChange={e => on(e.target.value as WarehouseId)} className={inputCls}><option value="CEN">Depósito Central</option><option value="LSB">Depósito Luque-Sanber</option></select>;
