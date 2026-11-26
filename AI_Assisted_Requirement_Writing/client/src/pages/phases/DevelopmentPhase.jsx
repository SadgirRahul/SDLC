import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckSquare, Code2, ExternalLink, GitCommit, FolderGit2, History, Loader2, Lock, Play, RefreshCw, X, XCircle } from "lucide-react";
import GenerationProgress from "../../components/GenerationProgress";
import RepoConnect from "../../components/development/RepoConnect";
import {
  DesignCheckTab,
  FindingsTab,
  RequirementsTab,
  RoutesTab,
  SummaryTab,
  ToolsTab,
} from "../../components/development/DevelopmentSections";
import {
  analyzeRepository,
  apiErrorMessage,
  approveDevelopment,
  discardDevelopmentDraft,
  getDevelopment,
  getDevelopmentSet,
  getIntegrationStatus,
  updateFinding,
} from "../../services/projectsApi";

const POLL_MS = 3000;

const TABS = [
  { key: "summary", label: "Summary", Component: SummaryTab },
  { key: "findings", label: "Findings", Component: FindingsTab },
  { key: "requirements", label: "Requirements", Component: RequirementsTab },
  { key: "design", label: "Design check", Component: DesignCheckTab },
  { key: "routes", label: "API routes", Component: RoutesTab },
  { key: "tools", label: "Tools & files", Component: ToolsTab },
];

const formatTime = (iso) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

const DevelopmentPhase = ({ project, onProjectChange }) => {
  const projectId = project.id;
  const [data, setData] = useState(null);
  const [integration, setIntegration] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [historic, setHistoric] = useState(null);
  const [changingRepo, setChangingRepo] = useState(false);
  const [tab, setTab] = useState("summary");
  const [findingFilter, setFindingFilter] = useState({ state: "open" });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const wasRunning = useRef(false);

  const load = useCallback(async () => {
    try {
      const next = await getDevelopment(projectId);
      setData(next);
      setLoadError("");
      return next;
    } catch (err) {
      setLoadError(apiErrorMessage(err, "Could not load the code review."));
      return null;
    }
  }, [projectId]);

  useEffect(() => {
    load();
    getIntegrationStatus()
      .then(setIntegration)
      .catch(() => setIntegration({ github: { connected: false, reason: "Status check failed" }, analysisService: { running: false } }));
  }, [load]);

  const current = historic || data?.draft || data?.approved || null;
  const running = !historic && current?.generation?.status === "running";
  const isDraft = !historic && current?.status === "draft";
  const editable = isDraft && !running;

  useEffect(() => {
    if (!running) {
      if (wasRunning.current) {
        wasRunning.current = false;
        onProjectChange?.();
      }
      return undefined;
    }
    wasRunning.current = true;
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [running, load, onProjectChange]);

  const lookup = useMemo(
    () => new Map((current?.requirementMap || []).map((r) => [r.id, { description: r.description }])),
    [current?.requirementMap]
  );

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

  const handleAnalyze = () =>
    act("analyze", async () => {
      setHistoric(null);
      await analyzeRepository(projectId);
      setTab("summary");
      setFindingFilter({ state: "open" });
    });

  const githubUrl = current?.commit?.sha
    ? (file, line) =>
        `https://github.com/${current.repository.owner}/${current.repository.name}/blob/${current.commit.sha}/${file}${line ? `#L${line}` : ""}`
    : null;

  const ctx = {
    set: current || {},
    lookup,
    editable,
    githubUrl,
    findingFilter,
    setFindingFilter,
    openFindings: (filter) => {
      setFindingFilter({ state: "open", ...filter });
      setTab("findings");
    },
    onUpdateFinding: async (findingId, body) => {
      const updated = await updateFinding(projectId, findingId, body);
      setData((prev) => (prev ? { ...prev, draft: updated } : prev));
    },
  };

  if (!data && !loadError) {
    return (
      <div className="flex items-center gap-2 p-10 text-sm text-slate-500">
        <Loader2 size={16} className="animate-spin" /> Loading code review…
      </div>
    );
  }

  const repo = data?.repository;
  const failedSteps = (current?.generation?.steps || []).filter((s) => s.status === "failed" || s.status === "skipped");
  const openCritical = (current?.findings || []).filter((f) => f.state === "open" && (f.severity === "critical" || f.severity === "high")).length;
  const latestApprovedVersion = data?.approved?.version || 0;
  const ActiveTab = TABS.find((t) => t.key === tab)?.Component || SummaryTab;

  const badge = historic
    ? { text: historic.status === "approved" ? `v${historic.version} (read-only)` : "Old review (read-only)", tone: "border-slate-200 bg-slate-50 text-slate-600" }
    : running
      ? { text: "Analysing…", tone: "border-sky-200 bg-sky-50 text-sky-700" }
      : isDraft
        ? { text: "Draft review", tone: "border-amber-200 bg-amber-50 text-amber-700" }
        : current
          ? { text: `v${current.version} approved`, tone: "border-emerald-200 bg-emerald-50 text-emerald-700" }
          : null;

  return (
    <div className="flex flex-col">
      <div className="sticky top-[115px] z-20 flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur sm:px-8">
        <h1 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <Code2 size={17} className="text-[#185fa5]" /> Development
        </h1>
        {badge ? <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.tone}`}>{badge.text}</span> : null}
        {current && !running ? (
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Code review sections">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${tab === t.key ? "bg-[#185fa5] text-white" : "text-slate-600 hover:bg-slate-100"}`}
              >
                {t.label}
                {t.key === "findings" && current.summary ? (
                  <span className={`ml-1.5 rounded-full px-1.5 text-[11px] ${tab === t.key ? "bg-white/20" : "bg-slate-100"}`}>{current.summary.openFindings}</span>
                ) : null}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {(error || loadError) && (
        <div className="flex items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 sm:px-8" role="alert">
          <span className="inline-flex items-center gap-2">
            <AlertTriangle size={16} className="shrink-0" /> {error || loadError}
          </span>
          <button type="button" onClick={() => setError("")} aria-label="Dismiss error">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-6 sm:px-8">
        {!repo || changingRepo ? (
          <RepoConnect
            projectId={projectId}
            current={repo}
            integration={integration}
            onCancel={repo ? () => setChangingRepo(false) : null}
            onConnected={async () => {
              setChangingRepo(false);
              await load();
              onProjectChange?.();
            }}
          />
        ) : !current ? (
          <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0f2040] text-white">
                <FolderGit2 size={20} />
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900">
                  <a href={repo.url} target="_blank" rel="noreferrer" className="text-slate-900 no-underline hover:underline">
                    {repo.owner}/{repo.name}
                  </a>{" "}
                  <span className="text-sm font-normal text-slate-500">· branch {repo.branch}</span>
                </h2>
                <p className="text-sm text-slate-500">
                  Will be checked against requirements v{data.inputs.requirements?.version} and design v{data.inputs.design?.version}.
                </p>
              </div>
              <button type="button" onClick={() => setChangingRepo(true)} className="ml-auto text-xs font-medium text-[#185fa5] hover:underline">
                Change repository
              </button>
            </div>
            <ol className="grid gap-1.5 text-sm text-slate-700 md:grid-cols-2">
              <li>1. Download the latest commit (read-only, deleted afterwards)</li>
              <li>2. Static analysis: Semgrep, ESLint, Pylint, Bandit, Radon</li>
              <li>3. Map every requirement and design element to the code</li>
              <li>4. AI review of each file for issues the tools miss</li>
            </ol>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={!!busy}
                className="inline-flex items-center gap-2 rounded-lg bg-[#185fa5] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0f4d89] disabled:opacity-60"
              >
                {busy === "analyze" ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}
                Analyse repository
              </button>
              <span className="text-xs text-slate-500">Takes about 1–3 minutes.</span>
            </div>
          </section>
        ) : running ? (
          <GenerationProgress title={`Analysing ${current.repository.owner}/${current.repository.name}`} generation={current.generation} estimate="1–3 minutes" />
        ) : (
          <>
            <section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
              <div className="flex min-w-0 flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Commit</span>
                <a
                  href={`https://github.com/${current.repository.owner}/${current.repository.name}/commit/${current.commit.sha}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm text-[#185fa5] no-underline hover:underline"
                  title={current.commit.message}
                >
                  <GitCommit size={14} />
                  <span className="font-mono">{current.commit.sha.slice(0, 7)}</span>
                  <span className="max-w-[220px] truncate text-slate-600">{current.commit.message}</span>
                </a>
                <span className="text-xs text-slate-500">
                  {current.repository.owner}/{current.repository.name} · {current.repository.branch}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Checked against</span>
                <span className="text-sm">
                  <Link to={`/projects/${projectId}/requirements`} className="text-[#185fa5] no-underline hover:underline">
                    Requirements v{current.requirementsVersion}
                  </Link>
                  {" · "}
                  <Link to={`/projects/${projectId}/design`} className="text-[#185fa5] no-underline hover:underline">
                    Design v{current.designVersion}
                  </Link>
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Analysed</span>
                <span className="text-sm text-slate-700">{formatTime(current.generation?.finishedAt || current.createdAt)}</span>
              </div>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                {historic ? (
                  <button type="button" onClick={() => setHistoric(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                    Back to current review
                  </button>
                ) : (
                  <>
                    {!isDraft ? null : data?.approved ? (
                      <button
                        type="button"
                        onClick={() => act("discard", () => discardDevelopmentDraft(projectId))}
                        disabled={!!busy}
                        className="rounded-lg px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-60"
                      >
                        Discard draft
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setChangingRepo(true)}
                      className="rounded-lg px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-100"
                    >
                      Change repository
                    </button>
                    <button
                      type="button"
                      onClick={handleAnalyze}
                      disabled={!!busy}
                      title="Analyse the latest commit on the branch again"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      {busy === "analyze" ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Re-analyse
                    </button>
                    {isDraft ? (
                      <button
                        type="button"
                        onClick={() => act("approve", () => approveDevelopment(projectId))}
                        disabled={!!busy || current.unchanged || current.stale || current.generation.status === "failed"}
                        title={
                          current.stale
                            ? "Requirements or design changed since this analysis"
                            : current.unchanged
                              ? "Same commit and same decisions as the approved review"
                              : "Freeze this review. Testing then uses it as input."
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                      >
                        {busy === "approve" ? <Loader2 size={14} className="animate-spin" /> : <CheckSquare size={14} />}
                        {current.unchanged ? `No changes since v${current.basedOnVersion}` : `Approve review v${latestApprovedVersion + 1}`}
                      </button>
                    ) : null}
                  </>
                )}
                {data?.history?.length > 1 ? (
                  <label className="flex items-center gap-1.5 text-xs text-slate-500">
                    <History size={13} />
                    <select
                      aria-label="Open a review version"
                      value={historic?.id || ""}
                      onChange={async (e) => {
                        const id = e.target.value;
                        if (!id || id === data?.draft?.id || id === data?.approved?.id) return setHistoric(null);
                        try {
                          setHistoric(await getDevelopmentSet(projectId, id));
                        } catch (err) {
                          setError(apiErrorMessage(err, "Could not open that review."));
                        }
                      }}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
                    >
                      <option value="">Current</option>
                      {data.history.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.status === "approved" ? `v${h.version}` : h.status === "draft" ? "Draft" : "Discarded"} · {h.commit?.sha?.slice(0, 7)} ·{" "}
                          {formatTime(h.approvedAt || h.createdAt)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
            </section>

            {isDraft && openCritical > 0 ? (
              <p className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
                <AlertTriangle size={15} className="shrink-0" />
                {openCritical} critical/high finding(s) are still open. You can approve the review anyway; the Deployment phase will
                count them against release readiness.
              </p>
            ) : null}

            {current.stale && !historic ? (
              <p className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
                <AlertTriangle size={15} className="shrink-0" /> Requirements or design were approved again after this analysis
                (now requirements v{current.latestRequirementsVersion}, design v{current.latestDesignVersion}). Re-analyse to check the
                code against them.
              </p>
            ) : null}

            {failedSteps.length && !historic ? (
              <p className="flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
                <XCircle size={15} className="shrink-0" />
                {failedSteps.length} step(s) did not finish: {failedSteps.map((s) => `${s.label} (${s.error})`).join("; ")}
              </p>
            ) : null}

            {!editable ? (
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <Lock size={12} />
                {historic ? "Viewing an older review." : "Approved reviews are read-only. Re-analyse to start a new review."}
              </p>
            ) : null}

            <ActiveTab ctx={ctx} />

            {current.repository?.url ? (
              <a href={current.repository.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 self-start text-xs text-slate-500 no-underline hover:underline">
                {current.repository.owner}/{current.repository.name} on GitHub <ExternalLink size={11} />
              </a>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
};

export default DevelopmentPhase;
