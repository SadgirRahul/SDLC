import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ErrorBanner, FailedSteps } from "../../components/ErrorNotice";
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
      <div className="flex items-center gap-2 p-10 text-sm text-dim">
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
    ? { text: historic.status === "approved" ? `v${historic.version} (read-only)` : "Old review (read-only)", tone: "border-line bg-subtle text-fg-3" }
    : running
      ? { text: "Analysing…", tone: "border-sky-200 bg-sky-50 text-sky-700" }
      : isDraft
        ? { text: "Draft review", tone: "border-amber-200 bg-amber-50 text-amber-700" }
        : current
          ? { text: `v${current.version} approved`, tone: "border-emerald-200 bg-emerald-50 text-emerald-700" }
          : null;

  return (
    <div className="flex flex-col">
      <div className="ph-bar grid grid-cols-1 items-center gap-2 px-4 py-3 md:grid-cols-[1fr_auto_1fr] md:gap-3 sm:px-8">
        <div className="flex items-center gap-2">
          {badge ? <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.tone}`}>{badge.text}</span> : null}
        </div>
        {current && !running ? (
          <div className="flex flex-wrap justify-center gap-1 md:justify-self-center" role="tablist" aria-label="Code review sections">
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
                {t.key === "findings" && current.summary ? (
                  <span className="ml-1.5 rounded-full bg-muted px-1.5 font-mono text-[11px] text-fg-2">{current.summary.openFindings}</span>
                ) : null}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {(error || loadError) && <ErrorBanner message={error || loadError} onDismiss={() => setError("")} />}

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
          <section className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-6 shadow-sm">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted text-fg-2">
                <FolderGit2 size={20} />
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-fg">
                  <a href={repo.url} target="_blank" rel="noreferrer" className="text-fg no-underline hover:underline">
                    {repo.owner}/{repo.name}
                  </a>{" "}
                  <span className="text-sm font-normal text-dim">· branch {repo.branch}</span>
                </h2>
                <p className="text-sm text-dim">
                  Will be checked against requirements v{data.inputs.requirements?.version} and design v{data.inputs.design?.version}.
                </p>
              </div>
              <button type="button" onClick={() => setChangingRepo(true)} className="ml-auto text-xs font-medium text-accent hover:underline">
                Change repository
              </button>
            </div>
            <ol className="grid gap-1.5 text-sm text-fg-2 md:grid-cols-2">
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
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60"
              >
                {busy === "analyze" ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}
                Analyse repository
              </button>
              <span className="text-xs text-dim">Takes about 1–3 minutes.</span>
            </div>
          </section>
        ) : running ? (
          <GenerationProgress title={`Analysing ${current.repository.owner}/${current.repository.name}`} generation={current.generation} estimate="1–3 minutes" />
        ) : (
          <>
            <section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-line bg-surface px-5 py-4 shadow-sm">
              <div className="flex min-w-0 flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-faint">Commit</span>
                <a
                  href={`https://github.com/${current.repository.owner}/${current.repository.name}/commit/${current.commit.sha}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm text-accent no-underline hover:underline"
                  title={current.commit.message}
                >
                  <GitCommit size={14} />
                  <span className="font-mono">{current.commit.sha.slice(0, 7)}</span>
                  <span className="max-w-[220px] truncate text-fg-3">{current.commit.message}</span>
                </a>
                <span className="text-xs text-dim">
                  {current.repository.owner}/{current.repository.name} · {current.repository.branch}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-faint">Checked against</span>
                <span className="text-sm">
                  <Link to={`/projects/${projectId}/requirements`} className="text-accent no-underline hover:underline">
                    Requirements v{current.requirementsVersion}
                  </Link>
                  {" · "}
                  <Link to={`/projects/${projectId}/design`} className="text-accent no-underline hover:underline">
                    Design v{current.designVersion}
                  </Link>
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-faint">Analysed</span>
                <span className="text-sm text-fg-2">{formatTime(current.generation?.finishedAt || current.createdAt)}</span>
              </div>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                {historic ? (
                  <button type="button" onClick={() => setHistoric(null)} className="rounded-lg border border-line px-3 py-2 text-sm font-semibold text-fg-2 hover:bg-subtle">
                    Back to current review
                  </button>
                ) : (
                  <>
                    {!isDraft ? null : data?.approved ? (
                      <button
                        type="button"
                        onClick={() => act("discard", () => discardDevelopmentDraft(projectId))}
                        disabled={!!busy}
                        className="rounded-lg px-3 py-2 text-xs font-medium text-dim hover:bg-muted disabled:opacity-60"
                      >
                        Discard draft
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setChangingRepo(true)}
                      className="rounded-lg px-3 py-2 text-xs font-medium text-dim hover:bg-muted"
                    >
                      Change repository
                    </button>
                    <button
                      type="button"
                      onClick={handleAnalyze}
                      disabled={!!busy}
                      title="Analyse the latest commit on the branch again"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-medium text-fg-2 hover:bg-subtle disabled:opacity-60"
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
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-on-accent hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-line-strong disabled:text-fg-3"
                      >
                        {busy === "approve" ? <Loader2 size={14} className="animate-spin" /> : <CheckSquare size={14} />}
                        {current.unchanged ? `No changes since v${current.basedOnVersion}` : `Approve review v${latestApprovedVersion + 1}`}
                      </button>
                    ) : null}
                  </>
                )}
                {data?.history?.length > 1 ? (
                  <label className="flex items-center gap-1.5 text-xs text-dim">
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
                      className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-fg-2"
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
              <FailedSteps steps={failedSteps} lead={`${failedSteps.length} step(s) did not finish`} />
            ) : null}

            {!editable ? (
              <p className="flex items-center gap-1.5 text-xs text-dim">
                <Lock size={12} />
                {historic ? "Viewing an older review." : "Approved reviews are read-only. Re-analyse to start a new review."}
              </p>
            ) : null}

            <ActiveTab ctx={ctx} />

            {current.repository?.url ? (
              <a href={current.repository.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 self-start text-xs text-dim no-underline hover:underline">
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
