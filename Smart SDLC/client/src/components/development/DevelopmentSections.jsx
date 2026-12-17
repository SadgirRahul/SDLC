import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, BadgeCheck, Bot, CheckCircle2, CircleDashed, Columns3, ExternalLink, FileCode2, List, Lock, Unlock, X, XCircle } from "lucide-react";
import FindingCard, { SEVERITY_STYLE, SourceBadge } from "./FindingCard";
import ReqChips from "../design/ReqChips";


import CodeHeatmap from "../visual/CodeHeatmap";
import CountUp from "../visual/CountUp";



const SEV_FILL = { critical: "#ef4444", high: "#fb923c", medium: "#fbbf24", low: "#94a3b8" };

const Card = ({ title, right, children }) => (
  <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-5">
    {title || right ? (
      <div className="flex flex-wrap items-center gap-2">
        {title ? <h3 className="text-sm font-semibold text-fg">{title}</h3> : null}
        {right ? <div className="ml-auto flex flex-wrap items-center gap-2">{right}</div> : null}
      </div>
    ) : null}
    {children}
  </section>
);

const Table = ({ head, children }) => (
  <div className="overflow-x-auto rounded-lg border border-line">
    <table className="w-full min-w-[680px] border-collapse text-left text-sm">
      <thead className="bg-subtle text-[11px] uppercase tracking-wide text-dim">
        <tr>
          {head.map((h) => (
            <th key={h} className="px-3 py-2 font-semibold">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line-soft align-top">{children}</tbody>
    </table>
  </div>
);

const FileLink = ({ ctx, file, line }) =>
  ctx.githubUrl ? (
    <a href={ctx.githubUrl(file, line)} target="_blank" rel="noreferrer" className="font-mono text-xs text-accent no-underline hover:underline">
      {file}
      {line ? `:${line}` : ""}
    </a>
  ) : (
    <span className="font-mono text-xs">{file}</span>
  );

const Stat = ({ label, value, tone = "text-fg", hint }) => (
  <div className="flex flex-col rounded-lg border border-line bg-surface px-4 py-3">
    <span className="text-[11px] font-semibold uppercase tracking-wide text-faint">{label}</span>
    <span className={`text-2xl font-bold tabular-nums ${tone}`}>
      <CountUp value={value} />
    </span>
    {hint ? <span className="text-xs text-dim">{hint}</span> : null}
  </div>
);

// ─── Summary ───────────────────────────────────────────────────────────
export const SummaryTab = ({ ctx }) => {
  const s = ctx.set.summary;
  if (!s) return <Card><p className="text-sm text-dim">No results yet.</p></Card>;
  const req = s.requirements;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Open findings"
          value={s.openFindings}
          tone={s.bySeverity.critical ? "text-red-600" : s.bySeverity.high ? "text-amber-600" : undefined}
          hint={`${s.totalFindings} found in total`}
        />
        <Stat
          label="Requirements implemented"
          value={`${s.implementationPercent}%`}
          tone={s.implementationPercent >= 90 ? "text-emerald-600" : "text-amber-600"}
          hint={`${req.implemented} full · ${req.partial} partial · ${req.missing} missing`}
        />
        <Stat label="Design deviations" value={s.designDeviations} tone={s.designDeviations ? "text-amber-600" : "text-emerald-600"} hint="vs approved design" />
      </div>

      <div className="grid gap-4">
        <Card title="Open findings by severity">
          <div className="flex h-8 w-full animate-bar-reveal overflow-hidden rounded-lg bg-muted" role="img" aria-label="Open findings by severity">
            {["critical", "high", "medium", "low"].map((sev) =>
              s.bySeverity[sev] ? (
                <button
                  key={sev}
                  type="button"
                  onClick={() => ctx.openFindings({ severity: sev })}
                  title={`${s.bySeverity[sev]} ${sev}`}
                  style={{ width: `${(s.bySeverity[sev] / Math.max(1, s.openFindings)) * 100}%`, background: SEV_FILL[sev] }}
                  className="flex items-center justify-center text-xs font-bold text-on-accent hover:opacity-90"
                >
                  {s.bySeverity[sev]}
                </button>
              ) : null
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {["critical", "high", "medium", "low"].map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => ctx.openFindings({ severity: sev })}
                className={`rounded-md px-3 py-1.5 text-sm font-semibold ${SEVERITY_STYLE[sev]}`}
              >
                {s.bySeverity[sev] || 0} {sev}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-faint">Who found them</span>
            <div className="flex h-3 w-full animate-bar-reveal overflow-hidden rounded-full bg-muted" style={{ animationDelay: "200ms" }}>
              {[
                ["tool", "#38bdf8"],
                ["both", "#34d399"],
                ["ai", "#a78bfa"],
              ].map(([k, color]) =>
                s.bySource[k] ? <span key={k} style={{ width: `${(s.bySource[k] / Math.max(1, s.totalFindings)) * 100}%`, background: color }} /> : null
              )}
            </div>
            <p className="text-xs text-dim">
              <span className="text-sky-600">■</span> {s.bySource.tool} static analysis only · <span className="text-emerald-600">■</span> {s.bySource.both} tool + AI ·{" "}
              <span className="text-violet-600">■</span> {s.bySource.ai} AI review only
            </p>
          </div>
        </Card>
      </div>

      <CodeHeatmap inventory={ctx.set.inventory} findings={ctx.set.findings} onSelectFile={(file) => ctx.openFindings({ q: file })} />

      {s.text ? (
        <Card title="Reviewer summary">
          <p className="text-sm leading-6 text-fg-2">{s.text}</p>
          {s.relevance != null ? (
            <p className="text-xs text-dim">Repository matches the project's requirements: {Math.round(s.relevance)}%.</p>
          ) : null}
        </Card>
      ) : null}

      {ctx.set.warnings?.length ? (
        <Card title="Notes from the analysis">
          <ul className="flex flex-col gap-1 text-sm text-amber-800">
            {ctx.set.warnings.map((w, i) => (
              <li key={i} className="flex gap-2">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {w}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
};

// ─── shared card helpers ───────────────────────────────────────────────
const Modal = ({ label, onClose, children, wide }) => {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 sm:p-10" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-label={label} className={`relative w-full ${wide ? "max-w-3xl" : "max-w-xl"} rounded-xl bg-surface shadow-2xl`}>
        <button type="button" onClick={onClose} className="absolute right-3 top-3 z-10 rounded p-1 text-dim hover:bg-muted" aria-label="Close">
          <X size={16} />
        </button>
        {children}
      </section>
    </div>
  );
};

const FilterChip = ({ active, onClick, dot, children }) => (
  <button
    type="button"
    aria-pressed={active}
    onClick={onClick}
    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
      active ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-fg-3 hover:bg-subtle"
    }`}
  >
    {dot ? <span className={`h-2 w-2 rounded-full ${dot}`} /> : null}
    {children}
  </button>
);

const usePersisted = (key, initial) => {
  const [v, setV] = useState(() => {
    try {
      return localStorage.getItem(key) || initial;
    } catch {
      return initial;
    }
  });
  const set = (next) => {
    setV(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      /* storage unavailable */
    }
  };
  return [v, set];
};

const SEV_EDGE = { critical: "border-l-red-700", high: "border-l-red-500", medium: "border-l-amber-400", low: "border-l-ghost", info: "border-l-line-strong" };
const SEV_HEAD = { critical: "bg-red-700", high: "bg-red-500", medium: "bg-amber-400", low: "bg-ghost" };

const FindingTile = ({ f, lookup, onOpen }) => {
  const closed = f.state !== "open";
  return (
    <button
      type="button"
      onClick={() => onOpen(f)}
      className={`flex w-full flex-col gap-1.5 rounded-lg border border-l-4 border-line bg-surface p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${SEV_EDGE[f.severity] || SEV_EDGE.low} ${closed ? "opacity-60" : ""}`}
    >
      <span className={`line-clamp-2 text-sm font-semibold leading-5 ${closed ? "text-dim line-through" : "text-fg"}`}>{f.title}</span>
      <span className="truncate font-mono text-[11px] text-dim" title={`${f.file}:${f.line}`}>
        {String(f.file || "").split("/").pop()}
        {f.line ? `:${f.line}` : ""}
      </span>
      <span className="flex flex-wrap items-center gap-1">
        <SourceBadge finding={f} />
        {f.category ? <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] capitalize text-fg-3">{f.category}</span> : null}
        {closed ? <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-fg-3">{f.state === "fixed" ? "Fixed" : "Not an issue"}</span> : null}
      </span>
      {f.requirementIds?.length ? <ReqChips ids={f.requirementIds.slice(0, 4)} lookup={lookup} /> : null}
    </button>
  );
};

// ─── Findings ──────────────────────────────────────────────────────────
const CATEGORIES = ["security", "bug", "requirement", "design", "performance", "quality", "complexity"];

export const FindingsTab = ({ ctx }) => {
  const findings = ctx.set.findings || [];
  const f = ctx.findingFilter;
  const setF = ctx.setFindingFilter;
  const shown = useMemo(
    () =>
      findings.filter(
        (x) =>
          (!f.severity || x.severity === f.severity) &&
          (!f.category || x.category === f.category) &&
          (!f.source || x.source === f.source) &&
          (f.state === "all" || (f.state || "open") === x.state) &&
          (!f.requirement || (x.requirementIds || []).includes(f.requirement)) &&
          (!f.q || `${x.title} ${x.file} ${x.message}`.toLowerCase().includes(f.q.toLowerCase()))
      ),
    [findings, f]
  );
  const counts = (key, value) => findings.filter((x) => x[key] === value).length;
  const [view, setView] = usePersisted("dev-findings-view", "board");
  const [openId, setOpen] = useState(null);
  // Keep the open finding in sync with updates (e.g. after "mark fixed").
  const openFinding = openId ? findings.find((x) => x.id === (openId.id || openId)) : null;

  const select = (id, label, key, options) => (
    <label htmlFor={id} className="flex items-center gap-1.5 text-xs text-dim">
      {label}
      <select
        id={id}
        value={f[key] || ""}
        onChange={(e) => setF({ ...f, [key]: e.target.value || undefined })}
        className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-fg-2"
      >
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3">
        <label htmlFor="finding-search" className="sr-only">
          Search findings
        </label>
        <input
          id="finding-search"
          value={f.q || ""}
          onChange={(e) => setF({ ...f, q: e.target.value })}
          placeholder="Search title or file…"
          className="min-w-[180px] flex-1 rounded-md border border-line px-3 py-1.5 text-sm"
        />
        {select("f-sev", "Severity", "severity", [["", "All"], ...["critical", "high", "medium", "low"].map((s) => [s, `${s} (${counts("severity", s)})`])])}
        {select("f-cat", "Category", "category", [["", "All"], ...CATEGORIES.filter((c) => counts("category", c)).map((c) => [c, `${c} (${counts("category", c)})`])])}
        {select("f-src", "Found by", "source", [["", "All"], ["tool", "Tool only"], ["ai", "AI only"], ["both", "Tool + AI"]])}
        {select("f-state", "Status", "state", [["open", "Open"], ["fixed", "Fixed"], ["dismissed", "Not an issue"], ["all", "All"]])}
        {f.requirement ? (
          <button
            type="button"
            onClick={() => setF({ ...f, requirement: undefined })}
            className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
            title="Clear requirement filter"
          >
            Requirement {f.requirement} ×
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-dim">
          Showing {shown.length} of {findings.length} findings. Click a finding for details, the suggested fix and actions.
        </p>
        <div className="ml-auto flex rounded-md border border-line bg-surface p-0.5 text-xs" role="group" aria-label="Findings view">
          {[
            ["board", "Board", Columns3],
            ["list", "List", List],
          ].map(([k, l, Icon]) => (
            <button
              key={k}
              type="button"
              aria-pressed={view === k}
              onClick={() => setView(k)}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${view === k ? "bg-accent text-on-accent" : "text-fg-3 hover:bg-muted"}`}
            >
              <Icon size={12} /> {l}
            </button>
          ))}
        </div>
      </div>
      {view === "board" ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {["critical", "high", "medium", "low"].map((sev) => {
            const col = shown.filter((x) => x.severity === sev);
            return (
              <section key={sev} className="flex min-w-0 flex-col gap-2 rounded-xl bg-muted/70 p-2" aria-label={`${sev} findings`}>
                <header className="flex items-center gap-2 px-1 py-0.5">
                  <span className={`h-2.5 w-2.5 rounded-full ${SEV_HEAD[sev]}`} />
                  <span className="text-xs font-bold uppercase tracking-wide text-fg-2">{sev}</span>
                  <span className="ml-auto rounded-full bg-surface px-2 text-xs font-semibold text-fg-3">{col.length}</span>
                </header>
                {col.map((x) => (
                  <FindingTile key={x.id} f={x} lookup={ctx.lookup} onOpen={setOpen} />
                ))}
                {!col.length ? <p className="px-1 py-3 text-center text-[11px] text-faint">None</p> : null}
              </section>
            );
          })}
        </div>
      ) : (
        shown.map((x) => <FindingCard key={x.id} finding={x} githubUrl={ctx.githubUrl} lookup={ctx.lookup} editable={ctx.editable} onUpdate={ctx.onUpdateFinding} />)
      )}
      {shown.length === 0 ? <Card><p className="text-sm text-dim">No findings match these filters.</p></Card> : null}
      {openFinding ? (
        <Modal label={openFinding.title} onClose={() => setOpen(null)} wide>
          <div className="p-2 pt-10">
            <FindingCard finding={openFinding} githubUrl={ctx.githubUrl} lookup={ctx.lookup} editable={ctx.editable} onUpdate={ctx.onUpdateFinding} defaultOpen />
          </div>
        </Modal>
      ) : null}
    </div>
  );
};

// ─── Requirements ──────────────────────────────────────────────────────
const REQ_STATUS = {
  implemented: { label: "Implemented", style: "bg-emerald-50 text-emerald-700 border-emerald-200", Icon: CheckCircle2 },
  partial: { label: "Partial", style: "bg-amber-50 text-amber-700 border-amber-200", Icon: CircleDashed },
  missing: { label: "Missing", style: "bg-red-50 text-red-700 border-red-200", Icon: XCircle },
  unknown: { label: "Not assessed", style: "bg-subtle text-fg-3 border-line", Icon: CircleDashed },
};

const REQ_EDGE = { implemented: "border-l-emerald-500", partial: "border-l-amber-400", missing: "border-l-red-500", unknown: "border-l-line-strong" };
const REQ_DOT = { implemented: "bg-emerald-500", partial: "bg-amber-400", missing: "bg-red-500", unknown: "bg-ghost" };

export const RequirementsTab = ({ ctx }) => {
  const rows = ctx.set.requirementMap || [];
  const findingsFor = (id) => (ctx.set.findings || []).filter((f) => f.state === "open" && f.requirementIds?.includes(id)).length;
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState(null);
  const count = (st) => rows.filter((r) => r.status === st).length;
  const shown = rows.filter((r) => !status || r.status === status);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-4 py-3">
        <span className="mr-1 text-sm font-semibold text-fg">Requirement → code</span>
        {["implemented", "partial", "missing"].map((st) => (
          <FilterChip key={st} active={status === st} dot={REQ_DOT[st]} onClick={() => setStatus(status === st ? "" : st)}>
            {REQ_STATUS[st].label} ({count(st)})
          </FilterChip>
        ))}
        <span className="ml-auto text-[11px] text-dim">Infrastructure NFRs (TLS, uptime) usually can't be seen in application code and show as missing.</span>
      </div>
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
        {shown.map((r) => {
          const st = REQ_STATUS[r.status] || REQ_STATUS.unknown;
          const n = findingsFor(r.id);
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => setOpen(r)}
              className={`flex h-full flex-col gap-2 rounded-xl border border-l-4 border-line bg-surface p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${REQ_EDGE[r.status] || REQ_EDGE.unknown}`}
            >
              <span className="flex items-center gap-2">
                <ReqChips ids={[r.id]} lookup={ctx.lookup} />
                <span className="text-[11px] text-faint">{r.priority}</span>
                <span className={`ml-auto inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${st.style}`}>
                  <st.Icon size={11} /> {st.label}
                </span>
              </span>
              <span className="line-clamp-3 text-sm leading-5 text-fg-2">{r.description}</span>
              {r.gaps ? <span className="line-clamp-2 text-xs text-amber-700">{r.gaps}</span> : null}
              <span className="mt-auto flex items-center gap-3 pt-1 text-[11px] text-dim">
                <span className="inline-flex items-center gap-1">
                  <FileCode2 size={12} /> {r.files.length} file{r.files.length === 1 ? "" : "s"}
                </span>
                {n ? <span className="font-semibold text-red-600">{n} open finding{n === 1 ? "" : "s"}</span> : <span>No open findings</span>}
              </span>
            </button>
          );
        })}
      </div>
      {open ? (
        <Modal label={`${open.id} implementation`} onClose={() => setOpen(null)}>
          <div className="flex flex-col gap-3 p-5">
            <div className="flex items-center gap-2 pr-8">
              <ReqChips ids={[open.id]} lookup={ctx.lookup} />
              <span className="text-xs text-faint">{open.priority}</span>
              {(() => {
                const st = REQ_STATUS[open.status] || REQ_STATUS.unknown;
                return (
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${st.style}`}>
                    <st.Icon size={12} /> {st.label}
                  </span>
                );
              })()}
            </div>
            <p className="text-[15px] leading-7 text-fg">{open.description}</p>
            {open.gaps ? (
              <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">What is missing</p>
                {open.gaps}
              </div>
            ) : null}
            {open.evidence ? (
              <div className="rounded-lg bg-subtle px-3 py-2 text-sm text-fg-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">Evidence</p>
                {open.evidence}
              </div>
            ) : null}
            <div className="flex flex-col gap-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">Implemented in</p>
              {open.files.length ? open.files.map((p) => <FileLink key={p} ctx={ctx} file={p} />) : <span className="text-sm text-faint">No files found</span>}
            </div>
            {findingsFor(open.id) ? (
              <button
                type="button"
                onClick={() => {
                  setOpen(null);
                  ctx.openFindings({ q: "", requirement: open.id });
                }}
                className="self-start rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                Show {findingsFor(open.id)} open finding(s)
              </button>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
};

// ─── Design check ──────────────────────────────────────────────────────
const DESIGN_STATUS = {
  deviates: { label: "Deviates", style: "bg-amber-50 text-amber-700 border-amber-200" },
  missing: { label: "Missing", style: "bg-red-50 text-red-700 border-red-200" },
  matches: { label: "Matches", style: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

const DESIGN_EDGE = { missing: "border-l-red-500", deviates: "border-l-amber-400", matches: "border-l-emerald-500" };
const DESIGN_DOT = { missing: "bg-red-500", deviates: "bg-amber-400", matches: "bg-emerald-500" };
const DESIGN_TITLE = { missing: "Missing from the code", deviates: "Different from the design", matches: "Matches the design" };

export const DesignCheckTab = ({ ctx }) => {
  const checks = ctx.set.designChecks || [];
  const [kind, setKind] = useState("");
  const kinds = [...new Set(checks.map((c) => c.kind))];
  const shown = checks.filter((c) => !kind || c.kind === kind);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-4 py-3">
        <span className="mr-1 text-sm font-semibold text-fg">Code vs approved design v{ctx.set.designVersion}</span>
        <FilterChip active={!kind} onClick={() => setKind("")}>
          All ({checks.length})
        </FilterChip>
        {kinds.map((k) => (
          <FilterChip key={k} active={kind === k} onClick={() => setKind(kind === k ? "" : k)}>
            <span className="capitalize">{k}</span> ({checks.filter((c) => c.kind === k).length})
          </FilterChip>
        ))}
        <span className="ml-auto flex flex-wrap gap-x-3 text-[11px] text-dim">
          <span className="inline-flex items-center gap-1">
            <BadgeCheck size={12} className="text-emerald-600" /> verified from the code
          </span>
          <span className="inline-flex items-center gap-1">
            <Bot size={12} className="text-violet-600" /> assessed by the AI
          </span>
        </span>
      </div>
      {["missing", "deviates", "matches"].map((st) => {
        const group = shown.filter((c) => (c.status || "matches") === st);
        if (!group.length) return null;
        return (
          <section key={st} className="flex flex-col gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-fg">
              <span className={`h-2.5 w-2.5 rounded-full ${DESIGN_DOT[st]}`} /> {DESIGN_TITLE[st]}
              <span className="rounded-full bg-muted px-2 text-xs font-semibold text-fg-3">{group.length}</span>
            </h3>
            <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
              {group.map((c, i) => (
                <article key={`${c.element}-${i}`} className={`flex flex-col gap-1.5 rounded-lg border border-l-4 border-line bg-surface p-3 shadow-sm ${DESIGN_EDGE[st]}`}>
                  <span className="flex items-start gap-2">
                    <span className="min-w-0 flex-1 text-sm font-semibold leading-5 text-fg">{c.element}</span>
                    {c.verified ? (
                      <BadgeCheck size={15} className="mt-0.5 shrink-0 text-emerald-600" aria-label="Verified from code" />
                    ) : (
                      <Bot size={15} className="mt-0.5 shrink-0 text-violet-600" aria-label="Assessed by the AI" />
                    )}
                  </span>
                  <span className="self-start rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium capitalize text-fg-3">{c.kind}</span>
                  {c.detail ? <span className="text-xs leading-5 text-fg-3">{c.detail}</span> : null}
                  {c.files?.length ? (
                    <span className="flex flex-col gap-0.5 border-t border-line-soft pt-1.5">
                      {c.files.slice(0, 3).map((p) => (
                        <FileLink key={p} ctx={ctx} file={p} />
                      ))}
                    </span>
                  ) : null}
                </article>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
};

// ─── API routes ────────────────────────────────────────────────────────
export const RoutesTab = ({ ctx }) => {
  const routes = ctx.set.routes || [];
  return (
    <Card title={`HTTP routes found in the code (${routes.length})`}>
      <p className="-mt-1 text-xs text-dim">
        Read directly from the Express route definitions. "No auth" means no authentication middleware was found on the route,
        its router or its mount point.
      </p>
      {routes.length ? (
        <Table head={["Method", "Path", "Authentication", "Defined in"]}>
          {routes.map((r) => (
            <tr key={`${r.method} ${r.path}`}>
              <td className="px-3 py-2 font-mono text-xs font-semibold">{r.method}</td>
              <td className="px-3 py-2 font-mono text-xs text-fg">{r.path}</td>
              <td className="px-3 py-2">
                {r.auth ? (
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
                    <Lock size={12} /> Required
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-amber-700">
                    <Unlock size={12} /> No auth
                  </span>
                )}
              </td>
              <td className="px-3 py-2">
                <FileLink ctx={ctx} file={r.file} line={r.line} />
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <p className="text-sm text-dim">No Express routes were detected (not an Express app, or routes are built dynamically).</p>
      )}
    </Card>
  );
};

// ─── Tools & files ─────────────────────────────────────────────────────
export const ToolsTab = ({ ctx }) => {
  const inv = ctx.set.inventory;
  const runs = ctx.set.toolRuns || [];
  return (
    <div className="flex flex-col gap-4">
      <Card title="Static analysis tools">
        <Table head={["Tool", "Version", "Status", "Findings", "Time", "Notes"]}>
          {runs.map((t) => (
            <tr key={t.tool}>
              <td className="px-3 py-2 font-medium text-fg">{t.tool}</td>
              <td className="px-3 py-2 text-xs text-dim">{t.version || "—"}</td>
              <td className="px-3 py-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${t.status === "ok" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                  {t.status}
                </span>
              </td>
              <td className="px-3 py-2 tabular-nums">{t.findingCount}</td>
              <td className="px-3 py-2 text-xs tabular-nums text-dim">{(t.durationMs / 1000).toFixed(1)}s</td>
              <td className="px-3 py-2 text-xs text-dim">{t.error || t.note || ""}</td>
            </tr>
          ))}
        </Table>
      </Card>
      {inv ? (
        <Card title={`Files analysed (${inv.totalFiles} files, ${inv.totalLines} lines)`}>
          <div className="flex flex-wrap gap-2 text-xs">
            {Object.entries(inv.languages).map(([lang, s]) => (
              <span key={lang} className="rounded-full bg-muted px-2.5 py-1 text-fg-2">
                {lang}: {s.files} files, {s.lines} lines
              </span>
            ))}
          </div>
          <Table head={["File", "Language", "Lines", "Open findings"]}>
            {inv.files.map((file) => {
              const n = (ctx.set.findings || []).filter((x) => x.file === file.path && x.state === "open").length;
              return (
                <tr key={file.path}>
                  <td className="px-3 py-2">
                    <FileLink ctx={ctx} file={file.path} />
                  </td>
                  <td className="px-3 py-2 text-xs text-dim">{file.language}</td>
                  <td className="px-3 py-2 text-xs tabular-nums text-dim">{file.lines}</td>
                  <td className="px-3 py-2 text-xs tabular-nums">{n ? <span className="font-semibold text-red-600">{n}</span> : "0"}</td>
                </tr>
              );
            })}
          </Table>
        </Card>
      ) : null}
      {ctx.set.repository?.url ? (
        <a href={ctx.set.repository.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-accent no-underline hover:underline">
          Open repository on GitHub <ExternalLink size={13} />
        </a>
      ) : null}
    </div>
  );
};
