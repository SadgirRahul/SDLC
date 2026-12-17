import React from "react";
import { C, S, TINT } from "../../theme";
import CountUp from "./CountUp";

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
  const tone = v >= bands[1] ? S.good : v >= bands[0] ? S.warn : S.bad;
  return (
    <svg width="100%" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${label || "Score"}: ${Math.round(v)} out of 100`} style={{ maxWidth: size }}>
      <path d={arc(0, bands[0])} stroke={TINT.bad} strokeWidth="16" fill="none" />
      <path d={arc(bands[0], bands[1])} stroke={TINT.warn} strokeWidth="16" fill="none" />
      <path d={arc(bands[1], 100)} stroke={TINT.good} strokeWidth="16" fill="none" />
      {v > 0 ? (
        <path
          d={arc(0, Math.max(0.5, v))}
          stroke={tone}
          strokeWidth="16"
          fill="none"
          strokeLinecap="round"
          pathLength="100"
          strokeDasharray="100"
          strokeDashoffset="0"
          className="animate-draw"
        />
      ) : null}
      {/* Drawn pointing at 0 and rotated to the value, so it can sweep in. */}
      <line
        x1={cx}
        y1={cy}
        x2={cx - (r - 14)}
        y2={cy}
        stroke={C.fg}
        strokeWidth="3"
        strokeLinecap="round"
        className="animate-needle-sweep"
        style={{ transform: `rotate(${v * 1.8}deg)`, transformOrigin: `${cx}px ${cy}px` }}
      />
      <circle cx={cx} cy={cy} r="7" fill={C.fg} />
      {[0, 50, 100].map((t) => {
        const [tx, ty] = point(t, r + 14);
        return (
          <text key={t} x={tx} y={ty + 4} textAnchor="middle" fontSize="10" fill={C.faint}>
            {t}
          </text>
        );
      })}
      <text x={cx} y={cy + 30} textAnchor="middle" fontSize="26" fontWeight="700" fill={tone}>
        <CountUp value={Math.round(v)} />
      </text>
      {label ? (
        <text x={cx} y={cy + 45} textAnchor="middle" fontSize="10" fontWeight="600" fill={C.dim} letterSpacing="0.08em">
          {String(label).toUpperCase()}
        </text>
      ) : null}
      {sublabel ? (
        <text x={cx} y={cy + 58} textAnchor="middle" fontSize="10" fill={C.faint}>
          {sublabel}
        </text>
      ) : null}
    </svg>
  );
};

export default Gauge;
