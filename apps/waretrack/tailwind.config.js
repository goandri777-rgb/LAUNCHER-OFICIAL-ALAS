/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
      colors: {
        // paleta del Tablero de Facturación Diaria (mismo lenguaje visual en todo el ecosistema ALAS)
        brand: { 50: '#EAF2FA', 100: '#D6E7F6', 200: '#A9CCEB', 300: '#7DB2E0', 400: '#3B8FD4', 500: '#1466B0', 600: '#0B4F8A', 700: '#093F6E', 800: '#073358', 900: '#062B4D' },
        ink: { 900: '#132437', 800: '#22364B', 700: '#34495E', 600: '#4A5B6C', 500: '#5B6B7C', 400: '#8A99A8', 300: '#CBD5E1', 200: '#E2E8F0', 100: '#F1F5F9', 50: '#F8FAFC' },
      },
      boxShadow: { card: '0 1px 2px rgba(19,36,55,.06), 0 6px 20px rgba(19,36,55,.06)', pill: '0 6px 16px rgba(11,79,138,.28)', pop: '0 22px 50px rgba(19,36,55,.18)' },
    },
  },
  plugins: [],
};
