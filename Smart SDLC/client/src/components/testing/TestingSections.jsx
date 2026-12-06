import React, { useMemo, useState } from "react";
import { AlertTriangle, Bot, CheckCircle2, ChevronDown, ChevronRight, CircleDashed, ExternalLink, FileCode2, Hand, MinusCircle, Pencil, Plus, Search, Sparkles, X, XCircle } from "lucide-react";
import { AiFixPanel, CaseEditor, CodeEditor, nextCaseId } from "./TestEditors";
import ReqChips from "../design/ReqChips";
import TestGrid, { PassRing } from "../visual/TestGrid";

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

const Stat = ({ label, value, tone = "text-slate-900", hint }) => (
  <div className="flex flex-col rounded-lg border border-slate-200 bg-white px-4 py-3">
    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</span>
    <span className={`text-2xl font-bold tabular-nums ${tone}`}>{value}</span>
    {hint ? <span className="text-xs text-slate-500">{hint}</span> : null}
  </div>
);

export const RESULT_STYLE = {
  passed: { label: "Passed", style: "bg-emerald-50 text-emerald-700 border-emerald-200", Icon: CheckCircle2 },
  failed: { label: "Failed", style: "bg-red-50 text-red-700 border-red-200", Icon: XCircle },
  error: { label: "Could not run", style: "bg-red-50 text-red-700 border-red-200", Icon: AlertTriangle },
  skipped: { label: "Skipped", style: "bg-slate-50 text-slate-600 border-slate-200", Icon: MinusCircle },
};

const VERDICT = {
  "code-bug": { label: "Bug in the code", style: "bg-red-600 text-white" },
  "test-bug": { label: "Problem in the test", style: "bg-amber-100 text-amber-800 border border-amber-200" },
  environment: { label: "Environment", style: "bg-slate-100 text-slate-700 border border-slate-200" },
};

const ResultBadge = ({ status }) => {
  const s = RESULT_STYLE[status] || RESULT_STYLE.skipped;
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${s.style}`}>
      <s.Icon size={12} /> {s.label}
    </span>
  );
};

// ─── Overview ──────────────────────────────────────────────────────────
export const OverviewTab = ({ ctx }) => {
  const s = ctx.set.summary;
  const cov = ctx.set.coverage;
  const files = ctx.set.testFiles || [];
  const validFiles = files.filter((f) => f.valid);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Acceptance cases" value={(ctx.set.testCases || []).length} hint={`${(ctx.set.testCases || []).filter((c) => c.automatable).length} automatable`} />
        <Stat label="Automated tests" value={validFiles.reduce((n, f) => n + f.tests.length, 0)} hint={`${validFiles.length} file(s)${files.length > validFiles.length ? `, ${files.length - validFiles.length} rejected` : ""}`} />
        <Stat
          label="Pass rate"
          value={s ? `${s.passRate}%` : "—"}
          tone={!s ? "text-slate-400" : s.passRate === 100 ? "text-emerald-600" : s.passRate >= 70 ? "text-amber-600" : "text-red-600"}
          hint={s ? `${s.passed} passed · ${s.failed + s.errors} failed` : "Not run yet"}
        />
        <Stat
          label="Requirements tested"
          value={cov ? `${cov.tested}/${cov.total}` : "—"}
          tone={cov ? "text-slate-900" : "text-slate-400"}
          hint={cov ? `${cov.failing} failing · ${cov.manual} manual · ${cov.untested} untested` : "Not run yet"}
        />
      </div>

      {ctx.set.results?.length ? (
        <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 lg:grid-cols-[170px_1fr]">
          <div className="flex flex-col items-center justify-center gap-1">
            <PassRing passed={s?.passed || 0} total={s?.executed || 0} />
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Every test, by requirement</h3>
            <p className="-mt-1 text-[11px] text-slate-500">One square per automated test. Click a square to see its result.</p>
            <TestGrid results={ctx.set.results} lookup={ctx.lookup} onSelect={() => ctx.setTab("results")} />
          </div>
        </section>
      ) : null}

      {s && (s.codeBugs || s.testBugs || s.environment) ? (
        <Card title="Why tests failed">
          <div className="flex flex-wrap gap-2">
            {[
              ["code-bug", s.codeBugs],
              ["test-bug", s.testBugs],
              ["environment", s.environment],
            ].map(([k, n]) => (
              <button key={k} type="button" onClick={() => ctx.setTab("results")} className={`rounded-md px-3 py-1.5 text-sm font-semibold ${VERDICT[k].style}`}>
                {n} {VERDICT[k].label.toLowerCase()}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500">Assessed by the AI from the failure message, the test code and the source under test.</p>
        </Card>
      ) : null}

      {ctx.set.run?.workflowUrl ? (
        <Card title="Latest GitHub Actions run">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <a href={ctx.set.run.workflowUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#185fa5] no-underline hover:underline">
              Open run on GitHub <ExternalLink size={12} />
            </a>
            {ctx.set.run.commitUrl ? (
              <a href={ctx.set.run.commitUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-[#185fa5] no-underline hover:underline">
                {ctx.set.run.branch} @ {ctx.set.run.commitSha.slice(0, 7)} <ExternalLink size={11} />
              </a>
            ) : null}
            <span className="text-xs text-slate-500">Run {ctx.set.run.runCount} · workflow {ctx.set.run.conclusion || ctx.set.run.status}</span>
          </div>
        </Card>
      ) : null}

      {ctx.set.warnings?.length ? (
        <Card title="Notes">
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

// ─── Acceptance cases ──────────────────────────────────────────────────
const CASE_EDGE = { high: "border-l-red-500", medium: "border-l-amber-400", low: "border-l-slate-400" };
const REQ_STATUS = {
  passing: { label: "Tests passing", style: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500" },
  failing: { label: "Tests failing", style: "bg-red-50 text-red-700 ring-red-200", dot: "bg-red-500" },
  untested: { label: "No automated test", style: "bg-slate-100 text-slate-600 ring-slate-200", dot: "bg-slate-400" },
  manual: { label: "Manual check", style: "bg-sky-50 text-sky-700 ring-sky-200", dot: "bg-sky-500" },
};

/** Worst test status across the requirements a case verifies (from the latest run). */
const caseStatus = (c, rows) => {
  const order = ["failing", "untested", "manual", "passing"];
  const found = (c.requirementIds || []).map((id) => rows.get(id)?.status).filter(Boolean);
  return order.find((st) => found.includes(st)) || null;
};

const Gwt = ({ label, text, clamp }) => (
  <p className={`text-xs leading-5 text-slate-600 ${clamp ? "line-clamp-2" : ""}`}>
    <span className="mr-1 font-semibold uppercase text-[10px] tracking-wide text-slate-400">{label}</span>
    {text}
  </p>
);

const CaseCard = ({ c, status, lookup, onOpen }) => {
  const st = REQ_STATUS[status];
  return (
    <button
      type="button"
      onClick={() => onOpen(c)}
      className={`flex h-full flex-col gap-2 rounded-xl border border-l-4 border-slate-200 bg-white p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#185fa5] ${
        CASE_EDGE[c.priority] || CASE_EDGE.low
      }`}
    >
      <span className="flex items-center gap-2">
        <span className="font-mono text-xs font-bold text-slate-500">{c.id}</span>
        <ReqChips ids={c.requirementIds} lookup={lookup} />
        <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-slate-500" title={c.automatable ? "Covered by generated code tests" : "Checked by hand"}>
          {c.automatable ? <Bot size={12} className="text-emerald-600" /> : <Hand size={12} className="text-sky-600" />}
          {c.automatable ? "Auto" : "Manual"}
        </span>
      </span>
      <span className="line-clamp-2 text-sm font-semibold leading-5 text-slate-900">{c.title}</span>
      <span className="flex flex-col gap-0.5">
        <Gwt label="Given" text={c.given} clamp />
        <Gwt label="When" text={c.when} clamp />
        <Gwt label="Then" text={c.then} clamp />
      </span>
      <span className="mt-auto flex items-center gap-2 pt-1">
        <span className="text-[11px] capitalize text-slate-400">{c.priority} priority</span>
        {st ? (
          <span className={`ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${st.style}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} /> {st.label}
          </span>
        ) : null}
      </span>
    </button>
  );
};

const CaseDetails = ({ c, status, rows, results, lookup, onClose, onEdit }) => {
  React.useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const byKey = new Map((results || []).map((r) => [`${r.file}::${r.fullName}`, r]));
  const tests = (c.requirementIds || []).flatMap((id) => (rows.get(id)?.tests || []).map((k) => byKey.get(k) || { fullName: k.split("::").pop(), status: "skipped" }));
  const st = REQ_STATUS[status];
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:p-10" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-label={`${c.id} details`} className={`w-full max-w-2xl rounded-xl border-l-4 bg-white shadow-2xl ${CASE_EDGE[c.priority] || CASE_EDGE.low}`}>
        <header className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-3">
          <span className="font-mono text-sm font-bold text-slate-600">{c.id}</span>
          <ReqChips ids={c.requirementIds} lookup={lookup} />
          <span className="text-[11px] capitalize text-slate-400">{c.priority} priority · {c.type}</span>
          {onEdit ? (
            <button type="button" onClick={onEdit} className="ml-auto inline-flex items-center gap-1 rounded-md border border-[#185fa5]/30 bg-[#185fa5]/5 px-2 py-1 text-xs font-semibold text-[#185fa5] hover:bg-[#185fa5]/10">
              <Pencil size={12} /> Edit
            </button>
          ) : null}
          <button type="button" onClick={onClose} className={`${onEdit ? "" : "ml-auto "}rounded p-1 text-slate-500 hover:bg-slate-100`} aria-label="Close">
            <X size={16} />
          </button>
        </header>
        <div className="flex flex-col gap-4 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">{c.title}</h2>
          <div className="flex flex-col gap-1.5 rounded-lg bg-slate-50 p-3">
            {c.preconditions ? <Gwt label="Pre" text={c.preconditions} /> : null}
            <Gwt label="Given" text={c.given} />
            <Gwt label="When" text={c.when} />
            <Gwt label="Then" text={c.then} />
          </div>
          <div className="flex flex-col gap-2">
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              {c.automatable ? "Automated tests for this requirement" : "How it is verified"}
              {st ? <span className={`rounded-full px-2 py-0.5 text-[10px] normal-case ring-1 ${st.style}`}>{st.label}</span> : null}
            </p>
            {!c.automatable ? (
              <p className="text-sm text-slate-600">Manual case: checked by a person, for example on the deployed system or its configuration.</p>
            ) : tests.length ? (
              <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
                {tests.map((t, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs">
                    <ResultBadge status={t.status} />
                    <span className="min-w-0">
                      <span className="text-slate-700">{t.title || t.fullName}</span>
                      {t.failureMessage ? <span className="block truncate font-mono text-[11px] text-red-600">{t.failureMessage.split("\n")[0]}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No automated test has run for this requirement yet.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

export const CasesTab = ({ ctx }) => {
  const cases = ctx.set.testCases || [];
  const rows = useMemo(() => new Map((ctx.set.coverage?.rows || []).map((r) => [r.id, r])), [ctx.set.coverage]);
  const [query, setQuery] = useState("");
  const [req, setReq] = useState("");
  const [kind, setKind] = useState(""); // "" | "auto" | "manual"
  const [statusFilter, setStatusFilter] = useState("");
  const [open, setOpen] = useState(null);
  const [editing, setEditing] = useState(null); // case being edited ({} fields) or null

  const allReqIds = useMemo(() => [...ctx.lookup.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [ctx.lookup]);
  const beginEdit = async (c) => {
    try {
      await ctx.startEditing();
      setOpen(null);
      setEditing(c);
    } catch {
      /* shown in the page banner */
    }
  };
  const saveCase = async (c) => {
    const exists = cases.some((x) => x.id === c.id);
    await ctx.onSaveCases(exists ? cases.map((x) => (x.id === c.id ? c : x)) : [...cases, c]);
  };

  const reqIds = useMemo(
    () => [...new Set(cases.flatMap((c) => c.requirementIds || []))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    [cases]
  );
  const withStatus = cases.map((c) => ({ c, status: caseStatus(c, rows) }));
  const q = query.trim().toLowerCase();
  const shown = withStatus.filter(
    ({ c, status }) =>
      (!q || `${c.id} ${c.title} ${c.given} ${c.when} ${c.then}`.toLowerCase().includes(q)) &&
      (!req || (c.requirementIds || []).includes(req)) &&
      (!kind || (kind === "auto" ? c.automatable : !c.automatable)) &&
      (!statusFilter || status === statusFilter)
  );
  const count = (fn) => withStatus.filter(fn).length;
  const chip = (active) =>
    `inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
      active ? "border-[#185fa5] bg-[#185fa5] text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
    }`;
  const active = q || req || kind || statusFilter;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[200px] flex-1">
            <span className="sr-only">Search test cases</span>
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search test cases…"
              className="w-full rounded-md border border-slate-300 py-1.5 pl-8 pr-2 text-sm focus:border-[#185fa5] focus:outline-none focus:ring-2 focus:ring-[#185fa5]/20"
            />
          </label>
          <select
            value={req}
            onChange={(e) => setReq(e.target.value)}
            aria-label="Filter by requirement"
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700 focus:border-[#185fa5] focus:outline-none"
          >
            <option value="">All requirements</option>
            {reqIds.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" aria-pressed={kind === "auto"} className={chip(kind === "auto")} onClick={() => setKind(kind === "auto" ? "" : "auto")}>
            <Bot size={11} /> Automatable ({count(({ c }) => c.automatable)})
          </button>
          <button type="button" aria-pressed={kind === "manual"} className={chip(kind === "manual")} onClick={() => setKind(kind === "manual" ? "" : "manual")}>
            <Hand size={11} /> Manual ({count(({ c }) => !c.automatable)})
          </button>
          {rows.size ? (
            <>
              <span className="mx-1 h-4 w-px bg-slate-200" aria-hidden="true" />
              {["failing", "passing", "untested"].map((k) => (
                <button key={k} type="button" aria-pressed={statusFilter === k} className={chip(statusFilter === k)} onClick={() => setStatusFilter(statusFilter === k ? "" : k)}>
                  <span className={`h-1.5 w-1.5 rounded-full ${REQ_STATUS[k].dot}`} /> {REQ_STATUS[k].label} ({count(({ status }) => status === k)})
                </button>
              ))}
            </>
          ) : null}
          <span className="ml-auto text-[11px] text-slate-500">{active ? `${shown.length} of ${cases.length} shown` : `${cases.length} test cases`}</span>
          {active ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setReq("");
                setKind("");
                setStatusFilter("");
              }}
              className="text-[11px] font-medium text-[#185fa5] hover:underline"
            >
              Clear
            </button>
          ) : null}
        </div>
      </div>
      <p className="text-xs text-slate-500">
        Plain-language acceptance scenarios for each approved requirement. Manual cases cover things code tests can't check, such as TLS or uptime.
        Click a card for the full scenario and the automated tests behind it.
      </p>
      {shown.length || ctx.canEdit ? (
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
          {shown.map(({ c, status }) => (
            <CaseCard key={c.id} c={c} status={status} lookup={ctx.lookup} onOpen={setOpen} />
          ))}
          {ctx.canEdit && !active ? (
            <button
              type="button"
              onClick={() =>
                beginEdit({ id: nextCaseId(cases), requirementIds: [], title: "", type: "functional", priority: "medium", preconditions: "", given: "", when: "", then: "", automatable: true })
              }
              className="flex min-h-[180px] flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 text-sm font-medium text-slate-500 transition hover:border-[#185fa5] hover:bg-[#185fa5]/5 hover:text-[#185fa5]"
            >
              <Plus size={20} /> Add test case
              <span className="font-mono text-xs text-slate-400">{nextCaseId(cases)}</span>
            </button>
          ) : null}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">No test cases match the current filters.</p>
      )}
      {open ? (
        <CaseDetails
          c={open}
          status={caseStatus(open, rows)}
          rows={rows}
          results={ctx.set.results}
          lookup={ctx.lookup}
          onClose={() => setOpen(null)}
          onEdit={ctx.canEdit ? () => beginEdit(open) : null}
        />
      ) : null}
      {editing && ctx.editable ? (
        <CaseEditor
          initial={editing}
          reqIds={allReqIds}
          onSave={saveCase}
          onDelete={cases.some((x) => x.id === editing.id) ? () => ctx.onSaveCases(cases.filter((x) => x.id !== editing.id)) : null}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
};

// ─── Test code ─────────────────────────────────────────────────────────
const CodeFile = ({ file, ctx, defaultOpen, editableFile = true }) => {
  const [open, setOpen] = useState(defaultOpen);
  const [mode, setMode] = useState(null); // null | "edit" | "ai"
  const [busy, setBusy] = useState(false);
  const pending = ctx.pendingFix?.path === file.path ? ctx.pendingFix : null;
  React.useEffect(() => {
    if (pending) {
      setOpen(true);
      setMode("ai");
    }
  }, [pending]);
  const failures = (ctx.set.results || []).filter((r) => r.file === file.path && (r.status === "failed" || r.status === "error")).length;
  const edit = ctx.set.edits?.[`file:${file.path}`];
  const changedSinceRun = (ctx.set.editedSinceRun || []).includes(file.path);
  const canEdit = editableFile && ctx.canEdit;
  const begin = async (next) => {
    try {
      setBusy(true);
      await ctx.startEditing();
      setOpen(true);
      setMode(next);
    } catch {
      /* shown in the page banner */
    } finally {
      setBusy(false);
    }
  };
  return (
    <article className="rounded-lg border border-slate-200 bg-white">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full flex-wrap items-center gap-2 px-4 py-3 text-left" aria-expanded={open}>
        {open ? <ChevronDown size={15} className="text-slate-400" /> : <ChevronRight size={15} className="text-slate-400" />}
        <FileCode2 size={15} className="text-[#185fa5]" />
        <span className="font-mono text-sm text-slate-900">{file.path}</span>
        {file.valid === false ? (
          <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">Rejected: not run</span>
        ) : file.valid ? (
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">Checks passed</span>
        ) : null}
        <span className="text-xs text-slate-500">{file.tests?.length ?? 0} tests</span>
        {failures && !changedSinceRun ? <span className="text-xs font-medium text-red-600">{failures} failing</span> : null}
        {edit ? (
          <span
            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${edit.by === "ai" ? "border-violet-200 bg-violet-50 text-violet-700" : "border-sky-200 bg-sky-50 text-sky-700"}`}
            title={edit.instruction || undefined}
          >
            {edit.by === "ai" ? "Fixed with AI" : "Edited"}
          </span>
        ) : null}
        {changedSinceRun ? <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">Not run since edit</span> : null}
        <span className="ml-auto">
          <ReqChips ids={file.covers || []} lookup={ctx.lookup} />
        </span>
      </button>
      {canEdit ? (
        <div className="flex flex-wrap gap-1.5 border-t border-slate-100 px-4 py-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => (mode === "ai" ? setMode(null) : begin("ai"))}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${mode === "ai" ? "bg-violet-600 text-white" : "border border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100"}`}
          >
            <Sparkles size={12} /> Fix with AI
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => (mode === "edit" ? setMode(null) : begin("edit"))}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${mode === "edit" ? "bg-[#185fa5] text-white" : "border border-[#185fa5]/30 bg-[#185fa5]/5 text-[#185fa5] hover:bg-[#185fa5]/10"}`}
          >
            <Pencil size={12} /> Edit code
          </button>
          {!ctx.editable ? <span className="self-center text-[11px] text-slate-500">Opens a revision draft of the approved run.</span> : null}
        </div>
      ) : null}
      {open ? (
        <div className="flex flex-col gap-2 border-t border-slate-100 px-4 py-3">
          {file.targets?.length ? (
            <p className="text-xs text-slate-500">
              Tests: <span className="font-mono">{file.targets.join(", ")}</span>
            </p>
          ) : null}
          {file.problems?.length ? (
            <ul className="flex flex-col gap-1 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
              {file.problems.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          ) : null}
          {mode === "ai" && ctx.editable ? (
            <AiFixPanel
              file={file}
              failures={failures}
              initialInstruction={pending?.instruction || ""}
              onPropose={(instruction) => ctx.onAiFix(file.path, instruction)}
              onAccept={(content, instruction) => ctx.onSaveFile(file.path, content, "ai", instruction)}
              onClose={() => {
                setMode(null);
                ctx.clearFix?.();
              }}
            />
          ) : null}
          {mode === "edit" && ctx.editable ? (
            <CodeEditor file={file} onSave={(content) => ctx.onSaveFile(file.path, content, "manual")} onClose={() => setMode(null)} />
          ) : (
            <pre className="max-h-[520px] overflow-auto rounded-md bg-slate-900 p-3 font-mono text-xs leading-5 text-slate-100">{file.content}</pre>
          )}
        </div>
      ) : null}
    </article>
  );
};

export const CodeTab = ({ ctx }) => {
  const files = ctx.set.testFiles || [];
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-slate-500">
        Generated test files. Before anything is pushed, each file is parsed (never executed here) and checked: imports must exist, the code
        under test must not be mocked, and every API call must hit a real route.
      </p>
      {files.map((f, i) => (
        <CodeFile key={f.path} file={f} ctx={ctx} defaultOpen={i === 0 && !ctx.pendingFix} />
      ))}
      {ctx.set.workflowFile ? (
        <CodeFile
          file={{ path: ctx.set.workflowFile.path, content: ctx.set.workflowFile.content, tests: [], covers: [], valid: undefined }}
          ctx={ctx}
          defaultOpen={false}
          editableFile={false}
        />
      ) : null}
    </div>
  );
};

// ─── Results ───────────────────────────────────────────────────────────
export const ResultsTab = ({ ctx }) => {
  const results = ctx.set.results || [];
  const analyses = useMemo(() => new Map((ctx.set.analyses || []).map((a) => [a.testId, a])), [ctx.set.analyses]);
  const [filter, setFilter] = useState("failed");
  const shown = results.filter((t) => filter === "all" || (filter === "failed" ? t.status === "failed" || t.status === "error" : t.status === filter));
  if (!results.length) return <Card><p className="text-sm text-slate-500">The tests have not been run on GitHub yet.</p></Card>;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
        {[
          ["failed", `Failed (${results.filter((t) => t.status === "failed" || t.status === "error").length})`],
          ["passed", `Passed (${results.filter((t) => t.status === "passed").length})`],
          ["all", `All (${results.length})`],
        ].map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={`rounded-md px-3 py-1.5 font-medium ${filter === k ? "bg-[#185fa5] text-white" : "text-slate-600 hover:bg-slate-100"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {shown.map((t) => {
        const a = analyses.get(t.id);
        return (
          <article key={t.id} className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <ResultBadge status={t.status} />
              <span className="min-w-0 flex-1 text-sm font-medium text-slate-900">{t.fullName}</span>
              <ReqChips ids={t.requirementIds} lookup={ctx.lookup} />
            </div>
            <span className="font-mono text-xs text-slate-500">
              {t.file}
              {t.line ? `:${t.line}` : ""} · {t.durationMs} ms
            </span>
            {t.failureMessage ? (
              <pre className="max-h-48 overflow-auto rounded-md bg-red-50 p-3 font-mono text-xs leading-5 text-red-900">{t.failureMessage}</pre>
            ) : null}
            {a ? (
              <div className="flex flex-col gap-1.5 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ${VERDICT[a.verdict]?.style}`}>{VERDICT[a.verdict]?.label}</span>
                  <span className="inline-flex items-center gap-1 text-xs text-violet-700">
                    <Bot size={12} /> AI analysis
                  </span>
                  {a.relatedFindingId ? (
                    <span className="text-xs text-slate-500">
                      Confirms code review finding <span className="font-mono">{a.relatedFindingId}</span>
                    </span>
                  ) : null}
                </div>
                <p className="text-slate-700">{a.explanation}</p>
                {a.fix ? (
                  <p className="text-slate-700">
                    <span className="font-semibold">Fix: </span>
                    {a.fix}
                  </p>
                ) : null}
                {a.verdict === "test-bug" && ctx.canEdit && !(ctx.set.editedSinceRun || []).includes(t.file) ? (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await ctx.startEditing();
                        ctx.openFix(t.file, `Fix the failing test "${t.title}". ${a.fix || a.explanation}`.slice(0, 990));
                      } catch {
                        /* shown in the page banner */
                      }
                    }}
                    className="inline-flex items-center gap-1 self-start rounded-md border border-violet-200 bg-white px-2.5 py-1 text-xs font-semibold text-violet-700 hover:bg-violet-50"
                  >
                    <Sparkles size={12} /> Fix this test with AI
                  </button>
                ) : null}
              </div>
            ) : null}
          </article>
        );
      })}
      {!shown.length ? <Card><p className="text-sm text-slate-500">No tests in this view.</p></Card> : null}
    </div>
  );
};

// ─── Coverage ──────────────────────────────────────────────────────────
const COVERAGE = {
  passing: { label: "Passing", style: "bg-emerald-50 text-emerald-700 border-emerald-200", Icon: CheckCircle2 },
  failing: { label: "Failing", style: "bg-red-50 text-red-700 border-red-200", Icon: XCircle },
  manual: { label: "Manual check", style: "bg-sky-50 text-sky-700 border-sky-200", Icon: Hand },
  untested: { label: "No automated test", style: "bg-slate-50 text-slate-600 border-slate-200", Icon: CircleDashed },
};

export const CoverageTab = ({ ctx }) => {
  const cov = ctx.set.coverage;
  if (!cov) return <Card><p className="text-sm text-slate-500">Coverage is calculated after the tests run on GitHub.</p></Card>;
  return (
    <Card title="Requirement → test traceability">
      <p className="-mt-1 text-xs text-slate-500">
        Each approved requirement with its acceptance cases and automated test results. A requirement is "failing" if any of its tests failed.
      </p>
      <Table head={["Requirement", "Description", "Status", "Cases", "Tests"]}>
        {cov.rows.map((r) => {
          const st = COVERAGE[r.status] || COVERAGE.untested;
          return (
            <tr key={r.id}>
              <td className="whitespace-nowrap px-3 py-2">
                <ReqChips ids={[r.id]} lookup={ctx.lookup} />
                <span className="mt-1 block text-[11px] text-slate-400">{r.priority}</span>
              </td>
              <td className="px-3 py-2 text-slate-700">{r.description}</td>
              <td className="px-3 py-2">
                <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${st.style}`}>
                  <st.Icon size={12} /> {st.label}
                </span>
              </td>
              <td className="px-3 py-2 font-mono text-xs text-slate-500">{r.cases.join(", ") || "—"}</td>
              <td className="px-3 py-2 text-xs">
                {r.tests.length ? (
                  <span>
                    <span className="font-semibold text-emerald-700">{r.passed} passed</span>
                    {r.failed ? <span className="font-semibold text-red-600"> · {r.failed} failed</span> : null}
                  </span>
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </td>
            </tr>
          );
        })}
      </Table>
    </Card>
  );
};
