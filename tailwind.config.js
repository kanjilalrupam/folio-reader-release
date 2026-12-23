export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        serif: ['Lora', 'Georgia', 'Cambria', 'Times New Roman', 'serif'],
      },
      colors: {
        paper: {
          50: '#faf7f2',
          100: '#f3ede2',
          200: '#e6dccb',
          300: '#d4c5ab',
          700: '#4a4035',
          800: '#2d2620',
          900: '#1c1814',
          950: '#120f0c',
        },
      },
    },
  },
  plugins: [],
}
