/* Tema "juguete / clay" (10 dic 2026, brief de dirección de arte del usuario).
 * Paleta cerrada y materiales PLANOS: sin texturas, rugosidad 0,85, metal 0. Las formas se marcan con relieve real
 * (nervaduras, escalones, remates redondeados), no con dibujos en una textura.
 * Piloto: solo Luque-Sanber (WH-02). Cuando el usuario lo apruebe se extiende a Central y Fábrica (TOY_SITES).
 * Reglas del usuario que siguen vigentes: sin árboles, pasto, edificios de fondo, estacionamientos, personas ni logos
 * en los edificios. */
import type { Warehouse } from '../domain/types';

/** Depósitos con el estilo nuevo. ?notoy en la URL lo apaga (comparar antes/después). */
export const TOY_SITES: ReadonlySet<string> = new Set(typeof location !== 'undefined' && /[?&]notoy\b/.test(location.search) ? [] : ['LSB']);
export const isToy = (W: Pick<Warehouse, 'id'>) => TOY_SITES.has(W.id);

/** Rugosidad única del estilo (mate, sin brillo especular). */
export const TOY_R = 0.85;

export const TP = {
  /** azul ALAS saturado: muros */ blue: '#2F6BF0',
  /** nervaduras en relieve: un punto más claras para que tomen la luz */ rib: '#4A80F4',
  /** techo liso */ roof: '#2C66EC',
  /** escalón de la cumbrera (lucernario corrido) */ roofStep: '#2257D6',
  /** blanco luminoso: fachada de muelles, remates */ white: '#FBFCFF',
  /** celeste muy claro: terreno del predio */ sky: '#E6EFFB',
  /** gris azulado claro: patio y asfalto */ yard: '#D5DFEC',
  /** piso interior */ floor: '#EEF2F8',
  /** hoja del portón seccional y sus juntas */ door: '#E6ECF5', doorGroove: '#C3CEDF',
  /** madera del pallet */ wood: '#D8A46A',
  /** cajas de cartón (cálidas) */ carton: ['#EEBF83', '#E5B275', '#F2C994', '#E9B97F'],
  /** cajas azules (plásticas) */ boxBlue: ['#3B79F2', '#5A8FF6'],
} as const;
