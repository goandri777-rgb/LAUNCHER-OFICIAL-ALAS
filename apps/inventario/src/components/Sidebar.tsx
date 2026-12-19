import { NavLink, useLocation } from 'react-router-dom';
import {
  Boxes,
  CalendarDays,
  ClipboardList,
  FileText,
  type LucideIcon,
} from 'lucide-react';
import type { SessionSource } from '@/lib/alasSso';
import { publicUrl } from '@/lib/basePath';
import { cn } from '@/lib/utils';
import type { User } from '@/types';
import { soloCalendario } from '@/lib/vista';

interface SidebarItem {
  label: string;
  to: string;
  icon: LucideIcon;
  /** Prefijos de ruta que mantienen activo el apartado. */
  match: string[];
}

interface SidebarProps {
  user: User;
  sessionSource: SessionSource;
}

const SIDEBAR_ITEMS: SidebarItem[] = [
  { label: 'Acuses', to: '/acuses', icon: FileText, match: ['/acuses'] },
  {
    label: 'Incidencias de recepción',
    to: '/incidents',
    icon: ClipboardList,
    match: ['/incidents', '/dashboard', '/reports', '/suppliers', '/products', '/audit'],
  },
  { label: 'Inventario', to: '/inventario', icon: Boxes, match: ['/inventario'] },
];

/* El Calendario no esta en la barra principal: solo lo ve el modo "solo
   calendario" (rol CALENDARIO o ?vista=calendario), que no tiene otro destino.
   La ruta sigue existiendo. */
const CALENDAR_ONLY: SidebarItem[] = [
  { label: 'Calendario de tareas', to: '/calendario', icon: CalendarDays, match: ['/calendario'] },
];

export function Sidebar({ user }: SidebarProps) {
  const { pathname } = useLocation();
  // Roles de un solo apartado: CALENDARIO solo ve el calendario y ACUSES solo acuses.
  const visibleItems = soloCalendario(user)
    ? CALENDAR_ONLY
    : user.rol === 'ACUSES'
      ? SIDEBAR_ITEMS.filter((item) => item.to === '/acuses')
      : SIDEBAR_ITEMS;

  return (
    <nav className="sidebar-wave" aria-label="Barra lateral ALAS">
      {/* Marca arriba: el ícono circular ALAS en blanco (mismo bloque que el
          resto del ecosistema: 40px de alto, logo 26px). */}
      <div className="sidebar__logo">
        <img src={publicUrl('logo-icon.png')} alt="ALAS" />
      </div>

      <div className="sidebar-icons">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = item.match.some((p) => pathname === p || pathname.startsWith(p + '/'));
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={cn('sidebar-icon', active && 'active')}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              title={item.label}
            >
              <Icon aria-hidden="true" />
              <span className="tooltip">{item.label}</span>
            </NavLink>
          );
        })}

        <div className="sidebar-spacer" />
      </div>
    </nav>
  );
}
