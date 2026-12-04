import { useState } from 'react';
import { Download, Printer, FileText } from 'lucide-react';
import { useStore, usePeriod } from '../data/store';
import { useOverview, useTransferRecs } from '../data/hooks';
import { STATUS_META, stockOf } from '../domain/calc';
import { exportXlsx } from '../data/importers';
import { TRANSFER_STATUS, WORK_STATUS } from '../domain/types';
import { Btn, Card, Modal, cov, gs, n0, n1, n2, pct, whName, fdate, fdt } from '../ui/kit';
import { FilterBar, PageHead } from '../ui/Shell';

export function ReportsPage() {
  const ds = useStore(s => s.ds); const scope = useStore(s => s.scope); const period = usePeriod();
  const ov = useOverview(); const cen = useOverview('CEN'); const lsb = useOverview('LSB'); const recs = useTransferRecs();
  const [exec, setExec] = useState(false);
  const P = (id: string) => ds.products.find(p => p.id === id)!; const E = (id: string | null) => ds.employees.find(e => e.id === id)?.name ?? '';
  const tag = `${whName(scope)}_${period.from}_${period.to}`;
  const row = (a: (typeof ov.analyses)[number]) => ({ Código: P(a.productId).code, Descripción: P(a.productId).description, 'Stock físico': a.stock.onHand, Disponible: a.stock.available, 'Costo u.': a.cost ?? 'NO VALORIZADO', 'Valor a costo': a.value ?? 'NO VALORIZADO', 'Unidades vendidas netas': a.sales.units, 'Ventas netas ₲': a.sales.net, 'Prom. diario u.': +a.daily.toFixed(2), 'Cobertura (días)': typeof a.coverage === 'number' ? +a.coverage.toFixed(1) : a.coverage, 'Sobrestock u.': a.overUnits ?? 'SIN DATOS', 'Sobrestock ₲': a.overValue ?? '', Estado: STATUS_META[a.status].label, Recomendación: a.actions.join(' · ') });
  const R: { g: string; items: { t: string; d: string; run: () => void }[] }[] = [
    { g: 'Inventario', items: [
      { t: 'Stock actual', d: 'Existencias por depósito, reservado, bloqueado y disponible', run: () => exportXlsx(`stock_${tag}.xlsx`, [{ name: 'Stock', rows: ds.products.map(p => { const c = stockOf(ds.balances, p.id, 'CEN'), l = stockOf(ds.balances, p.id, 'LSB'); return { Código: p.code, Descripción: p.description, Central: c.onHand, 'Luque-Sanber': l.onHand, Consolidado: c.onHand + l.onHand, Reservado: c.reserved + l.reserved, Bloqueado: c.blocked + l.blocked, Disponible: c.available + l.available }; }) }]) },
      { t: 'Valor de inventario', d: 'A costo y a precio de venta, con productos no valorizados', run: () => exportXlsx(`valor_inventario_${tag}.xlsx`, [{ name: 'Valor', rows: ov.analyses.map(row) }]) },
      { t: 'Productos con sobrestock', d: 'Excedente en unidades y valor', run: () => exportXlsx(`sobrestock_${tag}.xlsx`, [{ name: 'Sobrestock', rows: ov.analyses.filter(a => a.status === 'SOBRESTOCK').map(row) }]) },
      { t: 'Baja rotación y sin movimiento', d: 'Mercadería inmovilizada', run: () => exportXlsx(`baja_rotacion_${tag}.xlsx`, [{ name: 'Baja rotación', rows: ov.analyses.filter(a => a.status === 'BAJA').map(row) }, { name: 'Sin movimiento', rows: ov.analyses.filter(a => a.status === 'SIN_MOVIMIENTO').map(row) }]) },
    ] },
    { g: 'Comercial', items: [
      { t: 'Ventas y promedios por producto', d: 'Unidades, bruto, descuentos, devoluciones, netas y promedios', run: () => exportXlsx(`ventas_${tag}.xlsx`, [{ name: 'Ventas', rows: ov.analyses.filter(a => a.sales.lines).map(a => ({ Código: P(a.productId).code, Descripción: P(a.productId).description, Vendidas: a.sales.soldUnits, Devueltas: a.sales.returnedUnits, Netas: a.sales.units, Bruto: a.sales.gross, Descuentos: a.sales.discount, Devoluciones: a.sales.returns, 'Ventas netas': a.sales.net, 'Prom. diario u.': a.daily, 'Prom. mensual u.': a.monthly, 'Prom. diario ₲': a.dailyAmount, 'Prom. mensual ₲': a.monthlyAmount })) }]) },
      { t: 'Más y menos vendidos', d: 'Ranking por ventas netas', run: () => { const s = [...ov.analyses].sort((a, b) => b.sales.net - a.sales.net); exportXlsx(`ranking_${tag}.xlsx`, [{ name: 'Más vendidos', rows: s.slice(0, 50).map(row) }, { name: 'Menor demanda', rows: s.slice(-50).reverse().map(row) }]); } },
    ] },
    { g: 'Logística', items: [
      { t: 'Traslados', d: 'Con estados, cantidades enviadas y recibidas', run: () => exportXlsx('traslados.xlsx', [{ name: 'Traslados', rows: ds.transfers.flatMap(t => t.items.map(i => ({ Número: t.number, Fecha: t.date, Origen: whName(t.origin), Destino: whName(t.dest), Estado: TRANSFER_STATUS[t.status], Código: P(i.productId)?.code, Enviado: i.qty, Recibido: i.received ?? '', Averiado: i.damaged ?? '' }))) }]) },
      { t: 'Movimientos', d: 'Importaciones, ajustes, traslados, diferencias y averías', run: () => exportXlsx('movimientos.xlsx', [{ name: 'Movimientos', rows: ds.movements.map(m => ({ Fecha: fdt(m.date), Tipo: m.type, Depósito: whName(m.warehouseId), Código: P(m.productId)?.code, Cantidad: m.qty, Referencia: m.ref, Usuario: m.user, Nota: m.note ?? '' })) }]) },
      { t: 'Recepciones, controles y reposiciones', d: 'Trabajos de esas categorías', run: () => exportXlsx('recepciones_controles.xlsx', [{ name: 'Trabajos', rows: ds.works.filter(w => /Recepci|Control|Reposici/.test(w.category)).map(w => ({ Número: w.number, Fecha: w.date, Depósito: whName(w.warehouseId), Categoría: w.category, Descripción: w.description, Estado: WORK_STATUS[w.status], Responsable: E(w.responsibleId) })) }]) },
    ] },
    { g: 'Operativo', items: [
      { t: 'Trabajos por depósito y estado', d: 'Pendientes y finalizados, con responsables', run: () => exportXlsx('trabajos.xlsx', [{ name: 'Trabajos', rows: ds.works.map(w => ({ Número: w.number, Fecha: w.date, Depósito: whName(w.warehouseId), Categoría: w.category, Descripción: w.description, Prioridad: w.priority, Estado: WORK_STATUS[w.status], Responsable: E(w.responsibleId), Personal: w.assignedIds.map(E).join(', '), Inicio: w.start ?? '', Fin: w.end ?? '' })) }]) },
      { t: 'Actividades por responsable', d: 'Cantidad de trabajos por persona', run: () => exportXlsx('actividades_responsable.xlsx', [{ name: 'Por responsable', rows: ds.employees.map(e => ({ Persona: e.name, Depósito: whName(e.warehouseId), Responsable: ds.works.filter(w => w.responsibleId === e.id).length, Asignado: ds.works.filter(w => w.assignedIds.includes(e.id)).length, Finalizados: ds.works.filter(w => w.status === 'finalizado' && (w.responsibleId === e.id || w.assignedIds.includes(e.id))).length })) }]) },
    ] },
  ];
  return (
    <div className="space-y-4 p-5">
      <PageHead title="Reportes gerenciales" sub="Exportación a Excel y resumen ejecutivo imprimible / PDF. Cada reporte usa el depósito y período de los filtros." right={<Btn kind="primary" onClick={() => setExec(true)}><FileText size={15} />Resumen ejecutivo</Btn>} />
      <FilterBar />
      <div className="grid grid-cols-2 gap-4 max-xl:grid-cols-1">
        {R.map(g => <Card key={g.g} title={`Reportes ${g.g.toLowerCase()}s`.replace('ls', 'les').replace('ivos', 'ivos')}>
          <div className="divide-y divide-ink-100">{g.items.map(i => <div key={i.t} className="flex items-center justify-between gap-3 py-2.5"><div><div className="text-[13.5px] font-bold text-ink-900">{i.t}</div><div className="text-[12px] text-ink-500">{i.d}</div></div><Btn small onClick={i.run}><Download size={13} />Excel</Btn></div>)}</div>
        </Card>)}
      </div>
      {exec && <Modal wide title="Resumen ejecutivo · Gerencia de Logística" onClose={() => setExec(false)} footer={<Btn kind="primary" onClick={() => window.print()}><Printer size={15} />Imprimir / Guardar PDF</Btn>}>
        <div className="print-area space-y-4 text-[13px] text-ink-800">
          <div><div className="text-[11px] font-bold uppercase tracking-widest text-brand-600">WARETRACK ALAS{ds.mode === 'demo' ? ' · DATOS DEMO' : ''}</div><h2 className="text-xl font-extrabold text-ink-900">Resumen ejecutivo — {whName(scope)}</h2><p className="text-ink-500">Período {fdate(period.from)} a {fdate(period.to)} ({period.days} días) · emitido {new Date().toLocaleString('es-PY')}</p></div>
          <div className="grid grid-cols-3 gap-3">
            {[['Stock total', `${n0(ov.onHand)} u.`], ['Valor del inventario (costo)', gs(ov.value)], ['Inventario valorizado', pct(ov.valuedShare)], ['Ventas netas', ov.hasSales ? gs(ov.sales.net) : 'SIN DATOS'], ['Promedio diario', ov.hasSales ? `${n1(ov.daily)} u. · ${gs(ov.dailyAmount)}` : 'SIN DATOS'], ['Rotación', ov.rotationFin !== null ? `${n2(ov.rotationFin)}×` : ov.rotationUnits !== null ? `${n2(ov.rotationUnits)}× (unidades)` : 'SIN DATOS'], ['Cobertura', cov(ov.coverage)], ['Sobrestock', `${ov.overCount} prod. · ${gs(ov.overValue)}`], ['Baja rotación / sin movimiento', `${ov.lowCount} / ${ov.noMoveCount}`]].map(([l, v]) => <div key={l} className="rounded-xl bg-ink-50 p-3 ring-1 ring-ink-100"><div className="text-[11px] font-semibold text-ink-500">{l}</div><div className="text-[15px] font-extrabold text-ink-900">{v}</div></div>)}
          </div>
          <table className="w-full text-[12.5px]"><thead><tr className="border-b text-left text-[11px] uppercase text-ink-500"><th className="py-1.5">Depósito</th><th className="text-right">Unidades</th><th className="text-right">Valor</th><th className="text-right">Ventas netas</th><th className="text-right">Sobrestock</th><th className="text-right">Críticos</th></tr></thead>
            <tbody>{([['CEN', cen], ['LSB', lsb]] as const).map(([w, o]) => <tr key={w} className="border-b border-ink-100"><td className="py-1.5 font-semibold">{whName(w)}</td><td className="text-right">{n0(o.onHand)}</td><td className="text-right">{gs(o.value)}</td><td className="text-right">{o.hasSales ? gs(o.sales.net) : 'SIN DATOS'}</td><td className="text-right">{gs(o.overValue)}</td><td className="text-right">{o.criticalCount}</td></tr>)}</tbody></table>
          <div><b>Mayor valor en sobrestock:</b> {ov.analyses.filter(a => a.status === 'SOBRESTOCK').sort((a, b) => (b.overValue ?? 0) - (a.overValue ?? 0)).slice(0, 5).map(a => `${P(a.productId).code} (${gs(a.overValue)})`).join(' · ') || 'ninguno'}</div>
          <div><b>Traslados sugeridos:</b> {recs.slice(0, 5).map(r => `${P(r.productId).code}: ${n0(r.qty)} u. ${whName(r.origin)}→${whName(r.dest)}`).join(' · ') || 'ninguno'}</div>
          <div><b>Operación:</b> {ds.transfers.filter(t => !['finalizado', 'cancelado'].includes(t.status)).length} traslados activos · {ds.works.filter(w => ['pendiente', 'asignado', 'proceso'].includes(w.status)).length} trabajos activos.</div>
          <p className="text-[11px] text-ink-500">Indicadores calculados con datos registrados en el sistema; lo que falta se indica como SIN DATOS o NO VALORIZADO. Las recomendaciones son sugerencias: la decisión corresponde al usuario.</p>
        </div>
      </Modal>}
    </div>
  );
}
