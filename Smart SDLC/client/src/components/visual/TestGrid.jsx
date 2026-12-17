import React from "react";
import { C, S } from "../../theme";
import CountUp from "./CountUp";

const COLOR = { passed: "bg-emerald-500", failed: "bg-red-500", error: "bg-red-800", skipped: "bg-line-strong" };

/** Ring chart of the pass rate. */
export const PassRing = ({ passed = 0, total = 0, size = 150 }) => {
  const pct = total ? passed / total : 0;
  const r = size / 2 - 12;
  const tone = pct >= 0.9 ? S.good : pct >= 0.6 ? S.warn : S.bad;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${passed} of ${total} tests passed`}>
      <circle cx={size / 2} cy={size / 2} r={r} stroke={C.muted} strokeWidth="14" fill="none" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={tone}
        strokeWidth="14"
        fill="none"
        strokeLinecap="round"
        pathLength="100"
        strokeDasharray="100"
        strokeDashoffset={100 - pct * 100}
        className={pct > 0 ? "animate-draw" : "hidden"}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="47%" textAnchor="middle" fontSize="26" fontWeight="700" fill={tone}>
        <CountUp value={Math.round(pct * 100)} />%
      </text>
      <text x="50%" y="62%" textAnchor="middle" fontSize="11" fill={C.dim}>
        {passed}/{total} passed
      </text>
    </svg>
  );
};

/** Every executed test as a coloured square, grouped by the requirement it verifies. */
const TestGrid = ({ results, lookup, onSelect }) => {
  if (!results?.length) return null;
  const groups = new Map();
  results.forEach((t) => {
    const key = t.requirementIds?.[0] || "Untagged";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  });
  const sorted = [...groups].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
  return (
    <div className="flex flex-col gap-2">
      {sorted.map(([req, tests]) => {
        const failed = tests.filter((t) => t.status === "failed" || t.status === "error").length;
        return (
          <div key={req} className="flex items-center gap-3">
            <span className={`w-16 shrink-0 font-mono text-xs font-semibold ${failed ? "text-red-600" : "text-emerald-700"}`} title={lookup?.get(req)?.description || req}>
              {req}
            </span>
            <div className="flex flex-wrap gap-1">
              {tests.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelect?.(t)}
                  title={`${t.status.toUpperCase()}: ${t.title}`}
                  className={`h-5 w-5 rounded-sm ${COLOR[t.status] || COLOR.skipped} transition hover:scale-125 hover:ring-2 hover:ring-ghost`}
                  aria-label={`${t.title}: ${t.status}`}
                />
              ))}
            </div>
            <span className="ml-auto shrink-0 text-[11px] text-dim">
              {tests.length - failed}/{tests.length}
            </span>
          </div>
        );
      })}
      <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-dim">
        {[
          ["passed", "Passed"],
          ["failed", "Failed"],
          ["error", "Could not run"],
          ["skipped", "Skipped"],
        ].map(([k, l]) => (
          <span key={k} className="inline-flex items-center gap-1">
            <span className={`h-3 w-3 rounded-sm ${COLOR[k]}`} /> {l}
          </span>
        ))}
      </div>
    </div>
  );
};

export default TestGrid;
