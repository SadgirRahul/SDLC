import React from "react";

const SECTIONS = ["Component", "Entity", "API", "Class", "Use case", "Sequence", "DFD process", "Activity", "Deployment"];
const shade = (n) => (n === 0 ? "bg-slate-100 text-slate-300" : n === 1 ? "bg-emerald-200 text-emerald-900" : n === 2 ? "bg-emerald-400 text-white" : "bg-emerald-600 text-white");

/** Requirements × design element types: how many elements of each type cover each requirement. */
const CoverageHeatmap = ({ coverage, lookup }) => {
  const rows = coverage?.rows || [];
  if (!rows.length) return null;
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-sm font-semibold text-slate-900">Coverage heatmap</h3>
        <span className="text-xs text-slate-500">Darker = more design elements cover the requirement. Red rows have no concrete design.</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-separate border-spacing-1 text-xs">
          <thead>
            <tr>
              <th className="w-20 text-left font-semibold uppercase tracking-wide text-slate-400">Req.</th>
              {SECTIONS.map((s) => (
                <th key={s} className="font-semibold uppercase tracking-wide text-slate-400">
                  {s}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const concrete = r.links.filter((l) => l.concrete !== false);
              return (
                <tr key={r.id}>
                  <td className={`rounded-md px-2 py-1.5 font-mono font-semibold ${concrete.length ? "bg-slate-50 text-slate-700" : "bg-red-500 text-white"}`} title={lookup?.get(r.id)?.description || r.description}>
                    {r.id}
                  </td>
                  {SECTIONS.map((s) => {
                    const hits = concrete.filter((l) => l.section === s);
                    return (
                      <td key={s} className={`rounded-md py-1.5 text-center font-semibold ${shade(hits.length)}`} title={hits.map((h) => h.label).join("\n") || "none"}>
                        {hits.length || ""}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default CoverageHeatmap;
