import { Component, Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useStore, type Route } from './data/store';
import { HEADER_H, Topbar } from './ui/Shell';
import { CLEAR, EASE, gsap, installMicro, reduced, refreshRows, revealBlocks, useGSAP } from './ui/motion';
import { MapPage } from './pages/MapPage';
import { Tooltips } from './ui/Tooltips';
import { bootDone, bootStep } from './ui/boot';
import { launcherActive, onLauncherActive } from './data/alasSso';
import { simHold } from './scene/sim';
import { TABS_3D, useStudio } from './studio/studio';
import { cargarPredio } from './data/predio';

/* Carga diferida (28 dic 2026): el mapa va en el arranque y sigue siempre montado; las demás secciones y la ficha de producto
 * bajan la primera vez que se abren (o cuando el mouse o el foco llega a su botón). En el archivo único van todas adentro. */
const CARGA = {
  control: () => import('./pages/ControlCenter').then(m => ({ default: m.ControlCenter })),
  calendario: () => import('./pages/CalendarioPage').then(m => ({ default: m.CalendarioPage })),
  camiones: () => import('./pages/TrucksPage').then(m => ({ default: m.TrucksPage })),
  stock: () => import('./pages/StockSourcePage').then(m => ({ default: m.StockSourcePage })),
  inventario: () => import('./pages/InventoryPage').then(m => ({ default: m.InventoryPage })),
  inteligencia: () => import('./pages/IntelligencePage').then(m => ({ default: m.IntelligencePage })),
  ventas: () => import('./pages/SalesPage').then(m => ({ default: m.SalesPage })),
  sobrestock: () => import('./pages/OverstockPage').then(m => ({ default: m.OverstockPage })),
  traslados: () => import('./pages/TransfersPage').then(m => ({ default: m.TransfersPage })),
  trabajos: () => import('./pages/WorksPage').then(m => ({ default: m.WorksPage })),
  recursos: () => import('./pages/WorksPage').then(m => ({ default: m.ResourcesPage })),
  reportes: () => import('./pages/ReportsPage').then(m => ({ default: m.ReportsPage })),
  config: () => import('./pages/SettingsPage').then(m => ({ default: m.SettingsPage })),
};
const PAGES = { control: lazy(CARGA.control), calendario: lazy(CARGA.calendario), camiones: lazy(CARGA.camiones), stock: lazy(CARGA.stock), inventario: lazy(CARGA.inventario), inteligencia: lazy(CARGA.inteligencia), ventas: lazy(CARGA.ventas), sobrestock: lazy(CARGA.sobrestock), traslados: lazy(CARGA.traslados), trabajos: lazy(CARGA.trabajos), recursos: lazy(CARGA.recursos), reportes: lazy(CARGA.reportes), config: lazy(CARGA.config) };
const ProductSheet = lazy(() => import('./pages/ProductSheet').then(m => ({ default: m.ProductSheet })));
const adelantar = (r: Route) => { if (r !== 'mapa') CARGA[r]().catch(() => { /* sin red: se avisa al entrar */ }); };

/** Envuelve la sección ya cargada: los bloques entran escalonados cuando de verdad están en pantalla (con carga diferida,
 *  al cambiar la ruta todavía no existen). display:contents: no agrega una caja al diseño. */
function Pagina({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (ref.current) revealBlocks(ref.current); }, []);
  return <div ref={ref} className="contents">{children}</div>;
}
/** Espera de la primera carga: la silueta de una sección. Aparece solo si tarda (.wt-espera). */
function Espera() {
  const b = 'rounded-2xl bg-surface ring-1 ring-line';
  return <div role="status" aria-label="Cargando la sección" className="wt-espera space-y-4 p-5 max-sm:p-3">
    <div className="h-7 w-56 rounded-lg bg-line" />
    <div className="grid grid-cols-4 gap-4 max-lg:grid-cols-2">{[0, 1, 2, 3].map(i => <div key={i} className={`h-20 ${b}`} />)}</div>
    <div className={`h-[420px] ${b}`} />
  </div>;
}
/** Si una sección no se puede abrir (sin red, o Waretrack se actualizó y su archivo ya no está), el resto sigue andando. */
class Resguardo extends Component<{ children: ReactNode; caida: ReactNode }, { mal: boolean }> {
  state = { mal: false };
  static getDerivedStateFromError() { return { mal: true }; }
  render() { return this.state.mal ? this.props.caida : this.props.children; }
}
const recargar = <button type="button" onClick={() => location.reload()} className="rounded-xl bg-brand-600 px-3.5 py-2 text-body font-semibold text-white shadow-pill transition-colors duration-1 hover:bg-brand-700 active:bg-brand-800">Volver a cargar</button>;
const NoAbre = ({ que }: { que: string }) => <div role="alert" className="pointer-events-auto mx-auto mt-16 flex w-max max-w-[calc(100vw-32px)] flex-col items-center gap-3 rounded-2xl bg-surface px-8 py-6 text-center shadow-e2 ring-1 ring-line">
  <p className="text-body font-semibold text-ink-900">No se pudo abrir {que}</p><p className="text-meta text-ink-500">Revisá la conexión y volvé a cargar Waretrack.</p>{recargar}</div>;

export default function App() {
  const ready = useStore(s => s.ready); const init = useStore(s => s.init); const route = useStore(s => s.route); const toast = useStore(s => s.toast); const ficha = useStore(s => s.sheet !== null); const mode = useStore(s => s.mode);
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
    <div className="relative h-screen overflow-hidden bg-gradient-to-b from-page-1 to-page-2" data-mode={mode}>
      <Topbar onIntent={adelantar} />
      <div ref={mapLayer} className="absolute inset-0" aria-hidden={!shown}><MapPage active={onMap && inView} inView={inView} /></div>
      {/* el scroll empieza debajo de la cabecera (que no tiene fondo): el contenido no pasa por detrás de la marca */}
      {Page && <main ref={main} className={over ? 'pointer-events-none absolute inset-0' : 'absolute inset-0 bg-gradient-to-b from-page-1 to-page-2'}><div className={`absolute inset-x-0 bottom-0 ${route === 'config' ? 'overflow-hidden' : 'overflow-y-auto'}`} style={{ top: HEADER_H }}>
        {/* key: cada sección espera y entra por su cuenta. Con el predio en 3D detrás no hay silueta: taparía la escena */}
        <Resguardo key={route} caida={<NoAbre que="esta sección" />}><Suspense fallback={over ? null : <Espera />}><Pagina><Page /></Pagina></Suspense></Resguardo>
      </div></main>}
      {ficha && <Resguardo caida={<div className="pointer-events-none fixed inset-x-0 top-0 z-40"><NoAbre que="la ficha del producto" /></div>}><Suspense fallback={null}><ProductSheet /></Suspense></Resguardo>}
      <Tooltips />
      {/* avisos: la región existe siempre (así el lector de pantalla los anuncia) y en el mapa van por encima de la barra de botones */}
      <div role="status" className={`pointer-events-none fixed inset-x-0 z-[60] flex justify-center px-4 ${onMap ? 'bottom-[124px] max-sm:bottom-[140px]' : 'bottom-5'}`}>
        {toast && <div ref={toastRef} className={`rounded-xl px-4 py-2.5 text-body font-semibold text-white shadow-e3 ${toast.kind === 'err' ? 'bg-red-600' : 'bg-ink-900'}`}>{toast.text}</div>}
      </div>
    </div>
  );
}
