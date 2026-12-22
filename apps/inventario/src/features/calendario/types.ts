export type TareaEstado = 'Pendiente' | 'En curso' | 'Hecho';

export const TAREA_ESTADOS: TareaEstado[] = ['Pendiente', 'En curso', 'Hecho'];

/** Depósitos / almacenes que se administran por separado. */
export const DEPOSITOS = ['Depósito Central', 'Fábrica', 'Depósito Luque Sanber'] as const;
export type Deposito = typeof DEPOSITOS[number];

/** Almacén que se divide en sectores (sub-filtro y dato obligatorio al cargar). */
export const DEPOSITO_CON_SECTORES = 'Fábrica';
/** Sectores dentro de Fábrica. */
export const SECTORES_FABRICA = ['Depósito', 'Fábrica', 'Metalúrgica', 'Reclamos', 'Trabajo nocturno', 'Notas'] as const;
export function tieneSectores(deposito: string | null | undefined): boolean {
  return deposito === DEPOSITO_CON_SECTORES;
}

export function estadoKey(e: string | null | undefined): 'pendiente' | 'en_curso' | 'hecho' {
  const n = String(e ?? '').toLowerCase();
  if (n.includes('curso') || n.includes('proceso')) return 'en_curso';
  if (n.includes('hech') || n.includes('complet') || n.includes('termin')) return 'hecho';
  return 'pendiente';
}

export interface Tarea {
  id: number;
  titulo: string;
  descripcion: string | null;
  fecha: string;            // YYYY-MM-DD
  hora: string | null;      // HH:MM
  responsable: string | null;
  deposito: string | null;
  sector?: string | null;   // solo Fábrica
  estado: TareaEstado | string;
  usuario: string | null;
  orden: number | null;
  created_at: string;
}

export interface NuevaTarea {
  titulo: string;
  descripcion?: string | null;
  fecha: string;
  hora?: string | null;
  responsable?: string | null;
  deposito?: string | null;
  sector?: string | null;
  estado: string;
  usuario?: string | null;
  orden?: number | null;
}
