import React from "react";

/**
 * Semicircle speedometer gauge (0-100) with red / amber / green bands and a needle.
 * @param {{ value: number, label?: string, sublabel?: string, bands?: [number, number], size?: number }} props
 *   bands: [warnFrom, goodFrom], default [50, 80]
 */
const Gauge = ({ value = 0, label, sublabel, bands = [50, 80], size = 220 }) => {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  const w = size;
  const r = w / 2 - 30; // room for the 0/50/100 labels
  const cx = w / 2;
  const cy = r + 26;
  const h = cy + 62; // below the pivot: value, label, sub-label
  const point = (pct, radius = r) => {
    const a = Math.PI * (1 - pct / 100);
    return [cx + radius * Math.cos(a), cy - radius * Math.sin(a)];
  };
  const arc = (from, to) => {
    const [x1, y1] = point(from);
    const [x2, y2] = point(to);
    return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
  };
  const [nx, ny] = point(v, r - 14);
  const tone = v >= bands[1] ? "#059669" : v >= bands[0] ? "#d97706" : "#dc2626";
  return (
    <svg width="100%" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${label || "Score"}: ${Math.round(v)} out of 100`} style={{ maxWidth: size }}>
      <path d={arc(0, bands[0])} stroke="#fecaca" strokeWidth="16" fill="none" />
      <path d={arc(bands[0], bands[1])} stroke="#fde68a" strokeWidth="16" fill="none" />
      <path d={arc(bands[1], 100)} stroke="#a7f3d0" strokeWidth="16" fill="none" />
      {v > 0 ? <path d={arc(0, Math.max(0.5, v))} stroke={tone} strokeWidth="16" fill="none" strokeLinecap="round" /> : null}
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
      <circle cx={cx} cy={cy} r="7" fill="#0f172a" />
      {[0, 50, 100].map((t) => {
        const [tx, ty] = point(t, r + 14);
        return (
          <text key={t} x={tx} y={ty + 4} textAnchor="middle" fontSize="10" fill="#94a3b8">
            {t}
          </text>
        );
      })}
      <text x={cx} y={cy + 30} textAnchor="middle" fontSize="26" fontWeight="700" fill={tone}>
        {Math.round(v)}
      </text>
      {label ? (
        <text x={cx} y={cy + 45} textAnchor="middle" fontSize="10" fontWeight="600" fill="#64748b" letterSpacing="0.08em">
          {String(label).toUpperCase()}
        </text>
      ) : null}
      {sublabel ? (
        <text x={cx} y={cy + 58} textAnchor="middle" fontSize="10" fill="#94a3b8">
          {sublabel}
        </text>
      ) : null}
    </svg>
  );
};

export default Gauge;
