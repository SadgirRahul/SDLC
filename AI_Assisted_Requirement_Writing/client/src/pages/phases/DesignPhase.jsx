import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Circle,
  GitBranch,
  History,
  Loader2,
  Lock,
  Pencil,
  PenTool,
  RefreshCw,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import {
  apiErrorMessage,
  approveDesign,
  discardDesignDraft,
  generateDesign,
  getDesign,
  getDesignSet,
  regenerateDesignSection,
  resetDesignDiagram,
  reviseDesign,
  saveDesignDiagram,
  saveDesignSection,
  aiEditDesignDiagram,
} from "../../services/projectsApi";
import {
  ApiTab,
  CoverageTab,
  DatabaseTab,
  DeploymentTab,
  DfdTab,
  OverviewTab,
  TechStackTab,
  UmlTab,
} from "../../components/design/DesignSections";
import SectionEditor from "../../components/design/SectionEditor";

/** The current value of an editable design part (mirrors the server's editing targets). */
const sectionValue = (design, target) => {
  if (target === "useCases") {
    const b = design.behaviour || {};
    return { systemName: b.systemName, actors: b.actors || [], useCases: b.useCases || [] };
  }
  return design[target] || {};
};

const POLL_MS = 2500;

const TABS = [
  { key: "overview", label: "Overview", Component: OverviewTab },
  { key: "stack", label: "Tech Stack", Component: TechStackTab },
  { key: "database", label: "Database", Component: DatabaseTab },
  { key: "uml", label: "UML", Component: UmlTab },
  { key: "dfd", label: "DFD", Component: DfdTab },
  { key: "deployment", label: "Deployment", Component: DeploymentTab },
  { key: "api", label: "API", Component: ApiTab },
  { key: "coverage", label: "Coverage", Component: CoverageTab },
];

const OUTPUTS = [
  "Architecture recommendation with reasons and rejected alternatives",
  "Tech stack per layer",
  "ER diagram and a ready-to-use database schema",
  "Use case, class, sequence and activity diagrams",
  "DFD level 0 and level 1",
  "Deployment diagram and REST API design",
  "Coverage check: which requirements each design element serves",
];

const formatTime = (iso) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

const StepIcon = ({ status }) => {
  if (status === "done") return <CheckCircle2 size={16} className="text-emerald-600" />;
  if (status === "running") return <Loader2 size={16} className="animate-spin text-[#185fa5]" />;
  if (status === "failed") return <XCircle size={16} className="text-red-600" />;
  if (status === "skipped") return <XCircle size={16} className="text-slate-400" />;
  return <Circle size={16} className="text-slate-300" />;
};

const Elapsed = ({ since }) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.round((now - new Date(since).getTime()) / 1000));
  return (
    <span className="tabular-nums">
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
    </span>
  );
};

const GenerationProgress = ({ generation }) => (
  <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-center gap-2">
      <Loader2 size={18} className="animate-spin text-[#185fa5]" />
      <h2 className="text-sm font-semibold text-slate-900">Generating the design</h2>
      <span className="ml-auto text-xs text-slate-500">
        Elapsed {generation.startedAt ? <Elapsed since={generation.startedAt} /> : "0:00"} · usually 2–4 minutes
      </span>
    </div>
    <p className="mt-1 text-xs text-slate-500">
      Steps without dependencies run in parallel. You can leave this page; generation continues on the server.
    </p>
    <ol className="mt-4 flex flex-col gap-2">
      {generation.steps.map((s) => (
        <li key={s.key} className="flex items-center gap-3 text-sm">
          <StepIcon status={s.status} />
          <span className={s.status === "pending" ? "text-slate-400" : "text-slate-800"}>{s.label}</span>
          {s.durationMs ? <span className="text-xs text-slate-400">{Math.round(s.durationMs / 1000)}s</span> : null}
          {s.error ? <span className="truncate text-xs text-red-600">{s.error}</span> : null}
        </li>
      ))}
    </ol>
  </section>
);

const DesignPhase = ({ project, onProjectChange }) => {
  const projectId = project.id;
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [historic, setHistoric] = useState(null);
  const [tab, setTab] = useState("overview");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null); // section key open in the form editor
  const wasRunning = useRef(false);

  const load = useCallback(async () => {
    try {
      const next = await getDesign(projectId);
      setData(next);
      setLoadError("");
      return next;
    } catch (err) {
      setLoadError(apiErrorMessage(err, "Could not load the design."));
      return null;
    }
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  const current = historic || data?.draft || data?.approved || null;
  const running = !historic && current?.generation?.status === "running";
  const isDraft = !historic && current?.status === "draft";
  const editable = isDraft && !running;

  // Poll while a generation job is running; refresh the sidebar when it finishes.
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
    () => new Map((current?.coverage?.rows || []).map((r) => [r.id, { description: r.description }])),
    [current?.coverage]
  );

  const act = async (name, fn, { refreshProject = true } = {}) => {
    setBusy(name);
    setError("");
    try {
      await fn();
      await load();
      if (refreshProject) onProjectChange?.();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy("");
    }
  };

  const handleGenerate = () =>
    act("generate", async () => {
      setHistoric(null);
      await generateDesign(projectId);
      setTab("overview");
    });

  const handleRegenerate = (section) => act(`regen-${section}`, () => regenerateDesignSection(projectId, section));

  const replaceDraft = (set) => setData((prev) => (prev ? { ...prev, draft: set } : prev));

  const reqIds = useMemo(() => (current?.coverage?.rows || []).map((r) => r.id), [current?.coverage]);
  const saveSection = async (target, value, index, source = "manual", instruction = "") =>
    replaceDraft(await saveDesignSection(projectId, { target, value, index, source, instruction }));

  // An approved design can be edited straight away: the first edit opens a revision draft.
  const canRevise = !historic && !running && current?.status === "approved" && !data?.draft;
  const startEditing = async () => {
    if (editable) return;
    setBusy("revise");
    setError("");
    try {
      await reviseDesign(projectId);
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
    lookup,
    editable,
    onStartEdit: canRevise ? startEditing : null,
    onSaveSection: saveSection,
    onAiPropose: (diagram, instruction, index) => aiEditDesignDiagram(projectId, { diagram, instruction, index }),
    edit: (target) =>
      editable || canRevise ? (
        <button
          type="button"
          onClick={async () => {
            try {
              await startEditing();
              setEditing(target);
            } catch {
              /* error shown in the page banner */
            }
          }}
          disabled={!!busy}
          title={editable ? "Edit this section by hand" : `Design v${current?.version} is approved: this opens a revision draft to edit`}
          className="inline-flex items-center gap-1 rounded-md border border-[#185fa5]/30 bg-[#185fa5]/5 px-2 py-1 text-xs font-semibold text-[#185fa5] hover:bg-[#185fa5]/10 disabled:opacity-50"
        >
          <Pencil size={12} /> Edit
        </button>
      ) : null,
    editBadge: (target) => {
      const e = current?.edits?.[target];
      if (!e) return null;
      return e.by === "ai" ? (
        <span className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700" title={e.instruction || undefined}>
          Edited with AI
        </span>
      ) : (
        <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">Edited</span>
      );
    },
    onSaveDiagram: async (key, code, index) => replaceDraft(await saveDesignDiagram(projectId, key, code, index)),
    onResetDiagram: async (key, index) => replaceDraft(await resetDesignDiagram(projectId, key, index)),
    regen: (section) =>
      editable ? (
        <button
          type="button"
          onClick={() => handleRegenerate(section)}
          disabled={!!busy}
          title="Ask the AI to redo this section. Hand edits to its diagrams are replaced."
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          {busy === `regen-${section}` ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} Regenerate
        </button>
      ) : null,
  };

  if (!data && !loadError) {
    return (
      <div className="flex items-center gap-2 p-10 text-sm text-slate-500">
        <Loader2 size={16} className="animate-spin" /> Loading design…
      </div>
    );
  }

  const latestReq = data?.latestRequirements;
  const failedSteps = (current?.generation?.steps || []).filter((s) => s.status === "failed" || s.status === "skipped");
  const latestApprovedVersion = data?.approved?.version || 0;
  const ActiveTab = TABS.find((t) => t.key === tab)?.Component || OverviewTab;

  const badge = historic
    ? { text: historic.status === "approved" ? `v${historic.version} (read-only)` : "Old draft (read-only)", tone: "border-slate-200 bg-slate-50 text-slate-600" }
    : running
      ? { text: "Generating…", tone: "border-sky-200 bg-sky-50 text-sky-700" }
      : isDraft
        ? { text: `Draft${current.basedOnVersion ? ` · based on v${current.basedOnVersion}` : ""}`, tone: "border-amber-200 bg-amber-50 text-amber-700" }
        : current
          ? { text: `v${current.version} approved`, tone: "border-emerald-200 bg-emerald-50 text-emerald-700" }
          : null;

  return (
    <div className="flex flex-col">
      {/* Toolbar */}
      <div className="sticky top-[123px] z-20 flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur sm:px-8">
        <h1 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <PenTool size={17} className="text-[#185fa5]" /> Design
        </h1>
        {badge ? <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.tone}`}>{badge.text}</span> : null}
        {current && !running ? (
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Design sections">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                  tab === t.key ? "bg-[#185fa5] text-white" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {(error || loadError) && (
        <div className="error-banner flex items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 sm:px-8" role="alert">
          <span className="inline-flex items-center gap-2">
            <AlertTriangle size={16} /> {error || loadError}
          </span>
          <button type="button" onClick={() => setError("")} aria-label="Dismiss error">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-6 sm:px-8">
        {!current ? (
          /* Empty state: nothing generated yet */
          <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#185fa5] text-white">
                <Sparkles size={20} />
              </span>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Generate the system design</h2>
                <p className="text-sm text-slate-500">
                  Input: <strong>requirements v{latestReq?.version}</strong> (the latest approved version).
                </p>
              </div>
            </div>
            <ul className="grid gap-1.5 text-sm text-slate-700 md:grid-cols-2">
              {OUTPUTS.map((o) => (
                <li key={o} className="flex gap-2">
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-600" /> {o}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleGenerate}
                disabled={!!busy}
                className="inline-flex items-center gap-2 rounded-lg bg-[#185fa5] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0f4d89] disabled:opacity-60"
              >
                {busy === "generate" ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                Generate design
              </button>
              <span className="text-xs text-slate-500">Takes about 2–4 minutes. Every diagram can be edited afterwards.</span>
            </div>
          </section>
        ) : running ? (
          <GenerationProgress generation={current.generation} />
        ) : (
          <>
            {/* Version bar */}
            <section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Built from</span>
                <span className="text-sm font-medium text-slate-800">
                  <Link to={`/projects/${projectId}/requirements`} className="text-[#185fa5] no-underline hover:underline">
                    Requirements v{current.requirementsVersion}
                  </Link>
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Coverage</span>
                <span className={`text-sm font-semibold ${current.coverage?.percent === 100 ? "text-emerald-700" : "text-amber-700"}`}>
                  {current.coverage?.percent ?? "—"}%
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  {current.status === "approved" ? "Approved" : "Updated"}
                </span>
                <span className="text-sm text-slate-700">{formatTime(current.approvedAt || current.updatedAt)}</span>
              </div>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                {historic ? (
                  <button
                    type="button"
                    onClick={() => setHistoric(null)}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Back to current version
                  </button>
                ) : isDraft ? (
                  <>
                    {data?.approved ? (
                      <button
                        type="button"
                        onClick={() => act("discard", () => discardDesignDraft(projectId))}
                        disabled={!!busy}
                        className="rounded-lg px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-60"
                      >
                        Discard draft
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={handleGenerate}
                      disabled={!!busy}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      <RefreshCw size={14} /> Regenerate all
                    </button>
                    <button
                      type="button"
                      onClick={() => act("approve", () => approveDesign(projectId))}
                      disabled={!!busy || current.unchanged || failedSteps.length > 0 || current.stale}
                      title={
                        current.stale
                          ? "Requirements changed since this design was generated"
                          : failedSteps.length
                            ? "Retry the failed sections first"
                            : current.unchanged
                              ? `No changes since v${current.basedOnVersion}`
                              : "Freeze this design. Development then uses it as input."
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                    >
                      {busy === "approve" ? <Loader2 size={14} className="animate-spin" /> : <CheckSquare size={14} />}
                      {current.unchanged ? `No changes since v${current.basedOnVersion}` : `Approve design v${latestApprovedVersion + 1}`}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => act("revise", () => reviseDesign(projectId))}
                    disabled={!!busy}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#185fa5] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0f4d89] disabled:opacity-60"
                  >
                    <GitBranch size={14} /> Start revision
                  </button>
                )}
                {data?.history?.length > 1 ? (
                  <label className="flex items-center gap-1.5 text-xs text-slate-500">
                    <History size={13} />
                    <select
                      aria-label="Open a design version"
                      value={historic?.id || ""}
                      onChange={async (e) => {
                        const id = e.target.value;
                        if (!id || id === data?.draft?.id || id === data?.approved?.id) return setHistoric(null);
                        try {
                          setHistoric(await getDesignSet(projectId, id));
                        } catch (err) {
                          setError(apiErrorMessage(err, "Could not open that version."));
                        }
                      }}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
                    >
                      <option value="">Current</option>
                      {data.history.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.status === "approved" ? `v${h.version}` : h.status === "draft" ? "Draft" : "Discarded"} · req v
                          {h.requirementsVersion} · {formatTime(h.approvedAt || h.createdAt)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
            </section>

            {/* Out-of-date warning: requirements moved on */}
            {current.stale && !historic ? (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-5 py-3 text-sm text-amber-900">
                <AlertTriangle size={16} className="shrink-0" />
                <span>
                  This design was built from requirements v{current.requirementsVersion}, but{" "}
                  <strong>v{current.latestRequirementsVersion}</strong> is now approved.
                </span>
                {isDraft || current.status === "approved" ? (
                  <button
                    type="button"
                    onClick={handleGenerate}
                    disabled={!!busy}
                    className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                  >
                    <RefreshCw size={12} /> Generate from v{current.latestRequirementsVersion}
                  </button>
                ) : null}
              </div>
            ) : null}

            {/* Partial failure */}
            {failedSteps.length && !historic ? (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-5 py-3 text-sm text-red-800">
                <XCircle size={16} className="shrink-0" />
                <span>
                  {failedSteps.length} section(s) did not finish: {failedSteps.map((s) => s.label).join(", ")}.
                  {failedSteps[0]?.error ? <span className="block text-xs text-red-600">{failedSteps[0].error}</span> : null}
                </span>
                {editable ? (
                  <button
                    type="button"
                    onClick={() => handleRegenerate("failed")}
                    disabled={!!busy}
                    className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                  >
                    <RefreshCw size={12} /> Retry failed sections
                  </button>
                ) : null}
              </div>
            ) : null}

            {!editable && !running ? (
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <Lock size={12} /> {historic ? "Viewing an older version." : "Approved designs are locked. Ask AI, Edit or Edit code opens a revision draft for you (or use Start revision)."}
              </p>
            ) : null}

            <ActiveTab ctx={ctx} />
            {editing && editable ? (
              <SectionEditor
                target={editing}
                initial={sectionValue(current?.design || {}, editing)}
                reqIds={reqIds}
                onSave={(value) => saveSection(editing, value)}
                onClose={() => setEditing(null)}
              />
            ) : null}
          </>
        )}
      </div>
    </div>
  );
};

export default DesignPhase;
