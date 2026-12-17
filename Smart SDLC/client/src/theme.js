/*
 * The dark-console palette for places that need real colour values (SVG, charts, canvas).
 * Mirrors the CSS variables in index.css; keep the two in step.
 */
export const C = {
  canvas: "#0b0d12",
  surface: "#12151c",
  subtle: "#161a23",
  muted: "#1d222d",
  line: "#232836",
  lineStrong: "#2e3546",
  fg: "#e6e8ee",
  fg2: "#c4cad6",
  fg3: "#a3abbb",
  dim: "#8b93a7",
  faint: "#7a8296",
  ghost: "#4b5468",
  accent: "#38bdf8",
  accentHover: "#7dd3fc",
  onAccent: "#0b0d12",
};

/** Status colours, bright enough for dark backgrounds and for dark text on top of them. */
export const S = {
  good: "#34d399",
  warn: "#fbbf24",
  bad: "#f87171",
  critical: "#f87171",
  high: "#fb923c",
  medium: "#fbbf24",
  low: "#94a3b8",
  info: "#38bdf8",
  ai: "#a78bfa",
  none: "#4b5468",
};

/** Dark tints for chart bands (gauge zones, empty rings). */
export const TINT = {
  bad: "#3b1a1e",
  warn: "#3a2d12",
  good: "#0f3227",
};

/** Mid-tone categorical palette for filled tiles with light labels. */
export const CATEGORY = ["#0369a1", "#047857", "#6d28d9", "#0e7490", "#b45309", "#be185d", "#0f766e", "#4338ca", "#4d7c0f", "#c2410c"];
