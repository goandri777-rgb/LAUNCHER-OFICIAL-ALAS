import { useEffect } from 'react';
import { useStore } from './data/store';
import { Sidebar, Topbar } from './ui/Shell';
import { ControlCenter } from './pages/ControlCenter';
import { MapPage } from './pages/MapPage';
import { InventoryPage } from './pages/InventoryPage';
import { IntelligencePage } from './pages/IntelligencePage';
import { SalesPage } from './pages/SalesPage';
import { OverstockPage } from './pages/OverstockPage';
import { TransfersPage } from './pages/TransfersPage';
import { WorksPage, ResourcesPage } from './pages/WorksPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { ProductSheet } from './pages/ProductSheet';

const PAGES = { control: ControlCenter, mapa: MapPage, inventario: InventoryPage, inteligencia: IntelligencePage, ventas: SalesPage, sobrestock: OverstockPage, traslados: TransfersPage, trabajos: WorksPage, recursos: ResourcesPage, reportes: ReportsPage, config: SettingsPage };

export default function App() {
  const ready = useStore(s => s.ready); const init = useStore(s => s.init); const route = useStore(s => s.route); const toast = useStore(s => s.toast); const mode = useStore(s => s.mode);
  useEffect(() => { init(); }, [init]);
  if (!ready) return <div className="grid h-screen place-items-center text-sm font-semibold text-ink-500">Cargando WARETRACK ALAS…</div>;
  const Page = PAGES[route];
  return (
    <div className="flex h-screen flex-col">
      <Topbar />
      {mode === 'demo' && <div className="shrink-0 bg-amber-400/90 px-4 py-1 text-center text-[11.5px] font-bold text-amber-950">MODO DEMO — datos de ejemplo identificados. No se mezclan con los datos reales.</div>}
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className={`min-w-0 flex-1 ${route === 'mapa' ? 'overflow-hidden' : 'overflow-y-auto'}`}><Page /></main>
      </div>
      <ProductSheet />
      {toast && <div className={`fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-xl px-4 py-2.5 text-[13px] font-semibold text-white shadow-2xl ${toast.kind === 'err' ? 'bg-red-600' : 'bg-ink-900'}`}>{toast.text}</div>}
    </div>
  );
}
