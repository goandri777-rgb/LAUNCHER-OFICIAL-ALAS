// lower() de SQLite solo pasa a minúscula ASCII: las mayúsculas acentuadas y la Ñ
// se convierten a mano para que ilike se comporte como en Postgres.
const FOLD = 'ÁÉÍÓÚÜÑÀÈÌÒÙÂÊÎÔÛÇ'
export function foldCase(expr) {
  let out = `lower(${expr})`
  for (const ch of FOLD) out = `replace(${out}, '${ch}', '${ch.toLowerCase()}')`
  return out
}
