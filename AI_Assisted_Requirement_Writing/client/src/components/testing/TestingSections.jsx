import React, { useMemo, useState } from "react";
import { AlertTriangle, Bot, CheckCircle2, ChevronDown, ChevronRight, CircleDashed, ExternalLink, FileCode2, Hand, MinusCircle, XCircle } from "lucide-react";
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
export const CasesTab = ({ ctx }) => {
  const cases = ctx.set.testCases || [];
  return (
    <Card title={`Acceptance test cases (${cases.length})`}>
      <p className="-mt-1 text-xs text-slate-500">Plain-language scenarios for each approved requirement. Manual cases cover things code tests can't check, such as TLS or uptime.</p>
      <Table head={["ID", "Requirement", "Scenario", "Type", "Automated?"]}>
        {cases.map((c) => (
          <tr key={c.id}>
            <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-slate-500">{c.id}</td>
            <td className="px-3 py-2">
              <ReqChips ids={c.requirementIds} lookup={ctx.lookup} />
            </td>
            <td className="px-3 py-2">
              <p className="font-medium text-slate-900">{c.title}</p>
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-xs text-slate-600">
                {c.preconditions ? (
                  <>
                    <dt className="font-semibold text-slate-400">Pre</dt>
                    <dd>{c.preconditions}</dd>
                  </>
                ) : null}
                <dt className="font-semibold text-slate-400">Given</dt>
                <dd>{c.given}</dd>
                <dt className="font-semibold text-slate-400">When</dt>
                <dd>{c.when}</dd>
                <dt className="font-semibold text-slate-400">Then</dt>
                <dd>{c.then}</dd>
              </dl>
            </td>
            <td className="px-3 py-2 text-xs capitalize text-slate-600">
              {c.type}
              <span className="block text-slate-400">{c.priority}</span>
            </td>
            <td className="px-3 py-2">
              {c.automatable ? (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
                  <Bot size={12} /> Automatable
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                  <Hand size={12} /> Manual
                </span>
              )}
            </td>
          </tr>
        ))}
      </Table>
    </Card>
  );
};

// ─── Test code ─────────────────────────────────────────────────────────
const CodeFile = ({ file, ctx, defaultOpen }) => {
  const [open, setOpen] = useState(defaultOpen);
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
        <span className="ml-auto">
          <ReqChips ids={file.covers || []} lookup={ctx.lookup} />
        </span>
      </button>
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
          <pre className="max-h-[520px] overflow-auto rounded-md bg-slate-900 p-3 font-mono text-xs leading-5 text-slate-100">{file.content}</pre>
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
        <CodeFile key={f.path} file={f} ctx={ctx} defaultOpen={i === 0} />
      ))}
      {ctx.set.workflowFile ? (
        <CodeFile
          file={{ path: ctx.set.workflowFile.path, content: ctx.set.workflowFile.content, tests: [], covers: [], valid: undefined }}
          ctx={ctx}
          defaultOpen={false}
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
