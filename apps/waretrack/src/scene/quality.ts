/* Perfil gráfico: siempre Rendimiento ("bajo"), sin selector (pedido del usuario, 28 dic 2026). Lo que haya quedado guardado en un
 * equipo de cuando se podía elegir no cuenta. Los niveles medio y alto siguen en Scene.tsx solo para comparar en pruebas, con
 * `?q=bajo|medio|alto` en la dirección. */
export type Level = 'bajo' | 'medio' | 'alto';
export const LEVEL: Level = ((typeof location === 'undefined' ? null : location.search.match(/[?&]q=(bajo|medio|alto)/)?.[1]) as Level | null | undefined) ?? 'bajo';
