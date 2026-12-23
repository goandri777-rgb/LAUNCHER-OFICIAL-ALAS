import {
  UsersRound,
  FileCheck2,
  Trash2,
  Store,
  PackageCheck,
  Boxes,
  Box,
  Settings2,
  Truck,
  BarChart3,
  ReceiptText,
  HardHat,
  CalendarDays,
  Warehouse,
  ClipboardList,
} from 'lucide-react'

export const MODULE_ICONS = {
  calendario:   CalendarDays, // Calendario · Incidencias · Acuses
  personal:     UsersRound,   // Vacaciones · Estibadores FOX · Horarios
  'estibadores-bg': HardHat,  // Control de Estibadores BG (dentro del Módulo Personal)
  acuses:       FileCheck2,
  borrados:     Trash2,
  pedidos:      Store,
  recepcion:    PackageCheck,
  inventario:   Boxes,
  'control-facturas':  ReceiptText,
  flete:              Truck,
  'calculadora-flete': Truck,
  'productividad-picking': BarChart3,
  'monitoreo-pedidos': ClipboardList,
  waretrack:          Warehouse,     // mapa 3D de almacenes
  admin:        Settings2,
}

export const getModuleIcon = (key) => MODULE_ICONS[key] || Box
