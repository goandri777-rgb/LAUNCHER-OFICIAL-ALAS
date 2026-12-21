import { PackageOpen, PackagePlus, Wrench, Trash2, Recycle, PenLine, Tag, type LucideIcon } from 'lucide-react';

/** Tipos de tarea: el tipo elegido es el título. Con "OTROS" se explica en la descripción. */
export const TAREA_TIPOS = ['DESCARGA', 'REPOSICIÓN', 'ARREGLO', 'CARGA DE BASURA', 'CARGA DE CHATARRA', 'OTROS'];

export const TIPO_ICONS: Record<string, LucideIcon> = {
  'DESCARGA': PackageOpen, 'REPOSICIÓN': PackagePlus, 'ARREGLO': Wrench,
  'CARGA DE BASURA': Trash2, 'CARGA DE CHATARRA': Recycle, 'OTROS': PenLine,
};

/** Ícono del tipo según el título (títulos libres viejos: etiqueta genérica). */
export const iconoTipo = (titulo: string | null | undefined): LucideIcon =>
  TIPO_ICONS[String(titulo ?? '').trim().toUpperCase()] ?? Tag;
