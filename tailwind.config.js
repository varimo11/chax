/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    // full palette replacement — no Tailwind defaults leak into the wire room
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      ink: '#0C0C0C',
      surface: '#141414',
      bone: {
        DEFAULT: '#F0EBE0',
        2: '#9C9890',
        3: '#5C5953',
      },
      wire: '#C0392B',
      hairline: '#2A2A28',
      twitch: '#8B5FBF',
      kick: '#4FC75A',
      xgray: '#E7E9EA',
    },
    fontFamily: {
      serif: ['"Playfair Display"', 'Georgia', 'serif'],
      mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
    },
    extend: {},
  },
  plugins: [],
}
