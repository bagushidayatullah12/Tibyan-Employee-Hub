/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#1F6F5B',
          dark: '#155044',
          light: '#2D8B73',
          50: '#F0F7F5',
          100: '#DDEFEA',
          200: '#BDDFD6',
          300: '#94C9BC',
          400: '#5BA996',
          500: '#1F6F5B',
          600: '#1A5F4E',
          700: '#155044',
          800: '#114037',
          900: '#0C3029',
        },
        surface: {
          DEFAULT: '#F3F6F5',
          dark: '#16221F',
          darkElevated: '#1E2D29',
        },
        background: {
          DEFAULT: '#E9EFED',
          dark: '#0F1715',
        },
        appText: {
          DEFAULT: '#17211E',
          muted: '#66736E',
          dark: '#E5EDE9',
          darkMuted: '#8B9E97',
        },
        feedback: {
          success: '#2E8B57',
          warning: '#C48619',
          danger: '#B64747',
          info: '#3977A8',
        },
      },
      fontFamily: {
        latin: ['"Plus Jakarta Sans"', 'sans-serif'],
        arabic: ['"Cairo"', 'sans-serif'],
      },
      boxShadow: {
        'neu-flat': '4px 4px 10px rgba(0, 0, 0, 0.05), -4px -4px 10px rgba(255, 255, 255, 0.8)',
        'neu-pressed': 'inset 2px 2px 5px rgba(0, 0, 0, 0.06), inset -2px -2px 5px rgba(255, 255, 255, 0.7)',
        'neu-dark-flat': '4px 4px 10px rgba(0, 0, 0, 0.4), -3px -3px 8px rgba(35, 52, 47, 0.3)',
        'neu-dark-pressed': 'inset 2px 2px 5px rgba(0, 0, 0, 0.5), inset -2px -2px 5px rgba(35, 52, 47, 0.4)',
      },
    },
  },
  plugins: [],
};
