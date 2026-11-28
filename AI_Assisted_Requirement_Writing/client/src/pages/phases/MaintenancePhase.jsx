import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Bot, Bug, CheckCircle2, Download, FolderGit2, Layers, Loader2, Plus, Sparkles, Wrench, X, XCircle } from "lucide-react";
import { BoardTab, InsightsTab, RecommendationsTab } from "../../components/maintenance/MaintenanceSections";
import {
  apiErrorMessage,
  createIssue,
  deleteIssue,
  getMaintenance,
  getRequirements,
  importIssues,
  recommendImprovements,
  sendRecommendation,
  triageIssues,
  updateIssue,
} from "../../services/projectsApi";

const POLL_MS = 3000;
const TABS = [
  { key: "board", label: "Board", Component: BoardTab },
  { key: "insights", label: "Insights", Component: InsightsTab },
  { key: "recommendations", label: "Recommendations", Component: RecommendationsTab },
];

const JobStatus = ({ label, job }) => {
  if (!job || job.status === "idle") return null;
  if (job.status === "running") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs text-sky-700">
        <Loader2 size={12} className="animate-spin" /> {label}…
      </span>
    );
  }
  if (job.status === "failed") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs text-red-700" title={job.error}>
        <XCircle size={12} /> {label} failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs text-emerald-700">
      <CheckCircle2 size={12} /> {label}: {job.detail}
    </span>
  );
};

const MaintenancePhase = ({ project, onProjectChange }) => {
  const projectId = project.id;
  const [data, setData] = useState(null);
  const [lookup, setLookup] = useState(new Map());
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState("board");
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const wasRunning = useRef(false);

  const load = useCallback(async () => {
    try {
      const next = await getMaintenance(projectId);
      setData(next);
      setLoadError("");
      return next;
    } catch (err) {
      setLoadError(apiErrorMessage(err, "Could not load the maintenance phase."));
      return null;
    }
  }, [projectId]);

  useEffect(() => {
    load();
    getRequirements(projectId)
      .then((r) => {
        const set = r.approved?.requirements || {};
        setLookup(new Map([...(set.functional_requirements || []), ...(set.non_functional_requirements || [])].map((x) => [x.id, { description: x.description }])));
      })
      .catch(() => {});
  }, [load, projectId]);

  const running = data?.jobs?.triage?.status === "running" || data?.jobs?.recommend?.status === "running";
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

  const act = async (name, fn, after) => {
    setBusy(name);
    setError("");
    setNotice("");
    try {
      const result = await fn();
      if (result && result.issues) setData(result);
      else await load();
      if (after) after(result);
      onProjectChange?.();
      return true;
    } catch (err) {
      setError(apiErrorMessage(err));
      return false;
    } finally {
      setBusy("");
    }
  };

  const ctx = useMemo(
    () => ({
      data: data || { issues: [] },
      lookup,
      projectId,
      onMove: (id, state) => act("move", () => updateIssue(projectId, id, { state })),
      onDelete: (id) => act("delete", () => deleteIssue(projectId, id)),
      onSend: async (recId) => {
        const r = await sendRecommendation(projectId, recId);
        setData(r);
        setNotice(`Added ${r.added.requirementId} to the requirements draft${r.added.draftCreated ? " (a new draft was started from the approved version)" : ""}.`);
        onProjectChange?.();
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, lookup, projectId]
  );

  if (!data && !loadError) {
    return (
      <div className="flex items-center gap-2 p-10 text-sm text-slate-500">
        <Loader2 size={16} className="animate-spin" /> Loading maintenance…
      </div>
    );
  }

  const ins = data?.insights || {};
  const inputs = data?.inputs || {};
  const phaseProblems = (inputs.development?.openFindings || 0) + (inputs.testing?.codeBugs || 0);
  const ActiveTab = TABS.find((t) => t.key === tab)?.Component || BoardTab;
  const btn = "inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50";

  return (
    <div className="flex flex-col">
      <div className="sticky top-[115px] z-20 grid grid-cols-1 items-center gap-2 border-b md:grid-cols-[1fr_auto_1fr] md:gap-3 border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur sm:px-8">
        <div className="flex items-center gap-2">
          {ins.total ? (
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600">
              {(ins.byState?.open || 0) + (ins.byState?.in_progress || 0)} open · {ins.byState?.resolved || 0} resolved
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap justify-center gap-1 md:justify-self-center" role="tablist" aria-label="Maintenance sections">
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
              {t.key === "recommendations" && data?.recommendations?.length ? (
                <span className={`ml-1.5 rounded-full px-1.5 text-[11px] ${tab === t.key ? "bg-white/20" : "bg-slate-100"}`}>{data.recommendations.length}</span>
              ) : null}
            </button>
          ))}
        </div>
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
      {notice ? (
        <div className="flex items-center justify-between gap-3 border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800 sm:px-8" role="status">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 size={15} /> {notice}
          </span>
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      ) : null}

      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-6 sm:px-8">
        <section className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <button
            type="button"
            className={btn}
            disabled={!!busy}
            onClick={() => act("phases", () => importIssues(projectId, "phases"), (r) => setNotice(`Found ${r.found} open problem(s) in the latest code review and tests; ${r.imported} new issue(s) added${r.resolved ? `, ${r.resolved} fixed issue(s) marked resolved` : ""}.`))}
            title="Open critical/high code review findings and failing tests confirmed as code bugs"
          >
            {busy === "phases" ? <Loader2 size={14} className="animate-spin" /> : <Layers size={14} />} Import from earlier phases
            {phaseProblems ? <span className="rounded-full bg-red-100 px-1.5 text-[11px] text-red-700">{phaseProblems}</span> : null}
          </button>
          <button
            type="button"
            className={btn}
            disabled={!!busy || !data?.repository}
            title={data?.repository ? `Open issues of ${data.repository.owner}/${data.repository.name}` : "Connect a repository in Development first"}
            onClick={() => act("github", () => importIssues(projectId, "github"), (r) => setNotice(`Found ${r.found} open GitHub issue(s); ${r.imported} new.`))}
          >
            {busy === "github" ? <Loader2 size={14} className="animate-spin" /> : <FolderGit2 size={14} />} Import GitHub Issues
          </button>
          <button type="button" className={btn} onClick={() => setAdding((a) => !a)}>
            <Plus size={14} /> Report issue
          </button>
          <span className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" />
          <button
            type="button"
            disabled={!!busy || running || !ins.untriaged}
            onClick={() => act("triage", () => triageIssues(projectId))}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#185fa5] px-3 py-2 text-sm font-semibold text-white hover:bg-[#0f4d89] disabled:opacity-50"
            title={ins.untriaged ? "AI classifies, links and prioritises the issues" : "Every issue is already triaged"}
          >
            <Bot size={14} /> Triage with AI{ins.untriaged ? ` (${ins.untriaged})` : ""}
          </button>
          <button
            type="button"
            disabled={!!busy || running || !ins.total}
            onClick={() => act("recommend", () => recommendImprovements(projectId), () => setTab("recommendations"))}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Sparkles size={14} /> Recommend improvements
          </button>
          <div className="ml-auto flex flex-wrap gap-2">
            <JobStatus label="Triage" job={data?.jobs?.triage} />
            <JobStatus label="Recommendations" job={data?.jobs?.recommend} />
          </div>
        </section>

        {adding ? (
          <form
            className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await act("create", () => createIssue(projectId, { title: title.trim(), body: body.trim() }));
              if (ok) {
                setTitle("");
                setBody("");
                setAdding(false);
                setNotice("Issue reported. Run triage to classify and prioritise it.");
              }
            }}
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Bug size={15} className="text-red-500" /> Report an issue
            </h3>
            <label htmlFor="issue-title" className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              Title
              <input id="issue-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} placeholder="e.g. Checkout charges less than the cart total" className="rounded-md border border-slate-300 px-3 py-2 text-sm font-normal text-slate-800" />
            </label>
            <label htmlFor="issue-body" className="flex flex-col gap-1 text-xs font-medium text-slate-600">
              What happened? (steps, expected vs. actual)
              <textarea id="issue-body" value={body} onChange={(e) => setBody(e.target.value)} rows={3} className="rounded-md border border-slate-300 px-3 py-2 text-sm font-normal text-slate-800" />
            </label>
            <div className="flex gap-2">
              <button type="submit" disabled={busy === "create" || title.trim().length < 5} className="inline-flex items-center gap-1.5 rounded-lg bg-[#185fa5] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0f4d89] disabled:opacity-50">
                {busy === "create" ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Add issue
              </button>
              <button type="button" onClick={() => setAdding(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">
                Cancel
              </button>
            </div>
          </form>
        ) : null}

        {inputs.deployment?.decision ? (
          <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <Download size={12} /> Continues from deployment v{inputs.deployment.version} ({inputs.deployment.decision.toUpperCase()} {inputs.deployment.score}/100), code review v
            {inputs.development?.version} and tests v{inputs.testing?.version}.
          </p>
        ) : null}

        <ActiveTab ctx={ctx} />
      </div>
    </div>
  );
};

export default MaintenancePhase;
