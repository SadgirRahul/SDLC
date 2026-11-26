import React, { useMemo, useState } from "react";
import { AlertTriangle, BadgeCheck, Bot, CheckCircle2, CircleDashed, ExternalLink, Lock, Unlock, XCircle } from "lucide-react";
import FindingCard, { SEVERITY_STYLE } from "./FindingCard";
import ReqChips from "../design/ReqChips";
import Gauge from "../visual/Gauge";
import CodeHeatmap from "../visual/CodeHeatmap";

const SEV_FILL = { critical: "#b91c1c", high: "#ef4444", medium: "#f59e0b", low: "#94a3b8" };

const Card = ({ title, right, children }) => (
  <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
    {title || right ? (
      <div className="flex flex-wrap items-center gap-2">
        {title ? <h3 className="text-sm font-semibold text-slate-900">{title}</h3> : null}
        {right ? <div className="ml-auto flex flex-wrap items-center gap-2">{right}</div> : null}
      </div>
    ) : null}
    {children}
  </section>
);

const Table = ({ head, children }) => (
  <div className="overflow-x-auto rounded-lg border border-slate-200">
    <table className="w-full min-w-[680px] border-collapse text-left text-sm">
      <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
        <tr>
          {head.map((h) => (
            <th key={h} className="px-3 py-2 font-semibold">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100 align-top">{children}</tbody>
    </table>
  </div>
);

const FileLink = ({ ctx, file, line }) =>
  ctx.githubUrl ? (
    <a href={ctx.githubUrl(file, line)} target="_blank" rel="noreferrer" className="font-mono text-xs text-[#185fa5] no-underline hover:underline">
      {file}
      {line ? `:${line}` : ""}
    </a>
  ) : (
    <span className="font-mono text-xs">{file}</span>
  );

const Stat = ({ label, value, tone = "text-slate-900", hint }) => (
  <div className="flex flex-col rounded-lg border border-slate-200 bg-white px-4 py-3">
    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
    <span className={`text-2xl font-bold tabular-nums ${tone}`}>{value}</span>
    {hint ? <span className="text-xs text-slate-500">{hint}</span> : null}
  </div>
);

// ─── Summary ───────────────────────────────────────────────────────────
export const SummaryTab = ({ ctx }) => {
  const s = ctx.set.summary;
  if (!s) return <Card><p className="text-sm text-slate-500">No results yet.</p></Card>;
  const healthTone = s.healthScore >= 80 ? "text-emerald-600" : s.healthScore >= 50 ? "text-amber-600" : "text-red-600";
  const req = s.requirements;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Code health" value={s.healthScore} tone={healthTone} hint="100 minus weighted open findings" />
        <Stat label="Open findings" value={s.openFindings} hint={`${s.totalFindings} found in total`} />
        <Stat
          label="Requirements implemented"
          value={`${s.implementationPercent}%`}
          tone={s.implementationPercent >= 90 ? "text-emerald-600" : "text-amber-600"}
          hint={`${req.implemented} full · ${req.partial} partial · ${req.missing} missing`}
        />
        <Stat label="Design deviations" value={s.designDeviations} tone={s.designDeviations ? "text-amber-600" : "text-emerald-600"} hint="vs approved design" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
        <section className="flex items-center justify-center rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <Gauge value={s.healthScore} label="Code health" sublabel={`${s.openFindings} open findings`} size={220} />
        </section>
        <Card title="Open findings by severity">
          <div className="flex h-8 w-full overflow-hidden rounded-lg bg-slate-100" role="img" aria-label="Open findings by severity">
            {["critical", "high", "medium", "low"].map((sev) =>
              s.bySeverity[sev] ? (
                <button
                  key={sev}
                  type="button"
                  onClick={() => ctx.openFindings({ severity: sev })}
                  title={`${s.bySeverity[sev]} ${sev}`}
                  style={{ width: `${(s.bySeverity[sev] / Math.max(1, s.openFindings)) * 100}%`, background: SEV_FILL[sev] }}
                  className="flex items-center justify-center text-xs font-bold text-white hover:opacity-90"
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
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Who found them</span>
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
              {[
                ["tool", "#0ea5e9"],
                ["both", "#10b981"],
                ["ai", "#8b5cf6"],
              ].map(([k, color]) =>
                s.bySource[k] ? <span key={k} style={{ width: `${(s.bySource[k] / Math.max(1, s.totalFindings)) * 100}%`, background: color }} /> : null
              )}
            </div>
            <p className="text-xs text-slate-500">
              <span className="text-sky-600">■</span> {s.bySource.tool} static analysis only · <span className="text-emerald-600">■</span> {s.bySource.both} tool + AI ·{" "}
              <span className="text-violet-600">■</span> {s.bySource.ai} AI review only
            </p>
          </div>
        </Card>
      </div>

      <CodeHeatmap inventory={ctx.set.inventory} findings={ctx.set.findings} onSelectFile={(file) => ctx.openFindings({ q: file })} />

      {s.text ? (
        <Card title="Reviewer summary">
          <p className="text-sm leading-6 text-slate-700">{s.text}</p>
          {s.relevance != null ? (
            <p className="text-xs text-slate-500">Repository matches the project's requirements: {Math.round(s.relevance)}%.</p>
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

  const select = (id, label, key, options) => (
    <label htmlFor={id} className="flex items-center gap-1.5 text-xs text-slate-500">
      {label}
      <select
        id={id}
        value={f[key] || ""}
        onChange={(e) => setF({ ...f, [key]: e.target.value || undefined })}
        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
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
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <label htmlFor="finding-search" className="sr-only">
          Search findings
        </label>
        <input
          id="finding-search"
          value={f.q || ""}
          onChange={(e) => setF({ ...f, q: e.target.value })}
          placeholder="Search title or file…"
          className="min-w-[180px] flex-1 rounded-md border border-slate-200 px-3 py-1.5 text-sm"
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
      <p className="text-xs text-slate-500">
        Showing {shown.length} of {findings.length} findings. Click a finding for details, the suggested fix and actions.
      </p>
      {shown.map((x) => (
        <FindingCard key={x.id} finding={x} githubUrl={ctx.githubUrl} lookup={ctx.lookup} editable={ctx.editable} onUpdate={ctx.onUpdateFinding} />
      ))}
      {shown.length === 0 ? <Card><p className="text-sm text-slate-500">No findings match these filters.</p></Card> : null}
    </div>
  );
};

// ─── Requirements ──────────────────────────────────────────────────────
const REQ_STATUS = {
  implemented: { label: "Implemented", style: "bg-emerald-50 text-emerald-700 border-emerald-200", Icon: CheckCircle2 },
  partial: { label: "Partial", style: "bg-amber-50 text-amber-700 border-amber-200", Icon: CircleDashed },
  missing: { label: "Missing", style: "bg-red-50 text-red-700 border-red-200", Icon: XCircle },
  unknown: { label: "Not assessed", style: "bg-slate-50 text-slate-600 border-slate-200", Icon: CircleDashed },
};

export const RequirementsTab = ({ ctx }) => {
  const rows = ctx.set.requirementMap || [];
  const findingsFor = (id) => (ctx.set.findings || []).filter((f) => f.state === "open" && f.requirementIds?.includes(id)).length;
  return (
    <Card title="Requirement → code traceability">
      <p className="-mt-1 text-xs text-slate-500">
        Which files implement each approved requirement, and whether open findings affect it. Infrastructure NFRs (TLS, uptime)
        usually can't be seen in application code and show as missing.
      </p>
      <Table head={["Requirement", "Description", "Status", "Implemented in", "Open findings"]}>
        {rows.map((r) => {
          const st = REQ_STATUS[r.status] || REQ_STATUS.unknown;
          const n = findingsFor(r.id);
          return (
            <tr key={r.id}>
              <td className="whitespace-nowrap px-3 py-2">
                <ReqChips ids={[r.id]} lookup={ctx.lookup} />
                <span className="mt-1 block text-[11px] text-slate-400">{r.priority}</span>
              </td>
              <td className="px-3 py-2 text-slate-700">
                {r.description}
                {r.gaps ? <span className="mt-1 block text-xs text-amber-700">{r.gaps}</span> : null}
                {r.evidence && r.status === "implemented" ? <span className="mt-1 block text-xs text-slate-500">{r.evidence}</span> : null}
              </td>
              <td className="px-3 py-2">
                <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${st.style}`}>
                  <st.Icon size={12} /> {st.label}
                </span>
              </td>
              <td className="px-3 py-2">
                <span className="flex flex-col gap-0.5">
                  {r.files.length ? r.files.map((p) => <FileLink key={p} ctx={ctx} file={p} />) : <span className="text-xs text-slate-400">—</span>}
                </span>
              </td>
              <td className="px-3 py-2">
                {n ? (
                  <button type="button" onClick={() => ctx.openFindings({ q: "" , requirement: r.id })} className="text-xs font-semibold text-red-600 hover:underline">
                    {n} open
                  </button>
                ) : (
                  <span className="text-xs text-slate-400">0</span>
                )}
              </td>
            </tr>
          );
        })}
      </Table>
    </Card>
  );
};

// ─── Design check ──────────────────────────────────────────────────────
const DESIGN_STATUS = {
  deviates: { label: "Deviates", style: "bg-amber-50 text-amber-700 border-amber-200" },
  missing: { label: "Missing", style: "bg-red-50 text-red-700 border-red-200" },
  matches: { label: "Matches", style: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

export const DesignCheckTab = ({ ctx }) => {
  const checks = [...(ctx.set.designChecks || [])].sort(
    (a, b) => ["missing", "deviates", "matches"].indexOf(a.status) - ["missing", "deviates", "matches"].indexOf(b.status)
  );
  return (
    <Card title={`Code vs approved design v${ctx.set.designVersion}`}>
      <p className="-mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1">
          <BadgeCheck size={13} className="text-emerald-600" /> Verified from the code (endpoints are read from the route definitions)
        </span>
        <span className="inline-flex items-center gap-1">
          <Bot size={13} className="text-violet-600" /> Assessed by the AI review
        </span>
      </p>
      <Table head={["Design element", "Kind", "Status", "Detail", "Files", "Checked by"]}>
        {checks.map((c, i) => {
          const st = DESIGN_STATUS[c.status] || DESIGN_STATUS.matches;
          return (
            <tr key={`${c.element}-${i}`}>
              <td className="px-3 py-2 font-medium text-slate-900">{c.element}</td>
              <td className="px-3 py-2 capitalize text-slate-600">{c.kind}</td>
              <td className="px-3 py-2">
                <span className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${st.style}`}>{st.label}</span>
              </td>
              <td className="px-3 py-2 text-slate-600">{c.detail}</td>
              <td className="px-3 py-2">
                <span className="flex flex-col gap-0.5">{(c.files || []).map((p) => <FileLink key={p} ctx={ctx} file={p} />)}</span>
              </td>
              <td className="px-3 py-2">
                {c.verified ? (
                  <BadgeCheck size={15} className="text-emerald-600" aria-label="Verified from code" />
                ) : (
                  <Bot size={15} className="text-violet-600" aria-label="AI" />
                )}
              </td>
            </tr>
          );
        })}
      </Table>
    </Card>
  );
};

// ─── API routes ────────────────────────────────────────────────────────
export const RoutesTab = ({ ctx }) => {
  const routes = ctx.set.routes || [];
  return (
    <Card title={`HTTP routes found in the code (${routes.length})`}>
      <p className="-mt-1 text-xs text-slate-500">
        Read directly from the Express route definitions. "No auth" means no authentication middleware was found on the route,
        its router or its mount point.
      </p>
      {routes.length ? (
        <Table head={["Method", "Path", "Authentication", "Defined in"]}>
          {routes.map((r) => (
            <tr key={`${r.method} ${r.path}`}>
              <td className="px-3 py-2 font-mono text-xs font-semibold">{r.method}</td>
              <td className="px-3 py-2 font-mono text-xs text-slate-800">{r.path}</td>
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
        <p className="text-sm text-slate-500">No Express routes were detected (not an Express app, or routes are built dynamically).</p>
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
              <td className="px-3 py-2 font-medium text-slate-900">{t.tool}</td>
              <td className="px-3 py-2 text-xs text-slate-500">{t.version || "—"}</td>
              <td className="px-3 py-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${t.status === "ok" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                  {t.status}
                </span>
              </td>
              <td className="px-3 py-2 tabular-nums">{t.findingCount}</td>
              <td className="px-3 py-2 text-xs tabular-nums text-slate-500">{(t.durationMs / 1000).toFixed(1)}s</td>
              <td className="px-3 py-2 text-xs text-slate-500">{t.error || t.note || ""}</td>
            </tr>
          ))}
        </Table>
      </Card>
      {inv ? (
        <Card title={`Files analysed (${inv.totalFiles} files, ${inv.totalLines} lines)`}>
          <div className="flex flex-wrap gap-2 text-xs">
            {Object.entries(inv.languages).map(([lang, s]) => (
              <span key={lang} className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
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
                  <td className="px-3 py-2 text-xs text-slate-500">{file.language}</td>
                  <td className="px-3 py-2 text-xs tabular-nums text-slate-500">{file.lines}</td>
                  <td className="px-3 py-2 text-xs tabular-nums">{n ? <span className="font-semibold text-red-600">{n}</span> : "0"}</td>
                </tr>
              );
            })}
          </Table>
        </Card>
      ) : null}
      {ctx.set.repository?.url ? (
        <a href={ctx.set.repository.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-[#185fa5] no-underline hover:underline">
          Open repository on GitHub <ExternalLink size={13} />
        </a>
      ) : null}
    </div>
  );
};
