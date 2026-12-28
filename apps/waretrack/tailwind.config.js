/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // sin backdrop-blur: el desenfoque sobre el mapa 3D obliga a recomponer en cada cuadro (60 → 41 FPS en GT 710)
  corePlugins: { backdropBlur: false },
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
      colors: {
        surface: { DEFAULT: 'var(--surface)', 2: 'var(--surface-2)', tint: 'var(--surface-tint)' }, line: { DEFAULT: 'var(--line)', strong: 'var(--line-strong)' }, page: { 1: 'var(--page-1)', 2: 'var(--page-2)' },
        // azul ALAS pedido por el usuario (10 dic 2026): brand-600 = #0D5B83; escala armada alrededor de ese tono
        brand: { 50: '#EBF4F8', 100: '#D4E8F1', 200: '#A9D0E3', 300: '#73B1CF', 400: '#3A8DB5', 500: '#17729E', 600: '#0D5B83', 700: '#0B4A6B', 800: '#083B55', 900: '#062F44' },
        ink: { 900: '#132437', 800: '#22364B', 700: '#34495E', 600: '#4A5B6C', 500: '#5B6B7C', 400: '#8A99A8', 300: '#CBD5E1', 200: '#E2E8F0', 100: '#F1F5F9', 50: '#F8FAFC' },
      },
      // ink-400 como texto daba 2,9:1 sobre blanco: solo para texto (text-, placeholder:text-) pasa a --text-3; bg/ring/border no cambian
      textColor: { ink: { 400: 'var(--text-3)' } },
      // escala de paneles: 11 / 12 / 13 (nada por debajo de 11 px); alto de línea sin unidad para que se herede bien
      fontSize: { caption: ['11px', '1.45'], meta: ['12px', '1.5'], body: ['13px', '1.5'] },
      borderRadius: { lg: 'var(--r1)', xl: 'var(--r2)', '2xl': 'var(--r3)' },
      boxShadow: { e1: 'var(--e1)', e2: 'var(--e2)', e3: 'var(--e3)', card: 'var(--e1)', pop: 'var(--e3)', pill: '0 6px 16px -4px rgba(13,91,131,.32)' },
      transitionDuration: { 1: 'var(--t1)', 2: 'var(--t2)', 3: 'var(--t3)' },
      transitionTimingFunction: { wt: 'var(--ease)' },
    },
  },
  // bajo: = ventana de menos de 720 px de alto. Va como variante y no en screens: un screen con raw apaga las variantes max-*
  plugins: [({ addVariant }) => addVariant('bajo', '@media (max-height: 719px)')],
};
