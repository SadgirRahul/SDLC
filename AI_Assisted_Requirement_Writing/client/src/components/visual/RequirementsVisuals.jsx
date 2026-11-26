import React from "react";
import { ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, PieChart, Pie, Cell, Tooltip, Treemap } from "recharts";

const PRIORITY_COLOR = { High: "#dc2626", Medium: "#f59e0b", Low: "#64748b" };
const PALETTE = ["#185fa5", "#1d9e75", "#7c3aed", "#0ea5e9", "#f59e0b", "#ec4899", "#14b8a6", "#6366f1", "#84cc16", "#f97316"];

const Panel = ({ title, hint, children }) => (
  <section className="flex min-w-0 flex-col gap-1 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
    {hint ? <p className="text-[11px] text-slate-500">{hint}</p> : null}
    {children}
  </section>
);

const TreeCell = ({ x, y, width, height, name, size, index }) => {
  if (width <= 0 || height <= 0) return null;
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} fill={PALETTE[index % PALETTE.length]} stroke="#fff" strokeWidth={2} rx={4} />
      {width > 60 && height > 28 ? (
        <>
          <text x={x + 6} y={y + 16} fontSize={11} fill="#fff" fontWeight={600}>
            {String(name).length > Math.floor(width / 7) ? `${String(name).slice(0, Math.floor(width / 7) - 1)}…` : name}
          </text>
          <text x={x + 6} y={y + 30} fontSize={10} fill="#e0f2fe">
            {size}
          </text>
        </>
      ) : null}
    </g>
  );
};

/** Quality radar, priority donut and category treemap for a requirement set. */
const RequirementsVisuals = ({ requirements }) => {
  const fr = requirements?.functional_requirements || [];
  const nfr = requirements?.non_functional_requirements || [];
  const all = [...fr, ...nfr];
  if (!all.length) return null;
  const b = requirements?.qualityScorecard?.breakdown || {};
  const radar = [
    { axis: "Testability", value: b.testability ?? 0 },
    { axis: "Specificity", value: b.specificity ?? 0 },
    { axis: "Clarity", value: b.clarity ?? 0 },
    { axis: "Coverage", value: b.coverage ?? 0 },
  ];
  const priority = ["High", "Medium", "Low"].map((p) => ({ name: p, value: all.filter((r) => r.priority === p).length })).filter((d) => d.value);
  const categories = Object.entries(all.reduce((m, r) => ((m[r.category || "General"] = (m[r.category || "General"] || 0) + 1), m), {}))
    .map(([name, size]) => ({ name, size }))
    .sort((a, b2) => b2.size - a.size);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Panel title="Quality profile" hint={`Completeness score ${requirements?.qualityScorecard?.overall ?? "—"}%`}>
        <div className="h-[210px]">
          <ResponsiveContainer>
            <RadarChart data={radar} outerRadius="58%" margin={{ top: 8, right: 34, bottom: 8, left: 34 }}>
              <PolarGrid stroke="#e2e8f0" />
              <PolarAngleAxis dataKey="axis" tick={{ fontSize: 10, fill: "#475569" }} />
              <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
              <Radar dataKey="value" stroke="#185fa5" fill="#185fa5" fillOpacity={0.35} />
              <Tooltip formatter={(v) => `${v}%`} />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      </Panel>
      <Panel title="Priority mix" hint={`${fr.length} functional · ${nfr.length} non-functional`}>
        <div className="relative h-[210px]">
          <ResponsiveContainer>
            <PieChart>
              <Pie data={priority} dataKey="value" nameKey="name" innerRadius={52} outerRadius={82} paddingAngle={3}>
                {priority.map((d) => (
                  <Cell key={d.name} fill={PRIORITY_COLOR[d.name]} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl font-bold text-slate-900">{all.length}</span>
            <span className="text-[10px] uppercase tracking-wide text-slate-500">requirements</span>
          </div>
        </div>
        <div className="flex justify-center gap-3 text-[11px] text-slate-600">
          {priority.map((d) => (
            <span key={d.name} className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: PRIORITY_COLOR[d.name] }} /> {d.name} {d.value}
            </span>
          ))}
        </div>
      </Panel>
      <Panel title="Categories" hint="Box size = number of requirements">
        <div className="h-[226px]">
          <ResponsiveContainer>
            <Treemap data={categories} dataKey="size" nameKey="name" content={<TreeCell />} isAnimationActive={false}>
              <Tooltip />
            </Treemap>
          </ResponsiveContainer>
        </div>
      </Panel>
    </div>
  );
};

export default RequirementsVisuals;
