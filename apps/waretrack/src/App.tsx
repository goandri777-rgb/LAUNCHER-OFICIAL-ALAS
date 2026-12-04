import { useEffect, useRef } from 'react';
import { useStore } from './data/store';
import { HEADER_H, Topbar } from './ui/Shell';
import { CLEAR, EASE, gsap, installMicro, reduced, refreshRows, revealBlocks, useGSAP } from './ui/motion';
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
  useEffect(() => installMicro(), []);
  const main = useRef<HTMLElement>(null); const toastRef = useRef<HTMLDivElement>(null);
  // cambio de sección: los bloques de la página entran escalonados (tarjetas, KPI, tablas)
  useGSAP(() => { if (main.current) revealBlocks(main.current); }, { scope: main, dependencies: [route, ready] });
  // filtros: el mismo contenido se actualiza → ola corta sobre las filas (sin repetir la entrada completa de la sección)
  const scope = useStore(s => s.scope); const preset = useStore(s => s.preset); const cat = useStore(s => s.categoryId);
  const fkey = `${scope}|${preset}|${cat}`; const lastF = useRef(fkey);
  useGSAP(() => { if (lastF.current === fkey) return; lastF.current = fkey; if (main.current && route !== 'mapa') refreshRows(main.current); }, { dependencies: [fkey] });
  useGSAP(() => {
    if (!toastRef.current || reduced()) return;
    gsap.from(toastRef.current, { autoAlpha: 0, y: 24, scale: 0.96, duration: 0.45, ease: EASE.pop, clearProps: CLEAR });
  }, { dependencies: [toast?.text] });
  if (!ready) return <div className="grid h-screen place-items-center text-sm font-semibold text-ink-500">Cargando WARETRACK ALAS…</div>;
  const Page = PAGES[route];
  return (
    // una sola vista a todo el ancho: la cabecera flota arriba; el mapa ocupa toda la pantalla debajo de ella
    // y las demás secciones dejan el espacio de la cabecera arriba (la marca DEMO va en la cabecera)
    <div className="relative h-screen overflow-hidden bg-gradient-to-b from-[#EEF2F9] to-[#E6EBF4]" data-mode={mode}>
      <Topbar />
      <main ref={main} className={`absolute inset-0 ${route === 'mapa' ? 'overflow-hidden' : 'overflow-y-auto'}`} style={route === 'mapa' ? undefined : { paddingTop: HEADER_H }}><Page /></main>
      <ProductSheet />
      {toast && <div ref={toastRef} className={`fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-xl px-4 py-2.5 text-[13px] font-semibold text-white shadow-2xl ${toast.kind === 'err' ? 'bg-red-600' : 'bg-ink-900'}`}>{toast.text}</div>}
    </div>
  );
}
