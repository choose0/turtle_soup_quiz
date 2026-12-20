/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        parchment: '#F4ECD8',
        'parchment-dark': '#E6D9BC',
        walnut: '#2B2118',
        'walnut-light': '#3E3024',
        ink: '#2C221E',
        'antique-gold': '#C59B27',
        burgundy: '#7A1F2B',
        'forest-green': '#1F5A3E',
        'slate-clue': '#6B7280',
      },
      fontFamily: {
        serif: ['"Noto Serif KR"', 'Georgia', 'serif'],
        sans: ['"Noto Sans KR"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
