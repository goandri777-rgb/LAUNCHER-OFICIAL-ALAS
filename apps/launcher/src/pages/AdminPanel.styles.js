// Paleta y helpers de presentación del Panel de administración.
// Separado de AdminPanel.jsx para que el componente quede legible.

export const ROLES = ['admin', 'supervisor', 'operador', 'registro', 'calendario', 'acuses', 'proveedor-bg', 'invitado']

export const EASE = [0.16, 1, 0.3, 1]
export const SPRING = { type: 'spring', stiffness: 400, damping: 30, mass: 0.5 }

export const C = {
  brand:       '#0B5F8D',
  brandDark:   '#08486a',
  brandLight:  'rgba(11, 95, 141, 0.08)',
  border:      'rgba(11, 95, 141, 0.12)',
  borderHov:   'rgba(11, 95, 141, 0.32)',
  borderFocus: 'rgba(11, 95, 141, 0.50)',
  bg:          'linear-gradient(135deg, #f8fafc 0%, #edf2f7 100%)',
  surface:     'rgba(255, 255, 255, 0.78)',
  surfaceHov:  'rgba(11, 95, 141, 0.04)',
  text1:       '#0f172a',
  text2:       '#334155',
  text3:       '#64748b',
  text4:       '#94a3b8',
  green:       '#10b981',
  amber:       '#f59e0b',
  red:         '#ef4444',
  glass:       'rgba(255, 255, 255, 0.86)',
}

export const statusMap = {
  active:   { bg:'rgba(16, 185, 129, 0.06)', fg:'#0f766e', border:'rgba(16, 185, 129, 0.2)',  dot:'#10b981', label: 'Activo'   },
  blocked:  { bg:'rgba(239, 68, 68, 0.06)',  fg:'#dc2626', border:'rgba(239, 68, 68, 0.2)',   dot:'#ef4444', label: 'Bloqueado' },
  inactive: { bg:'rgba(148, 163, 184, 0.06)', fg:'#475569', border:'rgba(148, 163, 184, 0.2)',  dot:'#94a3b8', label: 'Inactivo'  },
}

export const roleMap = {
  admin:          { bg:'rgba(11, 95, 141, 0.08)',  fg:'#0b5f8d', border:'rgba(11, 95, 141, 0.25)',  label: 'Administrador' },
  supervisor:     { bg:'rgba(168, 85, 247, 0.08)', fg:'#7c3aed', border:'rgba(168, 85, 247, 0.22)', label: 'Supervisor'    },
  operador:       { bg:'rgba(71, 85, 105, 0.06)',  fg:'#475569', border:'rgba(71, 85, 105, 0.18)', label: 'Operador'      },
  registro:       { bg:'rgba(13, 148, 136, 0.08)', fg:'#0d9488', border:'rgba(13, 148, 136, 0.22)', label: 'Registro'      },
  calendario:     { bg:'rgba(20, 120, 184, 0.08)', fg:'#1478b8', border:'rgba(20, 120, 184, 0.22)', label: 'Calendario'    },
  acuses:         { bg:'rgba(37, 99, 235, 0.08)',  fg:'#2563eb', border:'rgba(37, 99, 235, 0.22)',  label: 'Acuses'        },
  'proveedor-bg': { bg:'rgba(234, 88, 12, 0.08)',  fg:'#c2410c', border:'rgba(234, 88, 12, 0.22)',  label: 'Proveedor BG'  },
  invitado:       { bg:'rgba(100, 116, 139, 0.06)', fg:'#64748b', border:'rgba(100, 116, 139, 0.18)', label: 'Invitado'     },
}

/** Limpia un nombre de usuario para mostrar/guardar (no se aplica al tipear). */
export function normalizeUsernameInput(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 32)
}

/** Texto normalizado para búsqueda (sin tildes, minúsculas). */
export const normText = t => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

export function formatDate(value, withYear = true) {
  if (!value) return 'Sin acceso'
  const d = new Date(value)
  if (isNaN(+d)) return '—'
  return d.toLocaleString('es-AR', {
    day: '2-digit', month: '2-digit',
    ...(withYear ? { year: '2-digit' } : {}),
    hour: '2-digit', minute: '2-digit',
  })
}

export function normalizeAction(raw) {
  if (!raw) return '—'
  const a = String(raw).toLowerCase()
  if (a.startsWith('register_login')  || a === 'login')  return 'Inició sesión'
  if (a.startsWith('register_logout') || a === 'logout') return 'Cerró sesión'
  if (a.startsWith('admin_create_user'))                 return 'Creó usuario'
  if (a.startsWith('admin_delete_user'))                 return 'Eliminó usuario'
  if (a.startsWith('admin_edit_user'))                   return 'Editó usuario'
  if (a.startsWith('admin_block_user'))                  return 'Bloqueó usuario'
  if (a.startsWith('admin_unblock_user'))                return 'Desbloqueó usuario'
  if (a.startsWith('admin_activate'))                    return 'Activó usuario'
  if (a.startsWith('admin_deactivate'))                  return 'Desactivó usuario'
  if (a.startsWith('open_module'))                       return 'Abrió módulo'
  return String(raw).replace(/_/g, ' ').replace(/:[^ ]+/g, '').trim()
}
