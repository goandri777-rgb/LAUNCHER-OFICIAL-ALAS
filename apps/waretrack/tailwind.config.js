/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
      colors: {
        brand: { 50: '#EEF4FF', 100: '#DCE7FF', 200: '#B9CEFF', 400: '#5B86F5', 500: '#2F5FE8', 600: '#1F48D1', 700: '#1A3AA8', 900: '#0F1F5C' },
        ink: { 900: '#0F172A', 700: '#334155', 500: '#64748B', 400: '#94A3B8', 200: '#E2E8F0', 100: '#F1F5F9', 50: '#F8FAFC' },
      },
      boxShadow: { card: '0 8px 24px -12px rgba(15,23,42,.18), 0 1px 2px rgba(15,23,42,.06)' },
    },
  },
  plugins: [],
};
