import React, { useState } from "react";
import { ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, Tooltip } from "recharts";
import { Link } from "react-router-dom";
import Gauge from "../visual/Gauge";
import { AlertOctagon, AlertTriangle, Bot, Check, CheckCircle2, ChevronDown, ChevronRight, Copy, Download, ExternalLink, FileCode2, Info, Loader2, ShieldAlert, XCircle } from "lucide-react";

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
    <table className="w-full min-w-[640px] border-collapse text-left text-sm">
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

export const DECISION = {
  go: { label: "GO", text: "Ready to deploy", style: "bg-emerald-600 text-white", ring: "border-emerald-300 bg-emerald-50", Icon: CheckCircle2 },
  "go-with-risks": { label: "GO WITH RISKS", text: "Can be deployed, but known risks remain", style: "bg-amber-500 text-white", ring: "border-amber-300 bg-amber-50", Icon: AlertTriangle },
  "no-go": { label: "NO-GO", text: "Not ready: fix the blockers first", style: "bg-red-600 text-white", ring: "border-red-300 bg-red-50", Icon: AlertOctagon },
};

const CATEGORY_LABEL = { codeReview: "Code review", testing: "Testing", security: "Security", configuration: "Configuration" };
const scoreTone = (n) => (n >= 80 ? "bg-emerald-500" : n >= 50 ? "bg-amber-500" : "bg-red-500");

// ─── Readiness ─────────────────────────────────────────────────────────
/** A plain-language fix for each kind of blocker; configuration checks carry their own. */
const fixFor = (b, checks) => {
  if (b.source === "Configuration check") {
    const c = (checks || []).find((x) => x.title === b.title);
    return { text: c?.fix || "Fix the file named in the Checks tab, then re-assess.", tab: "checks", cta: "Open the check" };
  }
  if (b.source === "Dependency audit") return { text: "Upgrade the vulnerable packages to the fixed versions, commit, then re-assess.", tab: "dependencies", cta: "See the packages" };
  if (b.source === "Testing") return { text: "Fix the code behind the failing tests (the Testing phase shows which cases fail), push, re-run the tests and approve them.", to: "testing", cta: "Open Testing" };
  if (/not implemented/i.test(b.title)) return { text: "Implement the requirement in the repository, push, then re-analyse in the Development phase.", to: "development", cta: "Open Development" };
  return { text: "Fix or dismiss the critical findings in the Development phase, push, re-analyse and approve the review.", to: "development", cta: "Open Development" };
};

const FixLink = ({ ctx, fix }) =>
  fix.tab ? (
    <button type="button" onClick={() => ctx.setTab?.(fix.tab)} className="text-xs font-semibold text-[#185fa5] hover:underline">
      {fix.cta} →
    </button>
  ) : (
    <Link to={`/projects/${ctx.projectId}/${fix.to}`} className="text-xs font-semibold text-[#185fa5] no-underline hover:underline">
      {fix.cta} →
    </Link>
  );

export const ReadinessTab = ({ ctx }) => {
  const r = ctx.set.readiness;
  if (!r) return <Card><p className="text-sm text-slate-500">The readiness assessment did not complete.</p></Card>;
  const d = DECISION[r.decision];
  const checks = ctx.set.checks || [];
  const count = (st) => checks.filter((c) => c.status === st && !(ctx.set.overrides || {})[c.id]).length;
  return (
    <div className="flex flex-col gap-4">
      <section className={`flex flex-wrap items-center gap-5 rounded-xl border-2 px-5 py-5 ${d.ring}`}>
        <span className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-lg font-bold ${d.style}`}>
          <d.Icon size={20} /> {d.label}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-base font-semibold text-slate-900">{d.text}</span>
          <span className="text-sm text-slate-600">
            Readiness score <strong className="tabular-nums">{r.score}/100</strong> (GO needs ≥ {r.threshold}, no blockers and no open high-severity issues).
            Decided by fixed rules, not by the AI.
          </span>
          {r.overridden ? (
            <button type="button" onClick={() => ctx.setTab?.("checks")} className="mt-1 self-start text-xs font-semibold text-sky-700 hover:underline">
              Includes {r.overridden} manual decision{r.overridden === 1 ? "" : "s"} on configuration checks →
            </button>
          ) : null}
        </div>
        <Gauge value={r.score} label="" sublabel="" bands={[50, r.threshold]} size={130} />
      </section>

      <Card title={r.blockers.length ? `Fix these first (${r.blockers.length} blocker${r.blockers.length === 1 ? "" : "s"})` : "Blockers"}>
        {r.blockers.length ? (
          <ol className="flex flex-col gap-3">
            {r.blockers.map((b, i) => {
              const fix = fixFor(b, checks);
              return (
                <li key={i} className="flex gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-600 text-xs font-bold text-white">{i + 1}</span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span>
                      <span className="text-xs font-semibold uppercase tracking-wide text-red-500">{b.source} · </span>
                      <span className="font-semibold text-red-900">{b.title}</span>
                    </span>
                    {b.detail ? <span className="break-words text-xs text-red-800">{b.detail}</span> : null}
                    <span className="mt-1 rounded-md bg-white/80 px-2.5 py-1.5 text-xs text-slate-700">
                      <span className="font-semibold">How to fix: </span>
                      {fix.text} <FixLink ctx={ctx} fix={fix} />
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="flex items-center gap-2 text-sm text-emerald-700">
            <CheckCircle2 size={15} /> Nothing blocks this release.
          </p>
        )}
      </Card>

      <Card title="Category scores">
        <div className="grid items-center gap-4 md:grid-cols-[1fr_1fr]">
          <div className="h-[220px]">
            <ResponsiveContainer>
              <RadarChart data={Object.entries(r.categories).map(([k, v]) => ({ axis: CATEGORY_LABEL[k], value: v }))} outerRadius="70%">
                <PolarGrid stroke="#e2e8f0" />
                <PolarAngleAxis dataKey="axis" tick={{ fontSize: 11, fill: "#475569" }} />
                <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                <Radar dataKey="value" stroke={r.decision === "no-go" ? "#dc2626" : r.decision === "go" ? "#059669" : "#d97706"} fill={r.decision === "no-go" ? "#dc2626" : r.decision === "go" ? "#059669" : "#d97706"} fillOpacity={0.3} />
                <Tooltip />
              </RadarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-col gap-3">
            {Object.entries(r.categories).map(([k, v]) => (
              <div key={k} className="flex flex-col gap-1">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-700">
                    {CATEGORY_LABEL[k]} <span className="text-xs text-slate-400">· weight {Math.round(r.weights[k] * 100)}%</span>
                  </span>
                  <span className="font-semibold tabular-nums text-slate-900">{v}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full ${scoreTone(v)}`} style={{ width: `${v}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <Collapsible title={`Risks (${r.risks.length})`} defaultOpen={false}>
        {r.risks.length ? (
          <ul className="flex flex-col gap-1.5 text-sm">
            {r.risks.map((x, i) => (
              <li key={i} className="flex gap-2 text-amber-900">
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" />
                <span>
                  <span className="text-xs font-semibold uppercase tracking-wide text-amber-600">{x.source} · </span>
                  {x.title}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">No known risks.</p>
        )}
      </Collapsible>

      <Collapsible title={`Configuration and security checks (${checks.length})`} defaultOpen={false}
        hint={`${count("fail")} failed · ${count("warn")} warnings · ${count("pass")} passed`}>
        <p className="text-sm text-slate-600">The full list, with a fix for each failed check, is on the Checks tab.</p>
        <button type="button" onClick={() => ctx.setTab?.("checks")} className="self-start rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
          Open the checks list →
        </button>
      </Collapsible>
    </div>
  );
};

const Collapsible = ({ title, hint, defaultOpen, children }) => {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 px-4 py-3 text-left sm:px-5">
        {open ? <ChevronDown size={15} className="text-slate-400" /> : <ChevronRight size={15} className="text-slate-400" />}
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {hint ? <span className="ml-auto text-xs text-slate-500">{hint}</span> : null}
      </button>
      {open ? <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 sm:px-5">{children}</div> : null}
    </section>
  );
};

// ─── Report ────────────────────────────────────────────────────────────
const EFFORT = { small: "bg-emerald-50 text-emerald-700", medium: "bg-amber-50 text-amber-700", large: "bg-red-50 text-red-700" };
const STAGES = [
  ["before", "Before deployment"],
  ["deploy", "Deployment"],
  ["after", "After deployment"],
  ["rollback", "If something goes wrong"],
];

export const ReportTab = ({ ctx }) => {
  const rep = ctx.set.report;
  if (!rep) return <Card><p className="text-sm text-slate-500">The written report was not generated (the AI step failed). The decision above still stands; run the assessment again to get the report.</p></Card>;
  return (
    <div className="flex flex-col gap-4">
      <Card title="Summary" right={<span className="inline-flex items-center gap-1 text-xs text-violet-700"><Bot size={12} /> Written by AI from the computed results</span>}>
        <p className="text-sm leading-6 text-slate-700">{rep.summary}</p>
      </Card>
      <Card title="Remediation plan">
        <ol className="flex flex-col gap-2">
          {rep.remediation.map((a, i) => (
            <li key={i} className="flex gap-3 rounded-md border border-slate-200 px-3 py-2 text-sm">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{i + 1}</span>
              <span className="flex-1">
                <span className="font-medium text-slate-900">{a.title}</span>
                {a.why ? <span className="block text-xs text-slate-600">{a.why}</span> : null}
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                {a.blocking ? <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">Blocker</span> : null}
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${EFFORT[a.effort]}`}>{a.effort}</span>
              </span>
            </li>
          ))}
        </ol>
      </Card>
      <ChecklistCard items={rep.checklist} progress={ctx.set.checklistProgress} onChange={ctx.onChecklist} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Rollback plan">
          <p className="text-sm leading-6 text-slate-700">{rep.rollbackPlan || "—"}</p>
        </Card>
        <Card title="What to monitor after release">
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-slate-700">
            {(rep.monitoring || []).map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
};

const ChecklistCard = ({ items, progress = {}, onChange }) => {
  const [noteFor, setNoteFor] = useState(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const total = items.length;
  const completed = items.filter((_, i) => progress[i]?.done).length;
  const save = async (i, body) => {
    setBusy(i);
    setError("");
    try {
      await onChange(i, body);
      setNoteFor(null);
    } catch (e) {
      setError(e?.response?.data?.error || e?.message || "Could not save");
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card
      title="Deployment checklist"
      right={
        <span className="flex items-center gap-2 text-xs text-slate-500">
          <span className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-200">
            <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${total ? (completed / total) * 100 : 0}%` }} />
          </span>
          {completed}/{total} done{onChange ? "" : " (read-only)"}
        </span>
      }
    >
      {error ? <p className="text-xs text-red-600" role="alert">{error}</p> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {STAGES.map(([stage, label]) => {
          const list = items.map((x, i) => ({ ...x, i })).filter((x) => x.stage === stage);
          if (!list.length) return null;
          return (
            <div key={stage} className="flex flex-col gap-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</h4>
              {list.map((x) => {
                const pr = progress[x.i] || {};
                return (
                  <div key={x.i} className={`rounded-md px-2 py-1.5 ${pr.done ? "bg-emerald-50/60" : "hover:bg-slate-50"}`}>
                    <label className={`flex items-start gap-2 text-sm ${onChange ? "cursor-pointer" : ""}`}>
                      <input
                        type="checkbox"
                        checked={!!pr.done}
                        disabled={!onChange || busy === x.i}
                        onChange={() => save(x.i, { done: !pr.done, note: pr.note || "" })}
                        className="mt-1 h-4 w-4 rounded border-slate-300 accent-emerald-600"
                      />
                      <span className={`min-w-0 flex-1 ${pr.done ? "text-slate-500 line-through" : "text-slate-800"}`}>
                        {x.item}
                        {x.detail ? <span className="block text-xs text-slate-500 no-underline">{x.detail}</span> : null}
                      </span>
                      {busy === x.i ? <Loader2 size={13} className="mt-1 animate-spin text-slate-400" /> : null}
                    </label>
                    {pr.note ? <p className="ml-6 mt-0.5 text-xs italic text-slate-600">Note: {pr.note}</p> : null}
                    {pr.done && pr.at ? <p className="ml-6 text-[10px] text-slate-400">Done {new Date(pr.at).toLocaleString()}</p> : null}
                    {onChange ? (
                      noteFor === x.i ? (
                        <div className="ml-6 mt-1 flex gap-1.5">
                          <input
                            autoFocus
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && save(x.i, { done: !!pr.done, note })}
                            maxLength={500}
                            placeholder="e.g. verified on staging by …"
                            className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-xs focus:border-[#185fa5] focus:outline-none"
                          />
                          <button type="button" onClick={() => save(x.i, { done: !!pr.done, note })} className="rounded bg-[#185fa5] px-2 py-1 text-xs font-semibold text-white">
                            Save
                          </button>
                          <button type="button" onClick={() => setNoteFor(null)} className="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100">
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setNoteFor(x.i);
                            setNote(pr.note || "");
                          }}
                          className="ml-6 text-[11px] font-medium text-[#185fa5] hover:underline"
                        >
                          {pr.note ? "Edit note" : "Add note"}
                        </button>
                      )
                    ) : null}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </Card>
  );
};

// ─── Checks ────────────────────────────────────────────────────────────
const CHECK_STATUS = {
  pass: { label: "Pass", style: "bg-emerald-50 text-emerald-700 border-emerald-200", Icon: CheckCircle2 },
  warn: { label: "Warning", style: "bg-amber-50 text-amber-700 border-amber-200", Icon: AlertTriangle },
  fail: { label: "Fail", style: "bg-red-50 text-red-700 border-red-200", Icon: XCircle },
  info: { label: "Info", style: "bg-slate-50 text-slate-600 border-slate-200", Icon: Info },
};

const OVERRIDE_LABEL = { resolved: "Resolved by hand", "not-applicable": "Not applicable" };

const CheckCard = ({ c, override, canEdit, onOverride }) => {
  const st = CHECK_STATUS[c.status];
  const [mode, setMode] = useState(null); // "resolved" | "not-applicable"
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const actionable = c.status === "fail" || c.status === "warn";
  const save = async (body) => {
    setBusy(true);
    setError("");
    try {
      await onOverride(c.id, body);
      setMode(null);
      setReason("");
    } catch (e) {
      setError(e?.response?.data?.error || e?.message || "Could not save");
    } finally {
      setBusy(false);
    }
  };
  const edge = override ? "border-l-sky-500" : { fail: "border-l-red-500", warn: "border-l-amber-400", pass: "border-l-emerald-500", info: "border-l-slate-300" }[c.status];
  return (
    <article className={`flex flex-col gap-2 rounded-xl border border-l-4 border-slate-200 bg-white p-3.5 shadow-sm ${edge}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${st.style} ${override ? "line-through opacity-60" : ""}`}>
          <st.Icon size={11} /> {st.label}
        </span>
        {override ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
            <CheckCircle2 size={11} /> {OVERRIDE_LABEL[override.status]}
          </span>
        ) : null}
        {c.blocking && c.status === "fail" && !override ? <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">Blocks release</span> : null}
        <span className="ml-auto text-[11px] capitalize text-slate-400">{c.category}</span>
      </div>
      <p className="text-sm font-semibold text-slate-900">{c.title}</p>
      {c.detail ? <p className="text-xs leading-5 text-slate-600">{c.detail}</p> : null}
      {c.files?.length ? <p className="font-mono text-[11px] text-slate-400">{c.files.join(", ")}</p> : null}
      {actionable && c.fix && !override ? (
        <p className="rounded-md bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
          <span className="font-semibold">How to fix: </span>
          {c.fix}
        </p>
      ) : null}
      {override ? (
        <div className="rounded-md bg-sky-50 px-2.5 py-1.5 text-xs text-sky-900">
          <span className="font-semibold">Reason: </span>
          {override.reason}
          <span className="block text-[10px] text-sky-700/70">{new Date(override.at).toLocaleString()}</span>
        </div>
      ) : null}
      {canEdit && actionable ? (
        mode ? (
          <div className="flex flex-col gap-1.5 rounded-md border border-slate-200 p-2">
            <label className="text-[11px] font-medium text-slate-600">
              {mode === "resolved" ? "How was it fixed or verified?" : "Why does it not apply to this release?"}
              <textarea
                autoFocus
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={1000}
                placeholder={mode === "resolved" ? "e.g. CI runs in the company GitLab pipeline (link …)" : "e.g. demo release, not deployed to production"}
                className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-xs font-normal focus:border-[#185fa5] focus:outline-none"
              />
            </label>
            {error ? <p className="text-[11px] text-red-600" role="alert">{error}</p> : null}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busy || reason.trim().length < 10}
                onClick={() => save({ status: mode, reason })}
                className="inline-flex items-center gap-1 rounded bg-[#185fa5] px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
              >
                {busy ? <Loader2 size={11} className="animate-spin" /> : null} Save decision
              </button>
              <button type="button" onClick={() => setMode(null)} className="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100">
                Cancel
              </button>
              <span className="ml-auto text-[10px] text-slate-400">{reason.trim().length < 10 ? `${10 - reason.trim().length} more characters` : "Readiness is recalculated"}</span>
            </div>
          </div>
        ) : override ? (
          <button type="button" disabled={busy} onClick={() => save({ status: null })} className="self-start text-[11px] font-medium text-slate-500 hover:text-red-600 hover:underline">
            {busy ? "Undoing…" : "Undo decision"}
          </button>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => setMode("resolved")} className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">
              <CheckCircle2 size={12} /> Mark resolved
            </button>
            <button type="button" onClick={() => setMode("not-applicable")} className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50">
              Not applicable
            </button>
          </div>
        )
      ) : null}
    </article>
  );
};

export const ChecksTab = ({ ctx }) => {
  const checks = ctx.set.checks || [];
  const overrides = ctx.set.overrides || {};
  const nOver = Object.keys(overrides).length;
  const groups = [
    ["fail", "Failed", "bg-red-500"],
    ["warn", "Warnings", "bg-amber-400"],
    ["info", "Information", "bg-slate-400"],
    ["pass", "Passed", "bg-emerald-500"],
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <span className="text-sm font-semibold text-slate-900">Configuration and security checks ({checks.length})</span>
        <span className="text-xs text-slate-500">Read from the tested commit's files and the earlier phases. Nothing is executed.</span>
        {nOver ? (
          <span className="ml-auto rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-700">
            {nOver} manual decision{nOver === 1 ? "" : "s"} · readiness recalculated
          </span>
        ) : null}
      </div>
      {ctx.canEdit ? (
        <p className="-mt-2 text-xs text-slate-500">
          If a failed check or warning is handled outside what the scan can see, mark it <span className="font-semibold">resolved</span> or{" "}
          <span className="font-semibold">not applicable</span> with a reason. The score and GO / NO-GO are recalculated with the same rules.
          Blockers from other phases (critical findings, failing tests) must be fixed in those phases.
          {!ctx.editable ? " This opens a revision draft of the approved assessment." : ""}
        </p>
      ) : null}
      {groups.map(([status, label, dot]) => {
        const list = checks.filter((c) => c.status === status);
        if (!list.length) return null;
        return (
          <section key={status} className="flex flex-col gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <span className={`h-2.5 w-2.5 rounded-full ${dot}`} /> {label}
              <span className="rounded-full bg-slate-100 px-2 text-xs font-semibold text-slate-600">{list.length}</span>
            </h3>
            <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
              {list.map((c) => (
                <CheckCard key={c.id} c={c} override={overrides[c.id]} canEdit={ctx.canEdit} onOverride={ctx.onOverride} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
};

// ─── Dependencies ──────────────────────────────────────────────────────
const VULN_STYLE = { critical: "bg-red-600 text-white", high: "bg-red-100 text-red-800", moderate: "bg-amber-100 text-amber-800", low: "bg-slate-100 text-slate-700" };

export const DependenciesTab = ({ ctx }) => {
  const a = ctx.set.audit;
  if (!a) return <Card><p className="text-sm text-slate-500">The dependency audit did not run.</p></Card>;
  return (
    <div className="flex flex-col gap-4">
      <Card title="Dependency audit">
        <div className="flex flex-wrap gap-2">
          {["critical", "high", "moderate", "low"].map((s) => (
            <span key={s} className={`rounded-md px-3 py-1.5 text-sm font-semibold ${VULN_STYLE[s]}`}>
              {a.counts?.[s] || 0} {s}
            </span>
          ))}
        </div>
        <ul className="text-xs text-slate-500">
          {(a.runs || []).map((r) => (
            <li key={r.tool}>
              <span className="font-medium text-slate-700">{r.tool}</span>: {r.status} · {r.detail}
            </li>
          ))}
          {!a.runs?.length ? <li>No dependency manifest (package.json / requirements.txt) found.</li> : null}
        </ul>
      </Card>
      {a.vulnerabilities?.length ? (
        <Card title="Vulnerable packages">
          <Table head={["Severity", "Package", "Issue", "Fix"]}>
            {a.vulnerabilities.map((v, i) => (
              <tr key={`${v.package}-${i}`}>
                <td className="px-3 py-2">
                  <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold uppercase ${VULN_STYLE[v.severity]}`}>{v.severity}</span>
                </td>
                <td className="px-3 py-2">
                  <span className="font-mono text-xs text-slate-900">{v.package}</span>
                  <span className="block text-[11px] text-slate-400">
                    {v.range} · {v.direct ? "direct" : "indirect"} dependency
                  </span>
                </td>
                <td className="px-3 py-2 text-slate-700">
                  {v.title}
                  {v.advisory ? (
                    <a href={v.advisory} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-0.5 text-xs text-[#185fa5] no-underline hover:underline">
                      advisory <ExternalLink size={10} />
                    </a>
                  ) : null}
                </td>
                <td className="px-3 py-2 text-xs text-slate-600">{v.fix}</td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : (
        <Card>
          <p className="flex items-center gap-2 text-sm text-emerald-700">
            <ShieldAlert size={15} /> No known vulnerabilities in the declared dependencies.
          </p>
        </Card>
      )}
    </div>
  );
};

// ─── Suggested files ───────────────────────────────────────────────────
const FileCard = ({ file, defaultOpen }) => {
  const [open, setOpen] = useState(defaultOpen);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(file.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([file.content], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = file.path.split("/").pop();
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <article className="rounded-lg border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 px-4 py-3">
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex flex-1 items-center gap-2 text-left" aria-expanded={open}>
          {open ? <ChevronDown size={15} className="text-slate-400" /> : <ChevronRight size={15} className="text-slate-400" />}
          <FileCode2 size={15} className="text-[#185fa5]" />
          <span className="font-mono text-sm text-slate-900">{file.path}</span>
          <span className="text-xs text-slate-500">{file.reason}</span>
        </button>
        <button type="button" onClick={copy} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50">
          {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? "Copied" : "Copy"}
        </button>
        <button type="button" onClick={download} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50">
          <Download size={12} /> Download
        </button>
      </div>
      {open ? <pre className="overflow-x-auto border-t border-slate-100 bg-slate-900 p-4 font-mono text-xs leading-5 text-slate-100">{file.content}</pre> : null}
    </article>
  );
};

export const FilesTab = ({ ctx }) => {
  const files = ctx.set.suggestedFiles || [];
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-slate-500">
        Generated from the repository (language, environment variables, port, health endpoint) for the checks that warned. They are suggestions:
        review them and add them to your repository yourself. Nothing is pushed.
      </p>
      {files.length ? files.map((f, i) => <FileCard key={f.path} file={f} defaultOpen={i === 0} />) : <Card><p className="text-sm text-slate-500">No files to suggest: the repository already has what the checks look for.</p></Card>}
    </div>
  );
};
