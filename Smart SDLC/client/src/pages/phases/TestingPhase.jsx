import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorBanner, FailedSteps } from "../../components/ErrorNotice";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckSquare, FlaskConical, GitBranch, History, Loader2, Lock, Play, RefreshCw, Sparkles, X, XCircle } from "lucide-react";
import GenerationProgress from "../../components/GenerationProgress";
import { CasesTab, CodeTab, CoverageTab, OverviewTab, ResultsTab } from "../../components/testing/TestingSections";
import {
  apiErrorMessage,
  approveTesting,
  discardTestingDraft,
  generateTests,
  getRequirements,
  getTesting,
  getTestingSet,
  runTestsOnGithub,
  reviseTesting,
  saveTestFile,
  aiFixTestFile,
  saveTestCases,
} from "../../services/projectsApi";

const POLL_MS = 3000;
const TEST_BRANCH = "smart-sdlc/tests";

const TABS = [
  { key: "overview", label: "Overview", Component: OverviewTab },
  { key: "cases", label: "Test cases", Component: CasesTab },
  { key: "code", label: "Test code", Component: CodeTab },
  { key: "results", label: "Results", Component: ResultsTab },
  { key: "coverage", label: "Coverage", Component: CoverageTab },
];

const formatTime = (iso) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

const TestingPhase = ({ project, onProjectChange }) => {
  const projectId = project.id;
  const [data, setData] = useState(null);
  const [reqLookup, setReqLookup] = useState(new Map());
  const [loadError, setLoadError] = useState("");
  const [historic, setHistoric] = useState(null);
  const [tab, setTab] = useState("overview");
  const [confirmRun, setConfirmRun] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [pendingFix, setPendingFix] = useState(null); // { path, instruction } from the Results tab
  const wasRunning = useRef(false);

  const load = useCallback(async () => {
    try {
      const next = await getTesting(projectId);
      setData(next);
      setLoadError("");
      return next;
    } catch (err) {
      setLoadError(apiErrorMessage(err, "Could not load the testing phase."));
      return null;
    }
  }, [projectId]);

  useEffect(() => {
    load();
    getRequirements(projectId)
      .then((r) => {
        const set = r.approved?.requirements || {};
        setReqLookup(
          new Map(
            [...(set.functional_requirements || []), ...(set.non_functional_requirements || [])].map((x) => [x.id, { description: x.description }])
          )
        );
      })
      .catch(() => {});
  }, [load, projectId]);

  const current = historic || data?.draft || data?.approved || null;
  const generating = !historic && current?.generation?.status === "running";
  const runningCi = !historic && current?.run?.status === "running";
  const busyJob = generating || runningCi;
  const isDraft = !historic && current?.status === "draft";
  const canRun = isDraft && !busyJob && (current?.testFiles || []).some((f) => f.valid);

  useEffect(() => {
    if (!busyJob) {
      if (wasRunning.current) {
        wasRunning.current = false;
        onProjectChange?.();
      }
      return undefined;
    }
    wasRunning.current = true;
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [busyJob, load, onProjectChange]);

  const act = async (name, fn) => {
    setBusy(name);
    setError("");
    try {
      await fn();
      await load();
      onProjectChange?.();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy("");
    }
  };

  const editable = isDraft && !busyJob;
  const canRevise = !historic && !busyJob && current?.status === "approved" && !data?.draft;
  const replaceDraft = (set) => setData((prev) => (prev ? { ...prev, draft: set } : prev));
  const startEditing = async () => {
    if (editable) return;
    setBusy("revise");
    setError("");
    try {
      await reviseTesting(projectId);
      await load();
      onProjectChange?.();
    } catch (err) {
      setError(apiErrorMessage(err));
      throw err;
    } finally {
      setBusy("");
    }
  };

  const ctx = {
    set: current || {},
    lookup: reqLookup,
    setTab,
    editable,
    canEdit: editable || canRevise,
    startEditing,
    onSaveFile: async (path, content, source, instruction) => replaceDraft(await saveTestFile(projectId, { path, content, source, instruction })),
    onAiFix: (path, instruction) => aiFixTestFile(projectId, { path, instruction }),
    onSaveCases: async (cases) => replaceDraft(await saveTestCases(projectId, cases)),
    pendingFix,
    openFix: (path, instruction) => {
      setPendingFix({ path, instruction, at: Date.now() });
      setTab("code");
    },
    clearFix: () => setPendingFix(null),
  };

  if (!data && !loadError) {
    return (
      <div className="flex items-center gap-2 p-10 text-sm text-dim">
        <Loader2 size={16} className="animate-spin" /> Loading testing…
      </div>
    );
  }

  const inputs = data?.inputs || {};
  const repo = inputs.development?.repository;
  const ActiveTab = TABS.find((t) => t.key === tab)?.Component || OverviewTab;
  const failedGen = (current?.generation?.steps || []).filter((s) => s.status === "failed");
  const failedRun = (current?.run?.steps || []).filter((s) => s.status === "failed");
  const latestApprovedVersion = data?.approved?.version || 0;

  const badge = historic
    ? { text: historic.status === "approved" ? `v${historic.version} (read-only)` : "Old run (read-only)", tone: "border-line bg-subtle text-fg-3" }
    : generating
      ? { text: "Writing tests…", tone: "border-sky-200 bg-sky-50 text-sky-700" }
      : runningCi
        ? { text: "Running on GitHub…", tone: "border-sky-200 bg-sky-50 text-sky-700" }
        : isDraft
          ? { text: current.results?.length ? "Draft · tested" : "Draft · not run yet", tone: "border-amber-200 bg-amber-50 text-amber-700" }
          : current
            ? { text: `v${current.version} approved`, tone: "border-emerald-200 bg-emerald-50 text-emerald-700" }
            : null;

  return (
    <div className="flex flex-col">
      <div className="ph-bar grid grid-cols-1 items-center gap-2 px-4 py-3 md:grid-cols-[1fr_auto_1fr] md:gap-3 sm:px-8">
        <div className="flex items-center gap-2">
          {badge ? <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.tone}`}>{badge.text}</span> : null}
        </div>
        {current && !generating ? (
          <div className="flex flex-wrap justify-center gap-1 md:justify-self-center" role="tablist" aria-label="Testing sections">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className="ph-tab"
              >
                {t.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {(error || loadError) && <ErrorBanner message={error || loadError} onDismiss={() => setError("")} />}

      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-6 sm:px-8">
        {!current ? (
          <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-6 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-on-accent">
                <Sparkles size={20} />
              </span>
              <div>
                <h2 className="text-base font-semibold text-fg">Generate tests</h2>
                <p className="text-sm text-dim">
                  From requirements v{inputs.requirements?.version}, design v{inputs.design?.version} and code review v{inputs.development?.version} (commit{" "}
                  <span className="font-mono">{inputs.development?.commit?.sha?.slice(0, 7)}</span>).
                </p>
              </div>
            </div>
            <ol className="grid gap-1.5 text-sm text-fg-2 md:grid-cols-2">
              <li>1. Acceptance test cases (Given / When / Then) for every requirement</li>
              <li>2. Executable tests targeting the code linked to requirements and review findings</li>
              <li>3. Local checks: syntax, imports, no mocking of the code under test, real routes only</li>
              <li>4. Then you choose when to run them on GitHub Actions</li>
            </ol>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => act("generate", () => generateTests(projectId))}
                disabled={!!busy}
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60"
              >
                {busy === "generate" ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                Generate tests
              </button>
              <span className="text-xs text-dim">Nothing is pushed to GitHub at this step.</span>
            </div>
          </section>
        ) : generating ? (
          <GenerationProgress title="Writing tests" generation={current.generation} estimate="1–3 minutes" />
        ) : (
          <>
            {runningCi ? <GenerationProgress title={`Running tests on GitHub (${TEST_BRANCH})`} generation={current.run} estimate="1–3 minutes" /> : null}

            <section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-line bg-surface px-5 py-4 shadow-sm">
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-faint">Tests the commit</span>
                <span className="text-sm">
                  <span className="font-mono">{current.commit?.sha?.slice(0, 7)}</span>{" "}
                  <span className="text-dim">
                    {current.repository?.owner}/{current.repository?.name}
                  </span>
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-faint">Built from</span>
                <span className="text-sm">
                  <Link to={`/projects/${projectId}/requirements`} className="text-accent no-underline hover:underline">
                    Req v{current.requirementsVersion}
                  </Link>
                  {" · "}
                  <Link to={`/projects/${projectId}/design`} className="text-accent no-underline hover:underline">
                    Design v{current.designVersion}
                  </Link>
                  {" · "}
                  <Link to={`/projects/${projectId}/development`} className="text-accent no-underline hover:underline">
                    Review v{current.developmentVersion}
                  </Link>
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-faint">Last run</span>
                <span className="text-sm text-fg-2">{current.run?.finishedAt ? formatTime(current.run.finishedAt) : "Not run yet"}</span>
              </div>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                {historic ? (
                  <button type="button" onClick={() => setHistoric(null)} className="rounded-lg border border-line px-3 py-2 text-sm font-semibold text-fg-2 hover:bg-subtle">
                    Back to current
                  </button>
                ) : (
                  <>
                    {isDraft && data?.approved ? (
                      <button
                        type="button"
                        onClick={() => act("discard", () => discardTestingDraft(projectId))}
                        disabled={!!busy || busyJob}
                        className="rounded-lg px-3 py-2 text-xs font-medium text-dim hover:bg-muted disabled:opacity-60"
                      >
                        Discard draft
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => act("generate", () => generateTests(projectId))}
                      disabled={!!busy || busyJob}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-medium text-fg-2 hover:bg-subtle disabled:opacity-60"
                    >
                      <RefreshCw size={14} /> Regenerate tests
                    </button>
                    {isDraft ? (
                      <button
                        type="button"
                        onClick={() => setConfirmRun(true)}
                        disabled={!canRun || !!busy}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
                      >
                        {runningCi ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                        {current.results?.length ? "Run again on GitHub" : "Run on GitHub"}
                      </button>
                    ) : null}
                    {isDraft ? (
                      <button
                        type="button"
                        onClick={() => act("approve", () => approveTesting(projectId))}
                        disabled={!!busy || busyJob || !current.results?.length || current.stale || current.unchanged}
                        title={
                          !current.results?.length
                            ? "Run the tests on GitHub first"
                            : current.stale
                              ? "Requirements, design or review changed since these tests were generated"
                              : current.unchanged
                                ? "Same tests and results as the approved version"
                                : "Freeze this test run. Deployment then uses it as input."
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-on-accent hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-line-strong disabled:text-fg-3"
                      >
                        {busy === "approve" ? <Loader2 size={14} className="animate-spin" /> : <CheckSquare size={14} />}
                        Approve tests v{latestApprovedVersion + 1}
                      </button>
                    ) : null}
                  </>
                )}
                {data?.history?.length > 1 ? (
                  <label className="flex items-center gap-1.5 text-xs text-dim">
                    <History size={13} />
                    <select
                      aria-label="Open a test version"
                      value={historic?.id || ""}
                      onChange={async (e) => {
                        const id = e.target.value;
                        if (!id || id === data?.draft?.id || id === data?.approved?.id) return setHistoric(null);
                        try {
                          setHistoric(await getTestingSet(projectId, id));
                        } catch (err) {
                          setError(apiErrorMessage(err, "Could not open that version."));
                        }
                      }}
                      className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-fg-2"
                    >
                      <option value="">Current</option>
                      {data.history.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.status === "approved" ? `v${h.version}` : h.status === "draft" ? "Draft" : "Discarded"}
                          {h.passRate != null ? ` · ${h.passRate}% pass` : ""} · {formatTime(h.approvedAt || h.createdAt)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
            </section>

            {confirmRun ? (
              <section className="flex flex-col gap-3 rounded-xl border border-sky-300 bg-sky-50 px-5 py-4 text-sm text-fg" role="alertdialog" aria-label="Confirm run on GitHub">
                <p className="flex items-start gap-2">
                  <GitBranch size={16} className="mt-0.5 shrink-0 text-sky-700" />
                  <span>
                    This commits {(current.testFiles || []).filter((f) => f.valid).length} test file(s) and the workflow file to branch{" "}
                    <span className="font-mono font-semibold">{TEST_BRANCH}</span> of{" "}
                    <strong>
                      {repo?.owner}/{repo?.name}
                    </strong>{" "}
                    (on top of commit <span className="font-mono">{current.commit?.sha?.slice(0, 7)}</span>) and starts a GitHub Actions run.
                    Other branches, including <span className="font-mono">{repo?.branch || "main"}</span>, are not changed. A run usually takes 1–2
                    Actions minutes.
                  </span>
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmRun(false);
                      act("run", () => runTestsOnGithub(projectId));
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover"
                  >
                    <Play size={14} /> Push and run
                  </button>
                  <button type="button" onClick={() => setConfirmRun(false)} className="rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-fg-2 hover:bg-subtle">
                    Cancel
                  </button>
                </div>
              </section>
            ) : null}

            {current.stale && !historic ? (
              <p className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
                <AlertTriangle size={15} className="shrink-0" /> Requirements, design or the code review were approved again after these tests were
                generated. Regenerate the tests.
              </p>
            ) : null}
            {[...failedGen, ...failedRun].length && !historic ? (
              <FailedSteps steps={[...failedGen, ...failedRun]} />
            ) : null}
            {!isDraft ? (
              <p className="flex items-center gap-1.5 text-xs text-dim">
                <Lock size={12} />{" "}
                {historic
                  ? "Viewing an older version."
                  : "Approved test runs are locked. Fix with AI, Edit code or editing a test case opens a revision draft for you."}
              </p>
            ) : null}
            {isDraft && (current?.editedSinceRun || []).length ? (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
                <AlertTriangle size={15} className="shrink-0" />
                <span className="min-w-0 flex-1">
                  {current.editedSinceRun.length} test file(s) changed since the last run, so their results are out of date. Run the tests on GitHub
                  again before approving.
                </span>
                {canRun ? (
                  <button
                    type="button"
                    onClick={() => setConfirmRun(true)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-amber-700"
                  >
                    <Play size={12} /> Run on GitHub
                  </button>
                ) : null}
              </div>
            ) : null}

            <ActiveTab ctx={ctx} />
          </>
        )}
      </div>
    </div>
  );
};

export default TestingPhase;
