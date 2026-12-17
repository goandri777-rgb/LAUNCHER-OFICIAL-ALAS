/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
      colors: {
        // azul ALAS pedido por el usuario (10 dic 2026): brand-600 = #0D5B83; escala armada alrededor de ese tono
        brand: { 50: '#EBF4F8', 100: '#D4E8F1', 200: '#A9D0E3', 300: '#73B1CF', 400: '#3A8DB5', 500: '#17729E', 600: '#0D5B83', 700: '#0B4A6B', 800: '#083B55', 900: '#062F44' },
        ink: { 900: '#132437', 800: '#22364B', 700: '#34495E', 600: '#4A5B6C', 500: '#5B6B7C', 400: '#8A99A8', 300: '#CBD5E1', 200: '#E2E8F0', 100: '#F1F5F9', 50: '#F8FAFC' },
      },
      boxShadow: { card: '0 1px 2px rgba(19,36,55,.06), 0 6px 20px rgba(19,36,55,.06)', pill: '0 6px 16px rgba(13,91,131,.28)', pop: '0 22px 50px rgba(19,36,55,.18)' },
    },
  },
  plugins: [],
};
