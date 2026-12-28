// Paleta y helpers de presentación del Panel de administración.
// Separado de AdminPanel.jsx para que el componente quede legible.

export const ROLES = ['admin', 'supervisor', 'operador', 'registro', 'calendario', 'acuses', 'proveedor-bg', 'invitado']

export const EASE = [0.16, 1, 0.3, 1]
export const SPRING = { type: 'spring', stiffness: 400, damping: 30, mass: 0.5 }

export const C = {
  brand: 'var(--brand)',
  brandDark: '#08486a',
  brandLight: 'rgb(var(--alas-blue-rgb) / 0.08)',
  border: 'rgb(var(--alas-blue-rgb) / 0.12)',
  borderHov: 'rgb(var(--alas-blue-rgb) / 0.32)',
  borderFocus: 'rgb(var(--alas-blue-rgb) / 0.50)',
  bg: 'linear-gradient(135deg, #f8fafc 0%, #edf2f7 100%)',
  surface: 'rgba(255, 255, 255, 0.78)',
  surfaceHov: 'rgb(var(--alas-blue-rgb) / 0.04)',
  text1: 'rgb(var(--alas-ink-rgb))',
  text2: '#334155',
  text3: 'rgb(var(--alas-slate-rgb))',
  text4: 'rgb(var(--alas-slate-rgb))', // antes #94a3b8 (2.6:1): el texto secundario tiene que llegar a 4.5:1 sobre blanco
  green: 'rgb(var(--alas-green-rgb))',
  amber: 'rgb(var(--alas-amber-rgb))',
  red: 'rgb(var(--alas-red-rgb))',
  glass: 'rgba(255, 255, 255, 0.86)',
}

export const statusMap = {
  active: { bg: 'rgb(var(--alas-green-rgb) / 0.06)', fg: '#0f766e', border: 'rgb(var(--alas-green-rgb) / 0.2)', dot: 'rgb(var(--alas-green-rgb))', label: 'Activo' },
  blocked: { bg: 'rgb(var(--alas-red-rgb) / 0.06)', fg: '#dc2626', border: 'rgb(var(--alas-red-rgb) / 0.2)', dot: 'rgb(var(--alas-red-rgb))', label: 'Bloqueado' },
  inactive: { bg: 'rgb(var(--alas-mist-rgb) / 0.06)', fg: '#475569', border: 'rgb(var(--alas-mist-rgb) / 0.2)', dot: 'rgb(var(--alas-mist-rgb))', label: 'Inactivo' },
}

export const roleMap = {
  admin: { bg: 'rgb(var(--alas-blue-rgb) / 0.08)', fg: 'var(--brand)', border: 'rgb(var(--alas-blue-rgb) / 0.25)', label: 'Administrador' },
  supervisor: { bg: 'rgba(168, 85, 247, 0.08)', fg: '#7c3aed', border: 'rgba(168, 85, 247, 0.22)', label: 'Supervisor' },
  operador: { bg: 'rgba(71, 85, 105, 0.06)', fg: '#475569', border: 'rgba(71, 85, 105, 0.18)', label: 'Operador' },
  registro: { bg: 'rgba(13, 148, 136, 0.08)', fg: '#0d9488', border: 'rgba(13, 148, 136, 0.22)', label: 'Registro' },
  calendario: { bg: 'rgb(var(--alas-sky-rgb) / 0.08)', fg: 'rgb(var(--alas-sky-rgb))', border: 'rgb(var(--alas-sky-rgb) / 0.22)', label: 'Calendario' },
  acuses: { bg: 'rgba(37, 99, 235, 0.08)', fg: '#2563eb', border: 'rgba(37, 99, 235, 0.22)', label: 'Acuses' },
  'proveedor-bg': { bg: 'rgba(234, 88, 12, 0.08)', fg: '#c2410c', border: 'rgba(234, 88, 12, 0.22)', label: 'Proveedor BG' },
  invitado: { bg: 'rgb(var(--alas-slate-rgb) / 0.06)', fg: 'rgb(var(--alas-slate-rgb))', border: 'rgb(var(--alas-slate-rgb) / 0.18)', label: 'Invitado' },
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

// El formateador se arma una sola vez: crearlo en cada fecha (toLocaleString)
// era lo más caro de escribir en el buscador del panel.
const FECHA = { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
const FECHA_CORTA = new Intl.DateTimeFormat('es-AR', FECHA)
const FECHA_CON_ANIO = new Intl.DateTimeFormat('es-AR', { ...FECHA, year: '2-digit' })

export function formatDate(value, withYear = true) {
  if (!value) return 'Sin acceso'
  const d = new Date(value)
  if (isNaN(+d)) return '—'
  return (withYear ? FECHA_CON_ANIO : FECHA_CORTA).format(d)
}

// Framer Motion 11 anima la opacidad con el navegador (WAAPI) y, al terminar,
// cancela esa animación un cuadro antes de escribir el valor final: el elemento
// vuelve un instante a su opacidad inicial (0). Con la lista dibujándose ese
// instante se alarga y todo el panel parpadea. Pasar un onUpdate obliga a
// Framer a animar por su cuenta, sin ese hueco. Usar en las entradas del panel.
export const sinWaapi = () => {}

export function normalizeAction(raw) {
  if (!raw) return '—'
  const a = String(raw).toLowerCase()
  if (a.startsWith('register_login') || a === 'login') return 'Inició sesión'
  if (a.startsWith('register_logout') || a === 'logout') return 'Cerró sesión'
  if (a.startsWith('admin_create_user')) return 'Creó usuario'
  if (a.startsWith('admin_delete_user')) return 'Eliminó usuario'
  if (a.startsWith('admin_edit_user')) return 'Editó usuario'
  if (a.startsWith('admin_block_user')) return 'Bloqueó usuario'
  if (a.startsWith('admin_unblock_user')) return 'Desbloqueó usuario'
  if (a.startsWith('admin_activate')) return 'Activó usuario'
  if (a.startsWith('admin_deactivate')) return 'Desactivó usuario'
  if (a.startsWith('open_module')) return 'Abrió módulo'
  return String(raw).replace(/_/g, ' ').replace(/:[^ ]+/g, '').trim()
}
