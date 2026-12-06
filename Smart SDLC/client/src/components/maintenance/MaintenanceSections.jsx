import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  Tooltip,
  ReferenceArea,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  Legend,
} from "recharts";
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Bug,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  FileCode2,
  FlaskConical,
  Gauge,
  HelpCircle,
  Lightbulb,
  Loader2,
  PlusCircle,
  ShieldAlert,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import ReqChips from "../design/ReqChips";

const PRIORITY_STYLE = {
  P1: "bg-red-600 text-white",
  P2: "bg-orange-500 text-white",
  P3: "bg-amber-300 text-amber-950",
  P4: "bg-slate-200 text-slate-700",
};
const PRIORITY_COLOR = { P1: "#dc2626", P2: "#f97316", P3: "#f59e0b", P4: "#94a3b8" };
const TYPE_META = {
  bug: { label: "Bug", Icon: Bug, color: "#ef4444" },
  security: { label: "Security", Icon: ShieldAlert, color: "#7c3aed" },
  performance: { label: "Performance", Icon: Gauge, color: "#0ea5e9" },
  feature: { label: "Feature", Icon: Lightbulb, color: "#10b981" },
  question: { label: "Question", Icon: HelpCircle, color: "#64748b" },
  untriaged: { label: "Not triaged", Icon: HelpCircle, color: "#cbd5e1" },
};
const SOURCE_META = {
  github: { label: "GitHub", Icon: ExternalLink },
  manual: { label: "Reported", Icon: User },
  finding: { label: "Code review", Icon: FileCode2 },
  test: { label: "Failing test", Icon: FlaskConical },
};
const SEVERITY_STYLE = { critical: "text-red-700", high: "text-orange-700", medium: "text-amber-700", low: "text-slate-500" };

const COLUMNS = [
  { key: "open", label: "Open", tone: "border-t-red-400" },
  { key: "in_progress", label: "In progress", tone: "border-t-sky-400" },
  { key: "resolved", label: "Resolved", tone: "border-t-emerald-400" },
];
const NEXT = { open: "in_progress", in_progress: "resolved" };
const PREV = { in_progress: "open", resolved: "in_progress" };

const Card = ({ title, right, children, className = "" }) => (
  <section className={`flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 ${className}`}>
    {title || right ? (
      <div className="flex flex-wrap items-center gap-2">
        {title ? <h3 className="text-sm font-semibold text-slate-900">{title}</h3> : null}
        {right ? <div className="ml-auto flex flex-wrap items-center gap-2">{right}</div> : null}
      </div>
    ) : null}
    {children}
  </section>
);

// ─── Board ─────────────────────────────────────────────────────────────
const IssueCard = ({ issue, ctx }) => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const t = issue.triage || {};
  const type = TYPE_META[t.status === "done" ? t.type : "untriaged"] || TYPE_META.untriaged;
  const src = SOURCE_META[issue.source];
  const move = async (state) => {
    setBusy(true);
    try {
      await ctx.onMove(issue.id, state);
    } finally {
      setBusy(false);
    }
  };
  return (
    <article className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 shadow-sm transition hover:shadow-md" style={{ borderLeft: `4px solid ${PRIORITY_COLOR[issue.priority]}` }}>
      <div className="flex items-start gap-2">
        <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold ${PRIORITY_STYLE[issue.priority]}`} title={`Priority ${issue.priority}, impact ${issue.impact}/10`}>
          {issue.priority}
        </span>
        <button type="button" onClick={() => setOpen((o) => !o)} className="min-w-0 flex-1 text-left text-sm font-medium leading-5 text-slate-900 hover:text-[#185fa5]" aria-expanded={open}>
          {issue.title}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium text-white" style={{ background: type.color }}>
          <type.Icon size={11} /> {type.label}
        </span>
        {t.status === "done" ? <span className={`font-semibold uppercase ${SEVERITY_STYLE[t.severity]}`}>{t.severity}</span> : null}
        {t.status === "done" && t.effort ? <span className="text-slate-500">· {t.effort} effort</span> : null}
        {issue.duplicate ? (
          <span className="rounded-full border border-fuchsia-200 bg-fuchsia-50 px-1.5 py-0.5 font-medium text-fuchsia-700" title={`Similar to ${issue.duplicate.ids.length - 1} other issue(s)`}>
            <Copy size={10} className="mr-0.5 inline" />
            {issue.duplicate.groupId}
          </span>
        ) : null}
        <span className="ml-auto inline-flex items-center gap-1 text-slate-400" title={`Source: ${src?.label}`}>
          <src.Icon size={11} /> {issue.number ? `#${issue.number}` : src?.label}
        </span>
      </div>
      {t.requirementIds?.length ? <ReqChips ids={t.requirementIds} lookup={ctx.lookup} /> : null}
      {open ? (
        <div className="flex flex-col gap-2 border-t border-slate-100 pt-2 text-xs text-slate-600">
          {issue.resolution ? <p className="rounded-md bg-emerald-50 px-2 py-1.5 font-medium text-emerald-800">✓ {issue.resolution}</p> : null}
          {t.summary ? <p className="text-slate-800">{t.summary}</p> : null}
          {issue.body ? <p className="max-h-32 overflow-auto whitespace-pre-wrap">{issue.body}</p> : null}
          {t.suggestedFix ? (
            <p className="rounded-md bg-emerald-50 px-2 py-1.5 text-emerald-900">
              <span className="font-semibold">Suggested fix: </span>
              {t.suggestedFix}
            </p>
          ) : null}
          {t.files?.length ? <p className="font-mono text-[11px] text-slate-500">{t.files.join(", ")}</p> : null}
          {t.status === "failed" ? <p className="text-red-600">Triage failed: {t.error}</p> : null}
          <div className="flex flex-wrap items-center gap-2">
            {issue.url ? (
              <a href={issue.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#185fa5] no-underline hover:underline">
                Open on GitHub <ExternalLink size={10} />
              </a>
            ) : null}
            <span className="text-slate-400">Impact {issue.impact}/10{issue.reporter ? ` · ${issue.reporter}` : ""}</span>
            {issue.source === "manual" ? (
              <button type="button" onClick={() => ctx.onDelete(issue.id)} className="ml-auto inline-flex items-center gap-1 text-slate-400 hover:text-red-600">
                <Trash2 size={11} /> Delete
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      <div className="flex items-center gap-1 border-t border-slate-100 pt-2">
        {PREV[issue.state] ? (
          <button type="button" disabled={busy} onClick={() => move(PREV[issue.state])} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Move back">
            <ArrowLeft size={13} />
          </button>
        ) : null}
        {busy ? <Loader2 size={13} className="animate-spin text-slate-400" /> : null}
        {NEXT[issue.state] ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => move(NEXT[issue.state])}
            className="ml-auto inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-[#185fa5] hover:bg-blue-50"
          >
            {issue.state === "open" ? "Start" : "Resolve"} <ArrowRight size={12} />
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => move("closed")} className="ml-auto inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100">
            <CheckCircle2 size={12} /> Close
          </button>
        )}
      </div>
    </article>
  );
};

export const BoardTab = ({ ctx }) => {
  const issues = ctx.data.issues || [];
  if (!issues.length) {
    return (
      <Card>
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <Bug size={28} className="text-slate-300" />
          <p className="text-sm font-medium text-slate-700">No issues tracked yet</p>
          <p className="max-w-md text-xs text-slate-500">
            Import the open problems the earlier phases found, import GitHub Issues, or report one yourself using the buttons above.
          </p>
        </div>
      </Card>
    );
  }
  const closed = issues.filter((i) => i.state === "closed").length;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-4 lg:grid-cols-3">
        {COLUMNS.map((col) => {
          const list = issues.filter((i) => i.state === col.key);
          return (
            <section key={col.key} className={`flex min-h-[200px] flex-col gap-2 rounded-xl border border-t-4 border-slate-200 bg-slate-50/70 p-3 ${col.tone}`}>
              <h3 className="flex items-center gap-2 px-1 text-sm font-semibold text-slate-700">
                {col.label}
                <span className="rounded-full bg-white px-2 text-xs font-medium text-slate-500 shadow-sm">{list.length}</span>
              </h3>
              {list.map((i) => (
                <IssueCard key={i.id} issue={i} ctx={ctx} />
              ))}
              {!list.length ? <p className="px-1 py-4 text-center text-xs text-slate-400">Nothing here</p> : null}
            </section>
          );
        })}
      </div>
      {closed ? <p className="text-xs text-slate-400">{closed} closed issue(s) hidden from the board.</p> : null}
    </div>
  );
};

// ─── Insights ──────────────────────────────────────────────────────────
const MatrixTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="max-w-xs rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="font-semibold text-slate-900">{p.title}</p>
      <p className="text-slate-500">
        {p.priority} · impact {p.impact}/10 · effort {["", "small", "medium", "large"][Math.round(p.effort)]}
      </p>
    </div>
  );
};

/** Spread points that land on the same cell so they don't hide each other. */
const jitter = (points) => {
  const seen = new Map();
  return points.map((p) => {
    const key = `${p.effort}:${p.impact}`;
    const n = seen.get(key) || 0;
    seen.set(key, n + 1);
    const angle = n * 2.4;
    const r = n ? 0.12 + 0.05 * n : 0;
    return { ...p, effort: p.effort + r * Math.cos(angle), impact: p.impact + r * 2 * Math.sin(angle) };
  });
};

export const InsightsTab = ({ ctx }) => {
  const ins = ctx.data.insights;
  if (!ins?.total) return <Card><p className="text-sm text-slate-500">Insights appear once issues are tracked.</p></Card>;
  const typeData = Object.entries(ins.byType).map(([k, v]) => ({ name: TYPE_META[k]?.label || k, value: v, color: TYPE_META[k]?.color || "#94a3b8" }));
  const priorityData = ["P1", "P2", "P3", "P4"].map((p) => ({ name: p, value: ins.byPriority[p] || 0, color: PRIORITY_COLOR[p] }));
  const matrix = jitter(ins.matrix);
  const quickWins = ins.matrix.filter((m) => m.impact >= 5 && m.effort <= 1.5);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Open", (ins.byState.open || 0) + (ins.byState.in_progress || 0), "text-red-600"],
          ["Resolved", ins.byState.resolved || 0, "text-emerald-600"],
          ["Duplicate groups", ins.duplicateGroups, "text-fuchsia-600"],
          ["Waiting for triage", ins.untriaged, ins.untriaged ? "text-amber-600" : "text-slate-400"],
        ].map(([label, value, tone]) => (
          <div key={label} className="rounded-lg border border-slate-200 bg-white px-4 py-3">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
            <p className={`text-2xl font-bold tabular-nums ${tone}`}>{value}</p>
          </div>
        ))}
      </div>

      <Card title="What to fix first: impact vs. effort" right={<span className="text-xs text-slate-500">Each dot is an open, triaged issue</span>}>
        {matrix.length ? (
          <>
            <div className="h-[340px] w-full">
              <ResponsiveContainer>
                <ScatterChart margin={{ top: 10, right: 20, bottom: 30, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <ReferenceArea x1={0.5} x2={1.5} y1={5} y2={10.5} fill="#10b981" fillOpacity={0.08} label={{ value: "Quick wins", position: "insideTopLeft", fill: "#047857", fontSize: 12 }} />
                  <ReferenceArea x1={1.5} x2={3.5} y1={5} y2={10.5} fill="#3b82f6" fillOpacity={0.06} label={{ value: "Major work", position: "insideTopRight", fill: "#1d4ed8", fontSize: 12 }} />
                  <ReferenceArea x1={0.5} x2={1.5} y1={0} y2={5} fill="#94a3b8" fillOpacity={0.05} label={{ value: "Fill-ins", position: "insideBottomLeft", fill: "#64748b", fontSize: 12 }} />
                  <ReferenceArea x1={1.5} x2={3.5} y1={0} y2={5} fill="#f59e0b" fillOpacity={0.06} label={{ value: "Reconsider", position: "insideBottomRight", fill: "#b45309", fontSize: 12 }} />
                  <XAxis type="number" dataKey="effort" domain={[0.5, 3.5]} ticks={[1, 2, 3]} tickFormatter={(v) => ["", "Small", "Medium", "Large"][v]} label={{ value: "Effort", position: "bottom", offset: 10, fill: "#64748b", fontSize: 12 }} tick={{ fontSize: 12, fill: "#475569" }} />
                  <YAxis type="number" dataKey="impact" domain={[0, 10.5]} ticks={[0, 2, 4, 6, 8, 10]} label={{ value: "Impact", angle: -90, position: "insideLeft", fill: "#64748b", fontSize: 12 }} tick={{ fontSize: 12, fill: "#475569" }} />
                  <ZAxis range={[160, 160]} />
                  <Tooltip content={<MatrixTooltip />} cursor={{ strokeDasharray: "3 3" }} />
                  <Scatter data={matrix}>
                    {matrix.map((m) => (
                      <Cell key={m.id} fill={PRIORITY_COLOR[m.priority]} stroke="#fff" strokeWidth={1.5} />
                    ))}
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
              {["P1", "P2", "P3", "P4"].map((p) => (
                <span key={p} className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: PRIORITY_COLOR[p] }} /> {p}
                </span>
              ))}
              {quickWins.length ? <span className="ml-auto font-medium text-emerald-700">{quickWins.length} quick win(s): high impact, small effort</span> : null}
            </div>
          </>
        ) : (
          <p className="text-sm text-slate-500">Triage the issues to place them on the chart.</p>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Open issues by type">
          <div className="h-[240px]">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={typeData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
                  {typeData.map((d) => (
                    <Cell key={d.name} fill={d.color} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend verticalAlign="bottom" height={30} iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Unresolved issues by priority">
          <div className="h-[240px]">
            <ResponsiveContainer>
              <BarChart data={priorityData} margin={{ top: 10, right: 10, bottom: 0, left: -20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#475569" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#475569" }} />
                <Tooltip />
                <Bar dataKey="value" name="Issues" radius={[4, 4, 0, 0]}>
                  {priorityData.map((d) => (
                    <Cell key={d.name} fill={d.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card title="Which requirements have the most problems" right={<span className="text-xs text-slate-500">From the requirement each issue was linked to during triage</span>}>
        {ins.perRequirement.length ? (
          <div style={{ height: Math.max(160, ins.perRequirement.length * 34 + 40) }}>
            <ResponsiveContainer>
              <BarChart data={ins.perRequirement} layout="vertical" margin={{ top: 0, right: 20, bottom: 0, left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: "#475569" }} />
                <YAxis type="category" dataKey="id" width={56} tick={{ fontSize: 12, fill: "#334155", fontFamily: "monospace" }} />
                <Tooltip formatter={(v, n) => [v, n]} labelFormatter={(id) => `${id}: ${ins.perRequirement.find((r) => r.id === id)?.description || ""}`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="open" name="Open" stackId="a" fill="#ef4444" radius={[0, 0, 0, 0]} />
                <Bar dataKey="resolved" name="Resolved" stackId="a" fill="#10b981" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-sm text-slate-500">No issues are linked to requirements yet.</p>
        )}
      </Card>
    </div>
  );
};

// ─── Recommendations ───────────────────────────────────────────────────
const KIND = {
  fix: { label: "Fix", style: "bg-red-50 text-red-700 border-red-200" },
  improvement: { label: "Improvement", style: "bg-sky-50 text-sky-700 border-sky-200" },
  "new-requirement": { label: "New requirement", style: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};
const IMPACT = { high: "text-red-600", medium: "text-amber-600", low: "text-slate-500" };

const RecommendationCard = ({ rec, ctx }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const issueTitles = (rec.relatedIssueIds || []).map((id) => ctx.data.issues.find((i) => i.id === id)).filter(Boolean);
  const send = async () => {
    setBusy(true);
    setError("");
    try {
      await ctx.onSend(rec.id);
    } catch (e) {
      setError(e?.response?.data?.error || e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <article className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start gap-2">
        <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${KIND[rec.kind]?.style}`}>{KIND[rec.kind]?.label}</span>
        <span className={`text-[11px] font-semibold uppercase ${IMPACT[rec.impact]}`}>{rec.impact} impact</span>
        <span className="ml-auto font-mono text-[11px] text-slate-400">{rec.id}</span>
      </div>
      <h4 className="text-sm font-semibold text-slate-900">{rec.title}</h4>
      <p className="text-sm leading-6 text-slate-600">{rec.rationale}</p>
      <div className="flex flex-wrap items-center gap-2">
        <ReqChips ids={rec.relatedRequirementIds || []} lookup={ctx.lookup} />
        {issueTitles.length ? (
          <button type="button" onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
            {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />} {issueTitles.length} related issue(s)
          </button>
        ) : null}
      </div>
      {open ? (
        <ul className="list-disc pl-5 text-xs text-slate-600">
          {issueTitles.map((i) => (
            <li key={i.id}>{i.title}</li>
          ))}
        </ul>
      ) : null}
      {rec.proposedRequirement ? (
        <div className="flex flex-col gap-2 rounded-lg border border-dashed border-emerald-300 bg-emerald-50/60 p-3">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
            Proposed {rec.proposedRequirement.type} requirement · {rec.proposedRequirement.priority} · {rec.proposedRequirement.category}
          </span>
          <p className="text-sm text-slate-800">{rec.proposedRequirement.description}</p>
          {rec.sent ? (
            <p className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-emerald-800">
              <CheckCircle2 size={13} /> Added as <span className="font-mono">{rec.sent.requirementId}</span> to the requirements draft
              {rec.sent.basedOnVersion ? ` (based on v${rec.sent.basedOnVersion})` : ""}.
              <Link to={`/projects/${ctx.projectId}/requirements`} className="text-[#185fa5] no-underline hover:underline">
                Review it in Requirements →
              </Link>
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={send}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {busy ? <Loader2 size={12} className="animate-spin" /> : <PlusCircle size={12} />} Add to requirements
              </button>
              <span className="text-[11px] text-slate-500">Goes into the next requirements draft; you review and approve it there.</span>
            </div>
          )}
          {error ? <p className="text-xs text-red-600">{error}</p> : null}
        </div>
      ) : null}
    </article>
  );
};

export const RecommendationsTab = ({ ctx }) => {
  const recs = ctx.data.recommendations || [];
  const sent = recs.filter((r) => r.sent).length;
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-gradient-to-r from-[#0f2040] to-[#185fa5] px-5 py-4 text-white">
        <Sparkles size={22} className="shrink-0 text-sky-200" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Close the loop</p>
          <p className="text-xs text-sky-100">
            Recommendations are based on the tracked issues and the gaps the earlier phases found. Proposed requirements go back into Phase 1 as
            a new draft, so the next iteration starts from what was learned.
          </p>
        </div>
        {recs.length ? <span className="text-xs text-sky-100">{sent}/{recs.filter((r) => r.proposedRequirement).length} proposed requirements added</span> : null}
      </section>
      {recs.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {recs.map((r) => (
            <RecommendationCard key={r.id} rec={r} ctx={ctx} />
          ))}
        </div>
      ) : (
        <Card>
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <Bot size={26} className="text-slate-300" />
            <p className="text-sm text-slate-600">No recommendations yet. Use "Recommend improvements" above.</p>
          </div>
        </Card>
      )}
      {ctx.data.recommendationsGeneratedAt ? (
        <p className="text-xs text-slate-400">Generated {new Date(ctx.data.recommendationsGeneratedAt).toLocaleString()} by the AI.</p>
      ) : null}
    </div>
  );
};
