import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
// Modo noche: agrega al CSS su versión oscura (ver scripts/noche/postcss-noche.mjs).
import noche from './scripts/noche/postcss-noche.mjs';

export default {
  plugins: [tailwindcss, autoprefixer, noche()],
};
