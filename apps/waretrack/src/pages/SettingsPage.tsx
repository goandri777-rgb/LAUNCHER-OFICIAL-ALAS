import { useState } from 'react';
import { RotateCcw, Save, Trash2 } from 'lucide-react';
import { useStore, useUser } from '../data/store';
import { can } from '../domain/calc';
import { buildLocations } from '../domain/seed';
import { withAudit } from '../domain/ops';
import type { Settings, Thresholds, ZoneLayout, Role, WarehouseId } from '../domain/types';
import { ROLE_LABEL } from '../domain/types';
import { supabaseConfigured } from '../data/supabase';
import { Btn, Card, Field, Modal, Pill, Table, inputCls, td, whName, n0, fdt } from '../ui/kit';
import { PageHead } from '../ui/Shell';
import { Banner } from './ImportWizard';
import { SitePlanEditor } from './SitePlanEditor';

const TH: { k: keyof Thresholds; l: string; h: string }[] = [
  { k: 'criticalDays', l: 'Stock crítico: cobertura ≤ (días)', h: 'Por debajo: stock crítico' },
  { k: 'highDays', l: 'Alta rotación: cobertura ≤ (días)', h: '' },
  { k: 'normalDays', l: 'Rotación normal: cobertura ≤ (días)', h: 'Por encima y sin superar el objetivo: baja rotación' },
  { k: 'targetDays', l: 'Días objetivo de cobertura', h: 'Stock objetivo = demanda diaria × días objetivo + seguridad' },
  { k: 'safetyDays', l: 'Stock de seguridad (días de demanda)', h: 'Si el producto no tiene un stock de seguridad propio' },
  { k: 'minHistoryDays', l: 'Historial mínimo para clasificar (días)', h: 'Con menos historial: sin historial suficiente' },
];

export function SettingsPage() {
  const ds = useStore(s => s.ds); const commit = useStore(s => s.commit); const reset = useStore(s => s.resetCurrent); const mode = useStore(s => s.mode); const u = useUser();
  const [s, setS] = useState<Settings>(ds.settings); const [zones, setZones] = useState<ZoneLayout[]>(ds.zones); const [confirm, setConfirm] = useState(false);
  const editable = can(u, 'configurar');
  const saveSettings = () => commit(d => withAudit({ ...d, settings: s }, 'configurar', 'parámetros', 'Umbrales y valorización actualizados'), 'Configuración guardada');
  const saveZones = () => commit(d => {
    const locs = buildLocations(zones); const ids = new Set(locs.map(l => l.id));
    const lost = d.balances.filter(b => b.locationId && !ids.has(b.locationId));
    if (lost.length) throw new Error(`Hay ${lost.length} saldos en ubicaciones que desaparecerían. Reubicalos antes de achicar el sector.`);
    return withAudit({ ...d, zones, locations: locs }, 'configurar', 'escenario', `${zones.length} sectores · ${locs.length} ubicaciones`);
  }, 'Escenario actualizado');
  const num = (v: string) => Math.max(0, +v || 0);
  return (
    <div className="space-y-4 p-5">
      <PageHead title="Configuración" sub="Plano del predio, parámetros de análisis, escenario de cada depósito, usuarios y datos." />
      {!editable && <Banner tone="amber">Tu perfil puede ver la configuración pero no modificarla.</Banner>}
      <SitePlanEditor />
      <div className="grid grid-cols-2 gap-4 max-xl:grid-cols-1">
        <Card title="Clasificación y sobrestock" sub="Umbrales generales (se pueden ajustar por categoría abajo)" right={editable && <Btn kind="primary" small onClick={saveSettings}><Save size={14} />Guardar</Btn>}>
          <div className="grid grid-cols-2 gap-3">{TH.map(t => <Field key={t.k} label={t.l} hint={t.h}><input type="number" min={0} value={s[t.k]} onChange={e => setS({ ...s, [t.k]: num(e.target.value) })} className={inputCls} disabled={!editable} /></Field>)}</div>
          {s.criticalDays >= s.highDays || s.highDays >= s.normalDays ? <p className="mt-2 text-[12px] font-semibold text-red-600">Los umbrales deben ser crecientes: crítico &lt; alta &lt; normal.</p> : null}
        </Card>
        <Card title="Valorización y convenciones" right={editable && <Btn kind="primary" small onClick={saveSettings}><Save size={14} />Guardar</Btn>}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Método de costo" hint="FIFO requiere lotes con fecha de ingreso: el esquema está preparado (inventory_valuations), se habilita al cargar lotes."><select value={s.valuation} disabled={!editable} onChange={e => setS({ ...s, valuation: e.target.value as Settings['valuation'] })} className={inputCls}><option value="promedio">Costo promedio ponderado</option><option value="ultimo">Último costo</option></select></Field>
            <Field label="Moneda"><select value={s.currency} disabled={!editable} onChange={e => setS({ ...s, currency: e.target.value })} className={inputCls}><option value="PYG">Guaraníes (₲ PYG)</option><option value="USD">Dólares (USD)</option></select></Field>
            <Field label="Días por mes (promedio mensual)" hint="30,4375 = 365,25 ÷ 12"><input type="number" step="0.0001" value={s.monthDays} disabled={!editable} onChange={e => setS({ ...s, monthDays: +e.target.value || 30.4375 })} className={inputCls} /></Field>
          </div>
          <div className="mt-4 text-[13px] font-bold text-ink-900">Ajustes por categoría</div>
          <div className="mt-2 space-y-2">{ds.categories.map(c => { const o = s.categoryOverrides[c.id] ?? {}; return (
            <div key={c.id} className="flex flex-wrap items-center gap-2 text-[12px]"><b className="w-32 truncate text-ink-700">{c.name}</b>
              {(['targetDays', 'safetyDays', 'normalDays'] as const).map(k => <label key={k} className="flex items-center gap-1 text-ink-500">{k === 'targetDays' ? 'objetivo' : k === 'safetyDays' ? 'seguridad' : 'normal ≤'}<input type="number" min={0} disabled={!editable} placeholder={String(s[k])} value={o[k] ?? ''} onChange={e => setS({ ...s, categoryOverrides: { ...s.categoryOverrides, [c.id]: { ...o, [k]: e.target.value === '' ? undefined : num(e.target.value) } } })} className="w-16 rounded-lg bg-ink-50 px-2 py-1 ring-1 ring-ink-200" /></label>)}
            </div>); })}{!ds.categories.length && <p className="text-[12px] text-ink-400">Las categorías aparecen al importar inventario.</p>}</div>
        </Card>
      </div>

      <Card title="Escenario de los depósitos" sub="Sectores y ubicaciones registradas. Son medidas de escena configurables (no medidas reales): ajustalas cuando haya planos y fotos." right={editable && <Btn kind="primary" small onClick={saveZones}><Save size={14} />Aplicar escenario</Btn>} pad={false}>
        <Table dense head={['Depósito', 'Sector', 'Tipo', 'X', 'Z', 'Ancho', 'Fondo', 'Filas', 'Posiciones', 'Niveles', 'Ubicaciones']}>
          {zones.map((z, i) => { const up = (p: Partial<ZoneLayout>) => setZones(zones.map((x, j) => (j === i ? { ...x, ...p } : x)));
            const I = (k: keyof ZoneLayout) => <input type="number" disabled={!editable} value={z[k] as number} onChange={e => up({ [k]: +e.target.value } as Partial<ZoneLayout>)} className="w-16 rounded-lg bg-ink-50 px-2 py-1 text-right ring-1 ring-ink-200" />;
            return <tr key={z.id}><td className={td}>{whName(z.warehouseId)}</td><td className={td}><input disabled={!editable} value={z.name} onChange={e => up({ name: e.target.value })} className="w-44 rounded-lg bg-ink-50 px-2 py-1 ring-1 ring-ink-200" /></td><td className={td}><Pill>{z.kind}</Pill></td>
              <td className={td}>{I('x')}</td><td className={td}>{I('z')}</td><td className={td}>{I('w')}</td><td className={td}>{I('d')}</td><td className={td}>{I('racks')}</td><td className={td}>{I('positions')}</td><td className={td}>{I('levels')}</td><td className={td + ' text-right'}>{n0(z.racks * z.positions * z.levels)}</td></tr>; })}
        </Table>
        <p className="px-5 py-3 text-[11.5px] text-ink-500">Código de ubicación: SECTOR-FILA-POSICIÓN-NIVEL (ej. A-02-05-1). Las importaciones usan este código en la columna «Ubicación».</p>
      </Card>

      <div className="grid grid-cols-2 gap-4 max-xl:grid-cols-1">
        <Card title="Usuarios y perfiles" sub="Permisos por perfil y por depósito">
          <Table dense head={['Usuario', 'Perfil', 'Depósitos']}>{ds.users.map(x => <tr key={x.id}><td className={td + ' font-semibold'}>{x.name}</td><td className={td}>{can(u, 'usuarios') ? <select value={x.role} onChange={e => commit(d => withAudit({ ...d, users: d.users.map(y => (y.id === x.id ? { ...y, role: e.target.value as Role } : y)) }, 'usuarios', 'perfil', `${x.name} → ${e.target.value}`))} className="rounded-lg bg-ink-50 px-2 py-1 ring-1 ring-ink-200">{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select> : ROLE_LABEL[x.role]}</td>
            <td className={td}>{(['CEN', 'LSB'] as WarehouseId[]).map(w => <label key={w} className="mr-3 inline-flex items-center gap-1 text-[12px]"><input type="checkbox" disabled={!can(u, 'usuarios')} checked={x.warehouses.includes(w)} onChange={e => commit(d => ({ ...d, users: d.users.map(y => (y.id === x.id ? { ...y, warehouses: e.target.checked ? [...y.warehouses, w] : y.warehouses.filter(z => z !== w) } : y)) }))} />{whName(w)}</label>)}</td></tr>)}</Table>
          <ul className="mt-3 space-y-1 text-[12px] text-ink-600"><li><b>Administrador ALAS</b>: todo.</li><li><b>Gerencia de Logística</b>: todo menos usuarios.</li><li><b>Encargado</b>: importa, traslada, recibe y gestiona trabajos de sus depósitos.</li><li><b>Operador</b>: consulta, recibe y actualiza trabajos de sus depósitos.</li></ul>
        </Card>
        <Card title="Datos y conexión">
          <div className="space-y-3 text-[13px]">
            <div className="flex items-center justify-between"><span>Modo actual</span><Pill tone={mode === 'demo' ? 'amber' : 'green'}>{mode === 'demo' ? 'DEMO (datos de ejemplo)' : 'DATOS REALES'}</Pill></div>
            <div className="flex items-center justify-between"><span>Almacenamiento</span><Pill tone={supabaseConfigured ? 'green' : 'slate'}>{supabaseConfigured ? 'Supabase configurado' : 'Local (este navegador)'}</Pill></div>
            {!supabaseConfigured && <p className="text-[12px] text-ink-500">Para una base única con login y RLS: crear el proyecto Supabase, correr <code>supabase/migrations/001_schema.sql</code> y cargar <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> en <code>.env</code>. Ver docs/SUPABASE.md.</p>}
            <div className="flex items-center justify-between"><span>Productos · saldos · documentos de venta</span><b>{n0(ds.products.length)} · {n0(ds.balances.length)} · {n0(ds.salesDocs.length)}</b></div>
            {can(u, 'configurar') && <Btn kind={mode === 'demo' ? 'secondary' : 'danger'} onClick={() => setConfirm(true)}>{mode === 'demo' ? <><RotateCcw size={15} />Regenerar DEMO</> : <><Trash2 size={15} />Borrar datos reales de este navegador</>}</Btn>}
          </div>
        </Card>
      </div>
      <Card title="Auditoría" sub="Últimos cambios registrados" pad={false}>
        <Table dense head={['Fecha', 'Usuario', 'Acción', 'Entidad', 'Detalle']}>{ds.audit.slice(0, 60).map(a => <tr key={a.id}><td className={td}>{fdt(a.date)}</td><td className={td}>{a.user}</td><td className={td}>{a.action}</td><td className={td}>{a.entity}</td><td className={td + ' text-ink-600'}>{a.detail}</td></tr>)}</Table>
      </Card>
      {confirm && <Modal title={mode === 'demo' ? 'Regenerar DEMO' : 'Borrar datos reales'} onClose={() => setConfirm(false)} footer={<><Btn onClick={() => setConfirm(false)}>Cancelar</Btn><Btn kind="danger" onClick={() => { reset(); setConfirm(false); }}>Confirmar</Btn></>}>
        <p className="text-[13px] text-ink-700">{mode === 'demo' ? 'Se descartan los cambios hechos sobre el DEMO y se vuelve a generar.' : 'Se borran del navegador todos los datos reales (inventario, ventas, traslados, trabajos). Esta acción no se puede deshacer. Exportá antes lo que necesites.'}</p>
      </Modal>}
    </div>
  );
}
