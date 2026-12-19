/** @type {import('tailwindcss').Config} */
// Colors resolve through CSS custom properties so light/dark themes swap
// without touching components. Values are "r g b" triplets defined in index.css.
const v = (name) => `rgb(var(--c-${name}) / <alpha-value>)`

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        paper: v('paper'),
        surface: v('surface'),
        ivory: v('ivory'),
        sand: v('sand'),
        line: v('line'),
        lineSoft: v('lineSoft'),
        ink: v('ink'),
        inkSoft: v('inkSoft'),
        muted: v('muted'),
        navy: v('navy'),
        navyDeep: v('navyDeep'),
        accent: v('accent'),
        accentSoft: v('accentSoft'),
        sage: v('sage'),
        sageSoft: v('sageSoft'),
        amber: v('amber'),
        amberSoft: v('amberSoft'),
        brick: v('brick'),
        brickSoft: v('brickSoft'),
        slateblue: v('slateblue'),
        cream: v('cream'),
      },
      fontFamily: {
        serif: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Archivo', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(15,23,42,0.06)',
        lift: '0 2px 6px rgba(15,23,42,0.10)',
        folder: '0 1px 2px rgba(15,23,42,0.08)',
        dossier: '0 8px 30px -12px rgba(15,23,42,0.28)',
      },
      letterSpacing: {
        micro: '0.14em',
      },
    },
  },
  plugins: [],
}
