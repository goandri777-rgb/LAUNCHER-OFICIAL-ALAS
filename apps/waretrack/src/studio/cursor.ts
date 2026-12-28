/** Forma del puntero sobre el mapa mientras se edita (mano, agarrar), también con el cursor de ALAS. */
let now: string | null = null;
export function hint(k: 'link' | 'grab' | null) {
  if (k === now) return; now = k; document.body.style.cursor = k === 'link' ? 'pointer' : k === 'grab' ? 'grabbing' : '';
  (window as unknown as { AlasCursor?: { hint: (k: string | null) => void } }).AlasCursor?.hint(k);
}
