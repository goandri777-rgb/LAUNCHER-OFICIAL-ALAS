/* Mapa quieto mientras una tabla grande entra o sale (28 dic 2026, pedido del usuario: "transiciones fluidas a 60 FPS").
 * Fundir una tabla a pantalla completa y dibujar el 3D a la vez no entra en 16 ms en una placa modesta. Mientras dura el
 * fundido el lienzo queda como imagen fija: se ve igual (nada se está moviendo) y toda la placa es para la tabla.
 * Lo maneja <Freeze> dentro del lienzo; acá no hay dependencias para que lo pueda usar la interfaz. */
let on = false; const subs = new Set<() => void>();
export const frozen = () => on;
export function freeze(v: boolean) { if (v === on) return; on = v; subs.forEach(f => f()); }
export const onFreeze = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
