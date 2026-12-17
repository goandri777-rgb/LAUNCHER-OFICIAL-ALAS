import { useMemo, useState } from 'react';
import { Upload, AlertTriangle, CheckCircle2, FileSpreadsheet } from 'lucide-react';
import { useStore, useUser } from '../data/store';
import { applyInventory, applySales, autoMap, FIELDS, parseFile, type InvMode, type Kind, type Mapping, type Row, type InvResult, type SalesResult } from '../data/importers';
import { can } from '../domain/calc';
import type { WarehouseId } from '../domain/types';
import { Btn, Field, Modal, Seg, Table, inputCls, n0, td, tdr, whName, fdate, Pill } from '../ui/kit';

export function ImportWizard({ kind, onClose }: { kind: Kind; onClose: () => void }) {
  const ds = useStore(s => s.ds); const commit = useStore(s => s.commit); const u = useUser();
  const [file, setFile] = useState<{ name: string; headers: string[]; rows: Row[] } | null>(null);
  const [map, setMap] = useState<Mapping>({}); const [step, setStep] = useState(1); const [err, setErr] = useState('');
  const [mode, setMode] = useState<InvMode>('actualizacion'); const [wh, setWh] = useState<WarehouseId | ''>('');
  const [okInicial, setOkInicial] = useState(false);

  const load = async (f: File) => {
    setErr('');
    try { const r = await parseFile(f); if (!r.rows.length) throw new Error('El archivo no tiene filas.'); setFile({ name: f.name, ...r }); setMap(autoMap(r.headers, kind)); setStep(2); }
    catch (e) { setErr('No se pudo leer el archivo: ' + (e as Error).message); }
  };
  const missing = FIELDS[kind].filter(f => f.req && !map[f.k]).map(f => f.l);
  const result = useMemo<InvResult | SalesResult | null>(() => {
    if (step < 3 || !file) return null;
    return kind === 'inventario' ? applyInventory(ds, file.rows, map, { mode, defaultWarehouse: wh || null, fileName: file.name }) : applySales(ds, file.rows, map, { fileName: file.name, defaultWarehouse: wh || null });
  }, [step, file, kind, ds, map, mode, wh]);
  const inv = kind === 'inventario' ? (result as InvResult | null) : null; const sal = kind === 'ventas' ? (result as SalesResult | null) : null;
  const whsTouched = inv ? [...new Set(inv.diffs.map(d => d.warehouseId))] : wh ? [wh] : [];
  const allowed = can(u, 'importar') && whsTouched.every(w => can(u, 'importar', w));
  const blocking = inv ? inv.errors.some(e => e.row === 0) : false;

  return (
    <Modal wide title={kind === 'inventario' ? 'Importar inventario' : 'Importar historial de ventas'} sub={`Paso ${step} de 3 · XLSX o CSV · ${ds.mode === 'demo' ? 'se guarda en el modo DEMO' : 'se guarda en DATOS REALES'}`} onClose={onClose}
      footer={<>
        {step > 1 && <Btn onClick={() => setStep(step - 1)}>Atrás</Btn>}
        {step === 2 && <Btn kind="primary" disabled={!!missing.length} onClick={() => setStep(3)}>Ver vista previa</Btn>}
        {step === 3 && <Btn kind="primary" disabled={!result || !allowed || blocking || (mode === 'inicial' && kind === 'inventario' && !okInicial) || (sal ? sal.docsNew === 0 : false)}
          onClick={() => { if (result && commit(() => result.ds, kind === 'inventario' ? 'Inventario importado' : 'Ventas importadas')) onClose(); }}>Confirmar importación</Btn>}
      </>}>
      {step === 1 && <div>
        <label className="flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-brand-200 bg-brand-50/50 px-6 py-12 text-center hover:bg-brand-50">
          <FileSpreadsheet size={36} className="text-brand-500" />
          <span className="text-[15px] font-bold text-ink-900">Elegí un archivo Excel o CSV</span>
          <span className="max-w-lg text-[12.5px] text-ink-500">{kind === 'inventario' ? 'Columnas: código, descripción, cantidad, unidad, depósito, sector, ubicación, costo unitario, precio de venta, observaciones.' : 'Columnas: fecha, Nº de documento, código, descripción, cantidad, unidad, precio unitario, descuento, importe neto, costo de venta, depósito/sucursal, estado.'} No hace falta que se llamen exactamente así: en el paso siguiente elegís qué columna es cada dato.</span>
          <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={e => e.target.files?.[0] && load(e.target.files[0])} />
          <span className="rounded-xl bg-brand-600 px-4 py-2 text-[13px] font-bold text-white"><Upload size={14} className="mr-1 inline" />Seleccionar archivo</span>
        </label>
        {err && <p className="mt-3 text-[13px] font-semibold text-red-600">{err}</p>}
        <p className="mt-3 text-[11.5px] text-ink-500">Los archivos externos pueden traer datos o fórmulas inesperadas: el sistema solo lee valores y muestra una vista previa antes de guardar.</p>
      </div>}

      {step === 2 && file && <div className="space-y-4">
        <div className="rounded-xl bg-ink-50 px-3 py-2 text-[12.5px] text-ink-700"><b>{file.name}</b> · {n0(file.rows.length)} filas · {file.headers.length} columnas</div>
        <div className="grid grid-cols-3 gap-3 max-md:grid-cols-1">
          {FIELDS[kind].map(f => <Field key={f.k} label={f.l + (f.req ? ' *' : '')}>
            <select value={map[f.k] ?? ''} onChange={e => setMap({ ...map, [f.k]: e.target.value || null })} className={inputCls + (f.req && !map[f.k] ? ' ring-red-300' : '')}>
              <option value="">— no está en el archivo —</option>{file.headers.map(h => <option key={h} value={h}>{h}</option>)}
            </select>
          </Field>)}
        </div>
        {missing.length > 0 && <p className="text-[12.5px] font-semibold text-red-600">Falta elegir: {missing.join(', ')}</p>}
        <div className="grid grid-cols-2 gap-3 max-md:grid-cols-1">
          {kind === 'inventario' && <Field label="Tipo de carga"><Seg value={mode} onChange={setMode} options={[{ id: 'inicial', label: 'Carga inicial' }, { id: 'actualizacion', label: 'Actualización' }, { id: 'ajuste', label: 'Ajuste (+/−)' }]} /></Field>}
          <Field label="Depósito si el archivo no lo indica" hint={kind === 'ventas' ? 'Si no se indica, las ventas solo cuentan en el consolidado ALAS.' : 'Las filas sin depósito reconocible se rechazan si no elegís uno.'}>
            <select value={wh} onChange={e => setWh(e.target.value as WarehouseId | '')} className={inputCls}><option value="">— ninguno —</option><option value="CEN">Depósito Central</option><option value="LSB">Depósito Luque-Sanber</option></select>
          </Field>
        </div>
        {kind === 'inventario' && <p className="text-[12px] text-ink-500">{mode === 'inicial' ? 'Carga inicial: REEMPLAZA todo el stock de los depósitos incluidos en el archivo.' : mode === 'actualizacion' ? 'Actualización: reemplaza el stock de los productos que vienen en el archivo; el resto queda igual.' : 'Ajuste: suma o resta las cantidades del archivo al stock actual.'}</p>}
        <div className="overflow-x-auto rounded-xl ring-1 ring-ink-200"><table className="w-full text-[11.5px]"><thead className="bg-ink-50"><tr>{file.headers.map(h => <th key={h} className="whitespace-nowrap px-2 py-1.5 text-left font-bold text-ink-700">{h}</th>)}</tr></thead>
          <tbody>{file.rows.slice(0, 5).map((r, i) => <tr key={i} className="border-t border-ink-100">{file.headers.map(h => <td key={h} className="whitespace-nowrap px-2 py-1 text-ink-700">{String(r[h] ?? '')}</td>)}</tr>)}</tbody></table></div>
      </div>}

      {step === 3 && result && <div className="space-y-4">
        {!allowed && <Banner tone="red">Tu perfil no tiene permiso para importar en {whsTouched.map(whName).join(' y ')}.</Banner>}
        {inv && <>
          <div className="grid grid-cols-4 gap-2 max-md:grid-cols-2">
            <Stat l="Filas válidas" v={n0(inv.applied)} /><Stat l="Productos nuevos" v={n0(inv.created)} /><Stat l="Saldos que cambian" v={n0(inv.diffs.filter(d => d.before !== d.after).length)} /><Stat l="Duplicados (sumados)" v={n0(inv.duplicates)} />
          </div>
          {mode === 'inicial' && <label className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] font-semibold text-amber-800 ring-1 ring-amber-200"><input type="checkbox" checked={okInicial} onChange={e => setOkInicial(e.target.checked)} />Entiendo que se reemplaza todo el stock de {whsTouched.map(whName).join(' y ')}.</label>}
          <Issues errors={inv.errors} warnings={inv.warnings} />
          <Table dense head={['Código', 'Descripción', 'Depósito', 'Ubicación', 'Antes', 'Después', 'Cambio']}>
            {inv.diffs.slice(0, 200).map((d, i) => <tr key={i}><td className={td + ' font-mono text-brand-700'}>{d.code}{d.isNew && <Pill tone="green">nuevo</Pill>}</td><td className={td}>{d.description}</td><td className={td}>{whName(d.warehouseId)}</td><td className={td + ' text-ink-500'}>{d.location}</td><td className={tdr}>{n0(d.before)}</td><td className={tdr + ' font-bold'}>{n0(d.after)}</td><td className={tdr + (d.after - d.before > 0 ? ' text-emerald-600' : d.after - d.before < 0 ? ' text-red-600' : ' text-ink-400')}>{d.after - d.before > 0 ? '+' : ''}{n0(d.after - d.before)}</td></tr>)}
          </Table>
        </>}
        {sal && <>
          <div className="grid grid-cols-4 gap-2 max-md:grid-cols-2">
            <Stat l="Documentos nuevos" v={n0(sal.docsNew)} /><Stat l="Líneas" v={n0(sal.lines)} /><Stat l="Documentos duplicados (omitidos)" v={n0(sal.docsDuplicated)} /><Stat l="Códigos desconocidos" v={n0(sal.unknownCodes.length)} />
          </div>
          {sal.from && <p className="text-[12.5px] text-ink-700">Período del archivo: <b>{fdate(sal.from)}</b> a <b>{fdate(sal.to!)}</b>. Los documentos anulados se guardan pero no cuentan; las devoluciones restan.</p>}
          {sal.unknownCodes.length > 0 && <Banner tone="amber">Códigos que no están en el catálogo: {sal.unknownCodes.slice(0, 30).join(', ')}{sal.unknownCodes.length > 30 ? '…' : ''}. Cargalos con un inventario para incluirlos en los análisis.</Banner>}
          {sal.docsNew === 0 && <Banner tone="amber">No hay documentos nuevos para importar.</Banner>}
          <Issues errors={sal.errors} warnings={sal.warnings} />
        </>}
      </div>}
    </Modal>
  );
}
const Stat = ({ l, v }: { l: string; v: string }) => <div className="rounded-xl bg-ink-50 p-3 ring-1 ring-ink-100"><div className="text-[11px] font-semibold text-ink-500">{l}</div><div className="text-lg font-extrabold text-ink-900">{v}</div></div>;
export const Banner = ({ tone, children }: { tone: 'red' | 'amber' | 'green'; children: React.ReactNode }) => <div className={`flex items-start gap-2 rounded-xl px-3 py-2 text-[12.5px] font-semibold ring-1 ${tone === 'red' ? 'bg-red-50 text-red-700 ring-red-200' : tone === 'amber' ? 'bg-amber-50 text-amber-800 ring-amber-200' : 'bg-emerald-50 text-emerald-700 ring-emerald-200'}`}>{tone === 'green' ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0" />}<span>{children}</span></div>;
function Issues({ errors, warnings }: { errors: { row: number; msg: string }[]; warnings: { row: number; msg: string }[] }) {
  if (!errors.length && !warnings.length) return <Banner tone="green">Sin errores ni advertencias.</Banner>;
  return <div className="grid grid-cols-2 gap-3 max-md:grid-cols-1">
    <div className="max-h-44 overflow-y-auto rounded-xl bg-red-50/60 p-3 ring-1 ring-red-100"><div className="mb-1 text-[12px] font-bold text-red-700">{errors.length} errores (filas que no se cargan)</div>{errors.slice(0, 100).map((e, i) => <div key={i} className="text-[11.5px] text-red-800">{e.row ? `Fila ${e.row}: ` : ''}{e.msg}</div>)}</div>
    <div className="max-h-44 overflow-y-auto rounded-xl bg-amber-50/60 p-3 ring-1 ring-amber-100"><div className="mb-1 text-[12px] font-bold text-amber-800">{warnings.length} advertencias</div>{warnings.slice(0, 100).map((e, i) => <div key={i} className="text-[11.5px] text-amber-900">{e.row ? `Fila ${e.row}: ` : ''}{e.msg}</div>)}</div>
  </div>;
}
