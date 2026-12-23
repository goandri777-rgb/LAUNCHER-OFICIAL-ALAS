/* Tema "juguete / clay" (10 dic 2026, brief de dirección de arte del usuario).
 * Paleta cerrada y materiales PLANOS: sin texturas, rugosidad 0,85, metal 0. Las formas se marcan con relieve real
 * (nervaduras, escalones, remates redondeados), no con dibujos en una textura.
 * Piloto en Luque-Sanber aprobado (10 dic 2026): ahora en los dos depósitos (LSB, CEN), la fábrica (FAB), el showroom,
 * las murallas y las calles.
 * 23 dic 2026: paleta de la imagen de referencia del usuario ("ASÍ QUIERO", mapa de WareTrack): pisos lavanda claro, muros de
 * chapa clara con marcos azules, techo azul claro y demarcación naranja suave. Reemplaza a los pisos grises del 10 dic.
 * Reglas del usuario que siguen vigentes: sin árboles, pasto, edificios de fondo, estacionamientos, personas ni logos
 * en los edificios. */
import type { Warehouse } from '../domain/types';

/** Depósitos con el estilo nuevo. ?notoy en la URL lo apaga (comparar antes/después). */
export const TOY_SITES: ReadonlySet<string> = new Set(typeof location !== 'undefined' && /[?&]notoy\b/.test(location.search) ? [] : ['LSB', 'CEN', 'FAB']);
/** Estilo juguete encendido (calles, murallas: lo que no es de un depósito). */
export const TOY_ON = TOY_SITES.size > 0;
/** Almacén de fábrica con el estilo juguete. */
export const TOY_FAB = TOY_SITES.has('FAB');
export const isToy = (W: Pick<Warehouse, 'id'>) => TOY_SITES.has(W.id);

/** Rugosidad única del estilo (mate, sin brillo especular). */
export const TOY_R = 0.85;

export const TP = {
  /** azul ALAS (12 dic 2026: la misma escala que los filtros, brand-500/600): muros */ blue: '#E9EEFC',
  /** nervaduras en relieve: gris (12 dic 2026, el celeste se veía como neón) */ rib: '#D8E1F6',
  /** techo liso */ roof: '#7DB0FA',
  /** escalón de la cumbrera (lucernario corrido) */ roofStep: '#6CA3F7',
  /** blanco luminoso: fachada de muelles, remates */ white: '#F1F5FE',
  /** piso interior */ floor: '#E8EEFB',
  /** hoja del portón seccional y sus juntas */ door: '#E6ECF5', doorGroove: '#C3CEDF',
  /** muralla de ladrillo: terracota plano (sin dibujo de hiladas) */ brick: '#C48A6D',
  /** madera del pallet: clara, para que se distinga de las cajas */ wood: '#D9AE78',
  /** cajas de cartón kraft (foto de referencia del usuario, 10 dic 2026). Sin cajas azules. */ carton: ['#E8CBA6', '#E3C39B', '#ECD2B0', '#E5C7A1'],
} as const;
