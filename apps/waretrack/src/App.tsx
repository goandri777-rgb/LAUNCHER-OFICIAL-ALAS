import { useEffect, useRef, useState } from 'react';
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
import { TrucksPage } from './pages/TrucksPage';
import { StockSourcePage } from './pages/StockSourcePage';
import { CalendarioPage } from './pages/CalendarioPage';
import { Tooltips } from './ui/Tooltips';
import { bootDone, bootStep } from './ui/boot';
import { launcherActive, onLauncherActive } from './data/alasSso';
import { simHold } from './scene/sim';
import { TABS_3D, useStudio } from './studio/studio';
import { cargarPredio } from './data/predio';

const PAGES = { control: ControlCenter, calendario: CalendarioPage, camiones: TrucksPage, stock: StockSourcePage, inventario: InventoryPage, inteligencia: IntelligencePage, ventas: SalesPage, sobrestock: OverstockPage, traslados: TransfersPage, trabajos: WorksPage, recursos: ResourcesPage, reportes: ReportsPage, config: SettingsPage };

export default function App() {
  const ready = useStore(s => s.ready); const init = useStore(s => s.init); const route = useStore(s => s.route); const toast = useStore(s => s.toast); const mode = useStore(s => s.mode);
  useEffect(() => { init(); }, [init]);
  useEffect(() => installMicro(), []);
  // Dentro del launcher la pestaña oculta sigue montada: el mapa no dibuja y la simulación queda quieta hasta volver.
  const [inView, setInView] = useState(launcherActive);
  useEffect(() => onLauncherActive(setInView), []);
  // plano, vista de inicio y luz de todos: al abrir y cada vez que la pestaña vuelve a verse
  useEffect(() => { if (ready && inView) void cargarPredio(); }, [ready, inView]);
  useEffect(() => { simHold('launcher', !inView); }, [inView]);
  // pantalla de carga: con los datos listos sigue el mapa 3D (él avisa cuándo termina); si se abre en otra sección, termina ahí
  useEffect(() => { if (!ready) return; bootStep(55, 'Armando el mapa 3D');
    if (useStore.getState().route !== 'mapa') { const id = requestAnimationFrame(() => requestAnimationFrame(bootDone)); return () => cancelAnimationFrame(id); } }, [ready]);
  const main = useRef<HTMLElement>(null); const toastRef = useRef<HTMLDivElement>(null); const mapLayer = useRef<HTMLDivElement>(null);
  // Ajustes con el predio en 3D: la sección va encima del mapa, sin fondo (la escena es la misma)
  const over = useStudio(s => TABS_3D.includes(s.tab)) && route === 'config';
  const onMap = route === 'mapa', shown = onMap || over; const wasMap = useRef<boolean | null>(null); const leaving = useRef<gsap.core.Tween | null>(null);
  // el mapa nunca se desmonta: al salir, la sección aparece encima con un fundido y recién ahí el mapa se oculta;
  // al volver, el mapa ya está armado y entra con un leve zoom (sin reconstruir la escena 3D)
  useGSAP(() => {
    const m = mapLayer.current; if (!m) return; const was = wasMap.current; wasMap.current = shown;
    gsap.killTweensOf(m);
    // el fundido de salida se corta: si terminaba después de volver a mostrar el mapa, lo escondía (Ajustes quedaba sin mapa)
    if (leaving.current) { leaving.current.kill(); leaving.current = null; if (main.current) gsap.set(main.current, { clearProps: CLEAR }); }
    if (shown) { gsap.set(m, { autoAlpha: 1 }); if (was === false && !over && !reduced()) gsap.from(m, { scale: 1.035, duration: 0.8, ease: EASE.out, clearProps: 'transform' }); return; }
    const el = main.current;
    if (was && el && !reduced()) leaving.current = gsap.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.35, ease: EASE.out, clearProps: CLEAR, onComplete: () => { leaving.current = null; gsap.set(m, { autoAlpha: 0 }); } });
    else gsap.set(m, { autoAlpha: 0 });
  }, { dependencies: [shown, ready] });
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
  if (!ready) return null; // la pantalla de carga de index.html sigue encima
  const Page = onMap ? null : PAGES[route];
  return (
    // una sola vista a todo el ancho: la cabecera flota arriba; el mapa ocupa toda la pantalla debajo de ella
    // y las demás secciones dejan el espacio de la cabecera arriba (la marca DEMO va en la cabecera)
    <div className="relative h-screen overflow-hidden bg-gradient-to-b from-[#EEF2F9] to-[#E6EBF4]" data-mode={mode}>
      <Topbar />
      <div ref={mapLayer} className="absolute inset-0" aria-hidden={!shown}><MapPage active={onMap && inView} inView={inView} /></div>
      {/* el scroll empieza debajo de la cabecera (que no tiene fondo): el contenido no pasa por detrás de la marca */}
      {Page && <main ref={main} className={over ? 'pointer-events-none absolute inset-0' : 'absolute inset-0 bg-gradient-to-b from-[#EEF2F9] to-[#E6EBF4]'}><div className={`absolute inset-x-0 bottom-0 ${route === 'config' ? 'overflow-hidden' : 'overflow-y-auto'}`} style={{ top: HEADER_H }}><Page /></div></main>}
      <ProductSheet />
      <Tooltips />
      {toast && <div ref={toastRef} className={`fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-xl px-4 py-2.5 text-[13px] font-semibold text-white shadow-2xl ${toast.kind === 'err' ? 'bg-red-600' : 'bg-ink-900'}`}>{toast.text}</div>}
    </div>
  );
}
