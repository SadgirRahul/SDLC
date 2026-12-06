import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ResponsiveContainer, Sankey, Tooltip } from "recharts";
import { AlertOctagon, ArrowRight, CheckCircle2, ClipboardList, Code2, FlaskConical, Loader2, Network, PenTool, Rocket, Wrench, XCircle } from "lucide-react";
import axios from "axios";
import Gauge from "../../components/visual/Gauge";
import ReqChips from "../../components/design/ReqChips";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

const COLORS = {
  High: "#dc2626",
  Medium: "#f59e0b",
  Low: "#64748b",
  Implemented: "#10b981",
  Partial: "#f59e0b",
  Missing: "#ef4444",
  "Not assessed": "#cbd5e1",
  Passing: "#059669",
  Failing: "#dc2626",
  "Manual check": "#0ea5e9",
  "No test": "#94a3b8",
};

const CODE_LABEL = { implemented: "Implemented", partial: "Partial", missing: "Missing", unknown: "Not assessed" };
const TEST_LABEL = { passing: "Passing", failing: "Failing", manual: "Manual check", untested: "No test" };

/** Priority → code status → test status, as Sankey nodes and links. */
const sankeyData = (rows) => {
  const stages = [["High", "Medium", "Low"], Object.values(CODE_LABEL), Object.values(TEST_LABEL)];
  const nodes = [];
  const index = new Map();
  stages.forEach((names, s) =>
    names.forEach((name) => {
      index.set(`${s}:${name}`, nodes.length);
      nodes.push({ name, stage: s });
    })
  );
  const counts = new Map();
  const bump = (a, b) => counts.set(`${a}|${b}`, (counts.get(`${a}|${b}`) || 0) + 1);
  rows.forEach((r) => {
    const p = ["High", "Medium", "Low"].includes(r.priority) ? r.priority : "Medium";
    const c = CODE_LABEL[r.code?.status] || "Not assessed";
    const t = TEST_LABEL[r.tests?.status] || "No test";
    bump(index.get(`0:${p}`), index.get(`1:${c}`));
    bump(index.get(`1:${c}`), index.get(`2:${t}`));
  });
  const links = [...counts].map(([k, value]) => {
    const [source, target] = k.split("|").map(Number);
    return { source, target, value };
  });
  // Drop nodes that no link touches, then re-index.
  const used = new Set(links.flatMap((l) => [l.source, l.target]));
  const keep = nodes.map((n, i) => (used.has(i) ? i : -1)).filter((i) => i >= 0);
  const remap = new Map(keep.map((old, i) => [old, i]));
  return { nodes: keep.map((i) => nodes[i]), links: links.map((l) => ({ ...l, source: remap.get(l.source), target: remap.get(l.target) })) };
};

const SankeyNode = ({ x, y, width, height, payload }) => {
  const color = COLORS[payload.name] || "#94a3b8";
  const right = payload.stage === 2;
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} fill={color} rx={3} />
      <text
        x={right ? x - 8 : x + width + 8}
        y={y + height / 2}
        textAnchor={right ? "end" : "start"}
        dominantBaseline="middle"
        fontSize={12}
        fill="#1e293b"
        fontWeight={600}
      >
        {payload.name} ({payload.value})
      </text>
    </g>
  );
};

const CELL = {
  good: "bg-emerald-500 text-white",
  warn: "bg-amber-400 text-amber-950",
  bad: "bg-red-500 text-white",
  none: "bg-slate-100 text-slate-400",
};

const cells = (r) => [
  {
    key: "design",
    tone: !r.design ? "none" : r.design.status === "covered" ? "good" : "bad",
    text: !r.design ? "—" : r.design.status === "covered" ? `${r.design.count}` : "none",
  },
  {
    key: "code",
    tone: !r.code ? "none" : { implemented: "good", partial: "warn", missing: "bad" }[r.code.status] || "none",
    text: !r.code ? "—" : { implemented: "done", partial: "partial", missing: "missing" }[r.code.status] || "?",
  },
  {
    key: "findings",
    tone: !r.findings ? "none" : !r.findings.open ? "good" : r.findings.worst === "critical" ? "bad" : "warn",
    text: !r.findings ? "—" : r.findings.open ? `${r.findings.open}` : "0",
  },
  {
    key: "tests",
    tone: !r.tests ? "none" : { passing: "good", failing: "bad", manual: "warn", untested: "warn" }[r.tests.status] || "none",
    text: !r.tests ? "—" : r.tests.status === "passing" ? `${r.tests.passed}✓` : r.tests.status === "failing" ? `${r.tests.failed}✗` : r.tests.status === "manual" ? "manual" : "none",
  },
  { key: "deploy", tone: r.blocker == null ? "none" : r.blocker ? "bad" : "good", text: r.blocker == null ? "—" : r.blocker ? "blocks" : "ok" },
  { key: "issues", tone: !r.issues.total ? "good" : r.issues.open ? "warn" : "good", text: `${r.issues.open}` },
];

const COLUMNS = [
  { key: "design", label: "Design", Icon: PenTool, hint: "design elements covering it" },
  { key: "code", label: "Code", Icon: Code2, hint: "implementation status" },
  { key: "findings", label: "Findings", Icon: AlertOctagon, hint: "open code review findings" },
  { key: "tests", label: "Tests", Icon: FlaskConical, hint: "automated test result" },
  { key: "deploy", label: "Release", Icon: Rocket, hint: "named in a deployment blocker" },
  { key: "issues", label: "Issues", Icon: Wrench, hint: "open maintenance issues" },
];

const STATUS_WORD = { good: "OK", warn: "Needs attention", bad: "Problem", none: "No data" };

/** One plain sentence: where this requirement stands across the lifecycle. */
const storyOf = (r) => {
  const parts = [];
  if (r.design) parts.push(r.design.status === "covered" ? `designed (${r.design.count} element${r.design.count === 1 ? "" : "s"})` : "not covered by the design");
  if (r.code) parts.push({ implemented: "implemented", partial: "only partly implemented", missing: "not implemented" }[r.code.status] || "not yet checked in code");
  if (r.tests) parts.push({ passing: "tests pass", failing: "tests fail", manual: "needs a manual test", untested: "has no test" }[r.tests.status] || "not tested");
  if (r.blocker) parts.push("blocks the release");
  if (r.issues.open) parts.push(`${r.issues.open} open issue${r.issues.open === 1 ? "" : "s"}`);
  const text = parts.length ? parts.join(" → ") : "not traced yet";
  return text.charAt(0).toUpperCase() + text.slice(1) + ".";
};

const Chain = ({ row, rows, onSelect, projectId, versions }) => {
  const idx = rows.findIndex((r) => r.id === row.id);
  const c = cells(row);
  const steps = [
    { phase: "requirements", label: "Requirement", Icon: ClipboardList, tone: "good", version: versions.requirements, lines: [`${row.priority} priority · ${row.type}`, row.description] },
    { phase: "design", label: "Design", Icon: PenTool, tone: c[0].tone, version: versions.design, lines: row.design?.elements?.length ? row.design.elements.slice(0, 6) : [row.design ? "No concrete design element covers it" : "Design not available"] },
    {
      phase: "development",
      label: "Code",
      Icon: Code2,
      tone: c[1].tone === "good" && c[2].tone !== "good" ? c[2].tone : c[1].tone,
      version: versions.development,
      lines: [
        ...(row.code?.files?.length ? row.code.files.slice(0, 4) : [row.code?.status === "missing" ? "Not implemented" : row.code ? "No files linked" : "Not reviewed yet"]),
        ...(row.code?.gaps ? [`Gap: ${row.code.gaps}`] : []),
        ...(row.findings?.titles || []).slice(0, 2).map((t) => `⚠ ${t}`),
      ],
    },
    {
      phase: "testing",
      label: "Tests",
      Icon: FlaskConical,
      tone: c[3].tone,
      version: versions.testing,
      lines: row.tests ? [`${row.tests.passed} passed · ${row.tests.failed} failed`, row.tests.cases?.length ? `Cases: ${row.tests.cases.slice(0, 6).join(", ")}` : "No acceptance case"] : ["Not tested yet"],
    },
    { phase: "deployment", label: "Release", Icon: Rocket, tone: row.blocker == null ? "none" : row.blocker ? "bad" : "good", version: versions.deployment, lines: [row.blocker == null ? "Not assessed yet" : row.blocker ? "Named in a release blocker" : "Not blocking the release"] },
    { phase: "maintenance", label: "Issues", Icon: Wrench, tone: row.issues.open ? "warn" : "good", lines: [`${row.issues.open} open · ${row.issues.total} total`, ...(row.issues.titles || []).slice(0, 3)] },
  ];
  return (
    <section id="trace-chain" className="flex flex-col gap-3 rounded-xl border-2 border-[#185fa5]/30 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold text-slate-900">Follow one requirement</h2>
        <select
          aria-label="Choose a requirement"
          value={row.id}
          onChange={(e) => onSelect(e.target.value)}
          className="max-w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800"
        >
          {rows.map((r) => (
            <option key={r.id} value={r.id}>
              {r.health === "good" ? "● " : r.health === "warn" ? "▲ " : "✖ "}
              {r.id} · {r.description.length > 70 ? `${r.description.slice(0, 67)}…` : r.description}
            </option>
          ))}
        </select>
        <span className="ml-auto flex items-center gap-1">
          <button type="button" disabled={idx <= 0} onClick={() => onSelect(rows[idx - 1].id)} className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
            ← Previous
          </button>
          <button type="button" disabled={idx >= rows.length - 1} onClick={() => onSelect(rows[idx + 1].id)} className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40">
            Next →
          </button>
        </span>
      </div>
      <p className={`rounded-lg px-3 py-2 text-sm font-medium ${row.health === "good" ? "bg-emerald-50 text-emerald-900" : row.health === "warn" ? "bg-amber-50 text-amber-900" : "bg-red-50 text-red-900"}`}>
        <ReqChips ids={[row.id]} /> {storyOf(row)}
      </p>
      <ol className="grid gap-2 md:grid-cols-3 xl:grid-cols-6">
        {steps.map((step, i, list) => (
          <li key={step.label} className="relative flex flex-col gap-1.5 rounded-lg border border-slate-200 p-3">
            <Link to={`/projects/${projectId}/${step.phase}`} className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500 no-underline hover:text-[#185fa5]">
              <span className={`flex h-6 w-6 items-center justify-center rounded-full ${CELL[step.tone]}`}>
                <step.Icon size={13} />
              </span>
              {step.label}
              {step.version ? <span className="font-normal normal-case text-slate-400">v{step.version}</span> : null}
            </Link>
            <span className={`self-start rounded px-1.5 py-0.5 text-[10px] font-semibold ${CELL[step.tone]}`}>{STATUS_WORD[step.tone]}</span>
            {step.lines.map((l, n) => (
              <span key={n} className="break-words text-xs text-slate-700">
                {l}
              </span>
            ))}
            {i < list.length - 1 ? <ArrowRight size={14} className="absolute -right-2.5 top-4 z-10 hidden text-slate-300 xl:block" /> : null}
          </li>
        ))}
      </ol>
    </section>
  );
};

const OverviewPhase = ({ project }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    axios
      .get(`${API_BASE_URL}/api/projects/${project.id}/traceability`)
      .then((r) => {
        setData(r.data);
        const worst = r.data.rows.find((x) => x.health === "bad") || r.data.rows[0];
        setSelected(worst?.id || null);
      })
      .catch((e) => setError(e?.response?.data?.error || e.message));
  }, [project.id]);

  const sankey = useMemo(() => (data ? sankeyData(data.rows) : null), [data]);

  if (error) return <p className="m-8 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>;
  if (!data) {
    return (
      <div className="flex items-center gap-2 p-10 text-sm text-slate-500">
        <Loader2 size={16} className="animate-spin" /> Loading traceability…
      </div>
    );
  }

  const health = { good: 0, warn: 0, bad: 0 };
  data.rows.forEach((r) => (health[r.health] += 1));
  const tracedPct = Math.round((data.rows.filter((r) => r.design?.status === "covered" && r.code?.status === "implemented" && r.tests?.status === "passing").length / Math.max(1, data.rows.length)) * 100);
  const row = data.rows.find((r) => r.id === selected);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-6 sm:px-8">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-[#185fa5] to-[#1d9e75] text-white">
          <Network size={20} />
        </span>
        <div>
          <h1 className="text-lg font-bold text-slate-900">Lifecycle overview</h1>
          <p className="text-sm text-slate-500">
            Every requirement traced through design, code, tests, release and maintenance (requirements v{data.versions.requirements}
            {data.versions.design ? `, design v${data.versions.design}` : ""}
            {data.versions.development ? `, review v${data.versions.development}` : ""}
            {data.versions.testing ? `, tests v${data.versions.testing}` : ""}).
          </p>
        </div>
      </div>

      {row ? <Chain row={row} rows={data.rows} onSelect={setSelected} projectId={project.id} versions={data.versions} /> : null}

      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <section className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <Gauge value={tracedPct} label="Fully traced" sublabel="designed, built and passing tests" size={230} />
          <div className="grid w-full grid-cols-3 gap-2 text-center">
            {[
              ["good", "Healthy", "text-emerald-600"],
              ["warn", "At risk", "text-amber-600"],
              ["bad", "Broken", "text-red-600"],
            ].map(([k, label, tone]) => (
              <div key={k} className="rounded-lg bg-slate-50 py-2">
                <p className={`text-xl font-bold tabular-nums ${tone}`}>{health[k]}</p>
                <p className="text-[10px] uppercase tracking-wide text-slate-500">{label}</p>
              </div>
            ))}
          </div>
          {data.readiness ? (
            <Link to={`/projects/${project.id}/deployment`} className={`mt-1 inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-bold no-underline ${data.readiness.decision === "go" ? "bg-emerald-600 text-white" : data.readiness.decision === "no-go" ? "bg-red-600 text-white" : "bg-amber-500 text-white"}`}>
              {data.readiness.decision === "no-go" ? <XCircle size={13} /> : <CheckCircle2 size={13} />}
              {data.readiness.decision.toUpperCase().replace(/-/g, " ")} · {data.readiness.score}/100
            </Link>
          ) : null}
        </section>

        <section className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Requirement flow</h2>
            <span className="text-xs text-slate-500">priority → implementation → tests (width = number of requirements)</span>
          </div>
          <div className="h-[300px] w-full">
            {sankey?.links.length ? (
              <ResponsiveContainer>
                <Sankey data={sankey} node={<SankeyNode />} nodePadding={18} nodeWidth={14} margin={{ top: 10, right: 130, bottom: 10, left: 10 }} link={{ stroke: "#94a3b8", strokeOpacity: 0.35 }}>
                  <Tooltip />
                </Sankey>
              </ResponsiveContainer>
            ) : (
              <p className="text-sm text-slate-500">Not enough data yet.</p>
            )}
          </div>
        </section>
      </div>

      <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Traceability heatmap</h2>
          <span className="text-xs text-slate-500">Click a requirement to follow it through the lifecycle</span>
          <span className="ml-auto flex items-center gap-3 text-[11px] text-slate-500">
            {[
              ["good", "OK"],
              ["warn", "Attention"],
              ["bad", "Problem"],
              ["none", "No data"],
            ].map(([k, l]) => (
              <span key={k} className="inline-flex items-center gap-1">
                <span className={`h-3 w-3 rounded ${CELL[k]}`} /> {l}
              </span>
            ))}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-separate border-spacing-1 text-xs">
            <thead>
              <tr>
                <th className="w-24 text-left font-semibold uppercase tracking-wide text-slate-400">Req.</th>
                <th className="text-left font-semibold uppercase tracking-wide text-slate-400">Description</th>
                {COLUMNS.map((c) => (
                  <th key={c.key} className="w-20 font-semibold uppercase tracking-wide text-slate-400" title={c.hint}>
                    <span className="inline-flex items-center gap-1">
                      <c.Icon size={11} /> {c.label}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id} onClick={() => { setSelected(r.id); document.getElementById("trace-chain")?.scrollIntoView({ behavior: "smooth", block: "center" }); }} className={`cursor-pointer ${selected === r.id ? "outline outline-2 outline-[#185fa5]" : ""}`}>
                  <td className="rounded-l-md bg-slate-50 px-2 py-1.5">
                    <span className={`mr-1 inline-block h-2 w-2 rounded-full ${r.health === "good" ? "bg-emerald-500" : r.health === "warn" ? "bg-amber-400" : "bg-red-500"}`} />
                    <span className="font-mono font-semibold text-slate-700">{r.id}</span>
                  </td>
                  <td className="max-w-0 truncate bg-slate-50 px-2 py-1.5 text-slate-600" title={r.description}>
                    {r.description}
                  </td>
                  {cells(r).map((c) => (
                    <td key={c.key} className={`rounded-md px-1 py-1.5 text-center font-semibold ${CELL[c.tone]}`}>
                      {c.text}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

    </div>
  );
};

export default OverviewPhase;
