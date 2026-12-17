import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Package, ShieldCheck, Boxes, type LucideIcon } from 'lucide-react';
import { SegStrip } from '@/components/SegStrip';
import { publicUrl } from '@/lib/basePath';

interface Tab { v: string; label: string; icon: LucideIcon }
/* Las mismas tres vistas que tenía la barra lateral del Inventario. */
const TABS: Tab[] = [
  { v: 'calendario', label: 'Calendario', icon: CalendarDays },
  { v: 'menu', label: 'Usos internos', icon: Package },
  { v: 'auditoria', label: 'Auditoría', icon: ShieldCheck },
];

/**
 * Apartado Inventario (módulo independiente). Embebe la app de Inventario tal
 * cual (public/inventario-app) en modo embed: oculta su barra lateral y la
 * navegación entre sus vistas vive en este header, por postMessage. La sesión
 * SSO se comparte por localStorage (mismo origen, clave alas.sso.session).
 */
export function InventarioView() {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [active, setActive] = useState('calendario');
  const requested = useRef('calendario');
  const ready = useRef(false);

  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== iframeRef.current?.contentWindow) return;
      if (event.data?.source !== 'alas-inventario') return;
      if (event.data.action === 'ready') {
        ready.current = true;
        if (requested.current !== 'calendario') send(requested.current);
      } else if (event.data.action === 'view' && TABS.some(t => t.v === event.data.view)) {
        if (ready.current) { requested.current = event.data.view; setActive(event.data.view); }
      }
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);

  function send(v: string) {
    iframeRef.current?.contentWindow?.postMessage({ source: 'alas-parent', action: 'nav', view: v }, window.location.origin);
  }
  function go(v: string) {
    requested.current = v;
    setActive(v);
    // Antes del "ready" el Inventario todavía no armó su DOM: se manda al llegar el ready.
    if (ready.current) send(v);
  }

  return (
    <div className="flex flex-col h-full">
      <div className="shrink-0 border-b border-border bg-surface px-3 md:px-5 py-2.5 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 min-w-0 md:flex-1">
          <Boxes className="h-5 w-5 text-brand shrink-0" strokeWidth={2.2} />
          <h1 className="text-base font-bold text-ink">Inventario</h1>
        </div>
        <select aria-label="Vista de Inventario" value={active} onChange={e => go(e.target.value)} className="md:hidden input h-11 text-base flex-1 min-w-0 max-w-[240px] ml-auto">
          {TABS.map(t => <option key={t.v} value={t.v}>{t.label}</option>)}
        </select>
        <div className="hidden md:flex md:justify-center shrink-0">
          <SegStrip items={TABS.map(t => ({ value: t.v, label: t.label, icon: t.icon }))} value={active} onChange={go} />
        </div>
        <div className="hidden md:block md:flex-1" />
      </div>
      <iframe
        ref={iframeRef}
        src={publicUrl('inventario-app/index.html?embed=1')}
        title="Inventario"
        className="flex-1 min-h-0 w-full border-0 block bg-white"
        allow="clipboard-write"
      />
    </div>
  );
}
