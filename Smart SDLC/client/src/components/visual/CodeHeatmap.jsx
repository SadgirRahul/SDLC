import React from "react";
import { ResponsiveContainer, Treemap, Tooltip } from "recharts";
import { C } from "../../theme";

const SEVERITY_ORDER = ["critical", "high", "medium", "low"];
// Files with open findings are bright (dark labels); clean files are a quiet green tint (light
// labels), so the problem files stand out.
const FILL = { critical: "#ef4444", high: "#fb923c", medium: "#fbbf24", low: "#fde68a", clean: "#123a2e" };
const LABEL = { clean: "#6ee7b7" };

const FileCell = ({ x, y, width, height, name, severity, open, depth }) => {
  if (depth !== 1 || width <= 0 || height <= 0) return null;
  const label = String(name).split("/").pop();
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} fill={FILL[severity]} stroke={C.surface} strokeWidth={2} rx={3} />
      {width > 54 && height > 26 ? (
        <>
          <text x={x + 5} y={y + 15} fontSize={11} fill={LABEL[severity] || C.onAccent} fontWeight={600}>
            {label.length > Math.floor(width / 6.5) ? `${label.slice(0, Math.max(3, Math.floor(width / 6.5) - 1))}…` : label}
          </text>
          {open ? (
            <text x={x + 5} y={y + 28} fontSize={10} fill={LABEL[severity] || C.onAccent}>
              {open} open
            </text>
          ) : null}
        </>
      ) : null}
    </g>
  );
};

const FileTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="max-w-xs rounded-md border border-line bg-surface px-3 py-2 text-xs shadow-md">
      <p className="font-mono font-semibold text-fg">{p.name}</p>
      <p className="text-dim">
        {p.size} lines · {p.open ? `${p.open} open finding(s), worst ${p.severity}` : "no open findings"}
      </p>
    </div>
  );
};

/** Treemap of source files: area = lines of code, colour = worst open finding. */
const CodeHeatmap = ({ inventory, findings, onSelectFile }) => {
  const files = (inventory?.files || []).filter((f) => f.lines > 0);
  if (!files.length) return null;
  const open = (findings || []).filter((f) => f.state === "open");
  const data = files.map((f) => {
    const mine = open.filter((x) => x.file === f.path);
    const severity = SEVERITY_ORDER.find((s) => mine.some((x) => x.severity === s)) || "clean";
    return { name: f.path, size: f.lines, open: mine.length, severity };
  });
  const hot = data.filter((d) => d.severity === "critical" || d.severity === "high").length;
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-sm font-semibold text-fg">Code heatmap</h3>
        <span className="text-xs text-dim">
          Box size = lines of code · colour = worst open finding · {hot} hot file(s). Click a file to filter its findings.
        </span>
      </div>
      <div className="h-[300px] w-full">
        <ResponsiveContainer>
          <Treemap
            data={data}
            dataKey="size"
            nameKey="name"
            content={<FileCell />}
            isAnimationActive={false}
            onClick={(node) => node?.name && onSelectFile?.(node.name)}
          >
            <Tooltip content={<FileTooltip />} />
          </Treemap>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-wrap gap-3 text-[11px] text-fg-3">
        {["critical", "high", "medium", "low", "clean"].map((s) => (
          <span key={s} className="inline-flex items-center gap-1 capitalize">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: FILL[s] }} /> {s === "clean" ? "no open findings" : s}
          </span>
        ))}
      </div>
    </section>
  );
};

export default CodeHeatmap;
