/** @type {import('tailwindcss').Config} */
const defaults = require("tailwindcss/colors");

/*
 * Dark developer-console theme.
 *
 * Neutrals are named by role (surface, line, fg, dim, …) and read CSS variables from
 * src/index.css, so the whole palette lives in one place.
 *
 * Hue scales (red, emerald, sky, …) are INVERTED: 50 ↔ 950, 100 ↔ 900, … 400 ↔ 600.
 * The app's status chips are written the light-theme way (bg-emerald-50 text-emerald-700
 * border-emerald-200); inverted, the same classes give dark tinted chips with light text,
 * and solid fills (bg-emerald-600) become the brighter tone that reads well on a dark page.
 */
const HUES = [
  "red", "orange", "amber", "yellow", "lime", "green", "emerald", "teal",
  "cyan", "sky", "blue", "indigo", "violet", "purple", "fuchsia", "pink", "rose",
];
const invert = (scale) => ({
  50: scale[950], 100: scale[900], 200: scale[800], 300: scale[700], 400: scale[600],
  500: scale[500],
  600: scale[400], 700: scale[300], 800: scale[200], 900: scale[100], 950: scale[50],
});
const token = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

module.exports = {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ...Object.fromEntries(HUES.map((h) => [h, invert(defaults[h])])),
        // Surfaces, darkest to lightest
        canvas: token("canvas"), // page background
        surface: token("surface"), // cards, panels
        subtle: token("subtle"), // panel inside a card, hover row
        muted: token("muted"), // chips, tracks, pressed
        // Lines
        "line-soft": token("line-soft"),
        line: token("line"),
        "line-strong": token("line-strong"),
        // Text, brightest to faintest
        fg: { DEFAULT: token("fg"), 2: token("fg-2"), 3: token("fg-3") },
        dim: token("dim"),
        faint: token("faint"),
        ghost: token("ghost"),
        // Accent (buttons, links, focus) and text on solid fills
        accent: { DEFAULT: token("accent"), hover: token("accent-hover") },
        "on-accent": token("on-accent"),
        // One colour per lifecycle phase
        phase: {
          requirements: token("ph-requirements"),
          design: token("ph-design"),
          development: token("ph-development"),
          testing: token("ph-testing"),
          deployment: token("ph-deployment"),
          maintenance: token("ph-maintenance"),
          overview: token("ph-overview"),
        },
      },
      fontFamily: {
        sans: ['"Geist Variable"', "system-ui", "Segoe UI", "sans-serif"],
        mono: ['"Geist Mono Variable"', "ui-monospace", "Cascadia Mono", "Consolas", "monospace"],
      },
      boxShadow: {
        soft: "0 10px 30px rgba(0, 0, 0, 0.35)",
        glow: "0 0 0 1px rgb(var(--c-accent) / 0.35), 0 0 24px -4px rgb(var(--c-accent) / 0.45)",
      },
      borderRadius: {
        "2xl": "1rem",
      },
      keyframes: {
        "phase-pulse": {
          "0%, 100%": { boxShadow: "0 0 0 0 rgb(var(--pulse) / 0.55)" },
          "50%": { boxShadow: "0 0 0 6px rgb(var(--pulse) / 0)" },
        },
        "bar-grow": { from: { transform: "scaleX(0)" }, to: { transform: "scaleX(1)" } },
        "rise-in": { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "none" } },
        // Wipes an element in from the left without squashing text inside it.
        "bar-reveal": { from: { clipPath: "inset(0 100% 0 0)" }, to: { clipPath: "inset(0 0 0 0)" } },
        // SVG strokes drawn with pathLength="100": animates from empty to the element's own dash offset.
        draw: { from: { strokeDashoffset: "100" } },
        // Gauge needle: sweeps from 0 to the element's own rotation.
        "needle-sweep": { from: { transform: "rotate(0deg)" } },
      },
      animation: {
        "phase-pulse": "phase-pulse 2s ease-in-out infinite",
        "bar-grow": "bar-grow 0.9s cubic-bezier(.2,.8,.2,1) both",
        "rise-in": "rise-in 0.35s ease-out both",
        "bar-reveal": "bar-reveal 1s cubic-bezier(.2,.8,.2,1) backwards",
        draw: "draw 1.1s cubic-bezier(.2,.8,.2,1) backwards",
        "needle-sweep": "needle-sweep 1.1s cubic-bezier(.2,.8,.2,1) backwards",
      },
    },
  },
  plugins: [],
};
