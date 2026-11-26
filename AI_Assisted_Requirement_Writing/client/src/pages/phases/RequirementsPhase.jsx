import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  ClipboardList,
  Compass,
  FilePlus2,
  FolderUp,
  GitBranch,
  History,
  Loader2,
  Lock,
  X,
} from "lucide-react";
import DomainSelect, { DOMAIN_OPTIONS } from "../../components/DomainSelect";
import FileUpload from "../../components/FileUpload";
import RequirementsOutput from "../../components/RequirementsOutput";
import RequirementsEditor from "../../components/RequirementsEditor";
import RequirementsVisuals from "../../components/visual/RequirementsVisuals";
import DeveloperView from "../../components/DeveloperView";
import {
  apiErrorMessage,
  approveDraft,
  discardDraft,
  generateEndpoint,
  getRequirements,
  getRequirementSet,
  saveDraft,
  startRevision,
} from "../../services/projectsApi";
import "../Home.css";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
const ANALYZE_DEVELOPER_ENDPOINT =
  import.meta.env.VITE_ANALYZE_DEVELOPER_URL || `${API_BASE_URL}/api/analyze-developer`;
const AUTOSAVE_DELAY_MS = 800;

const VIEWS = [
  { key: "list", label: "List" },
  { key: "edit", label: "Edit" },
  { key: "analysis", label: "Analysis" },
  { key: "tree", label: "Tree" },
  { key: "developer", label: "Developer View" },
];

const asArray = (value) => (Array.isArray(value) ? value : []);
const normalizeList = (value) => (Array.isArray(value) ? value.filter(Boolean) : []);

const sourceLabel = (set) => {
  if (!set?.source) return "";
  if (set.source.type === "file") return set.source.filename || "Uploaded file";
  if (set.source.type === "text") return `Typed text (${set.source.wordCount} words)`;
  return `Revision of v${set.basedOnVersion}`;
};

const formatTime = (iso) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

const SaveIndicator = ({ state }) => {
  if (state.status === "pending" || state.status === "saving") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
        <Loader2 size={12} className="animate-spin" /> Saving…
      </span>
    );
  }
  if (state.status === "saved") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700">
        <CheckCircle2 size={12} /> All changes saved
      </span>
    );
  }
  if (state.status === "error") {
    return <span className="text-xs text-red-600">Not saved: {state.message}</span>;
  }
  return null;
};

const RequirementsPhase = ({ project, onProjectChange }) => {
  const navigate = useNavigate();
  const projectId = project.id;

  // Server state
  const [data, setData] = useState(null); // { draft, approved, history }
  const [loadError, setLoadError] = useState("");
  const [historicSet, setHistoricSet] = useState(null); // a past version opened read-only

  // Generation input
  const [showUpload, setShowUpload] = useState(false);
  const [uploadStep, setUploadStep] = useState("domain");
  const [selectedDomain, setSelectedDomain] = useState(project.domain || null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState(null);

  // Output
  const [view, setView] = useState("list");
  const [localReqs, setLocalReqs] = useState(null);
  const [saveState, setSaveState] = useState({ status: "idle", message: "" });
  const [actionBusy, setActionBusy] = useState("");

  // Developer view (in-memory for now)
  const [developerData, setDeveloperData] = useState([]);
  const [developerLoading, setDeveloperLoading] = useState(false);
  const [developerError, setDeveloperError] = useState("");
  const [taskProgress, setTaskProgress] = useState({});

  // Auto-save bookkeeping
  const editSeq = useRef(0);
  const saveTimer = useRef(null);
  const latestLocal = useRef(null);
  const inFlight = useRef(null);

  const current = historicSet || data?.draft || data?.approved || null;
  const isDraft = !historicSet && current?.status === "draft";
  const hasAnySet = !!(data?.draft || data?.approved);
  const latestApprovedVersion = data?.approved?.version || 0;

  const load = useCallback(async () => {
    try {
      const next = await getRequirements(projectId);
      setData(next);
      setLoadError("");
      return next;
    } catch (err) {
      setLoadError(apiErrorMessage(err, "Could not load requirements."));
      return null;
    }
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  // When the displayed set changes (different version or a new server copy), reset the local working copy —
  // unless the user has unsaved edits on the same draft.
  useEffect(() => {
    if (!current) {
      setLocalReqs(null);
      latestLocal.current = null;
      return;
    }
    const pending = saveTimer.current || inFlight.current;
    if (pending && isDraft) return;
    setLocalReqs(current.requirements);
    latestLocal.current = current.requirements;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, current?.updatedAt]);

  // Leaving an editable view for a read-only set: don't stay on the Edit tab.
  useEffect(() => {
    if (!isDraft && view === "edit") setView("list");
  }, [isDraft, view]);

  // Reset developer analysis when a different set is shown.
  useEffect(() => {
    setDeveloperData([]);
    setDeveloperError("");
    setTaskProgress({});
  }, [current?.id]);

  // ─── Auto-save ─────────────────────────────────────────────
  const flushSave = useCallback(async () => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    if (inFlight.current) await inFlight.current.catch(() => {});
    const seq = editSeq.current;
    const payload = latestLocal.current;
    if (!payload) return;

    setSaveState({ status: "saving", message: "" });
    const request = saveDraft(projectId, payload);
    inFlight.current = request;
    try {
      const saved = await request;
      inFlight.current = null;
      const upToDate = seq === editSeq.current;
      setData((prev) => (prev ? { ...prev, draft: saved } : prev));
      if (upToDate) {
        // Take the server copy: it carries recomputed quality signals and duplicate groups.
        setLocalReqs(saved.requirements);
        latestLocal.current = saved.requirements;
        setSaveState({ status: "saved", message: "" });
      } else {
        setSaveState({ status: "pending", message: "" });
      }
    } catch (err) {
      inFlight.current = null;
      setSaveState({ status: "error", message: apiErrorMessage(err, "save failed") });
      throw err;
    }
  }, [projectId]);

  const handleEdit = useCallback(
    (next) => {
      if (!isDraft) return;
      setLocalReqs(next);
      latestLocal.current = next;
      editSeq.current += 1;
      setSaveState({ status: "pending", message: "" });
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        saveTimer.current = null;
        flushSave().catch(() => {});
      }, AUTOSAVE_DELAY_MS);
    },
    [isDraft, flushSave]
  );

  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    },
    []
  );

  // ─── Generation ────────────────────────────────────────────
  const handleGenerated = useCallback(
    async (set) => {
      if (!set) return;
      setGenerating(false);
      setError(null);
      setHistoricSet(null);
      setShowUpload(false);
      setUploadStep("domain");
      setView("list");
      setSaveState({ status: "idle", message: "" });
      await load();
      onProjectChange?.();
    },
    [load, onProjectChange]
  );

  const handleLoading = useCallback(() => {
    setError(null);
    setGenerating(true);
  }, []);

  const handleError = useCallback((message) => {
    setError(message);
    if (message) setGenerating(false);
  }, []);

  // ─── Version actions ───────────────────────────────────────
  const runAction = async (name, fn) => {
    setActionBusy(name);
    setError(null);
    try {
      await fn();
      await load();
      onProjectChange?.();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setActionBusy("");
    }
  };

  const handleApprove = () =>
    runAction("approve", async () => {
      if (saveTimer.current || inFlight.current || saveState.status === "error") await flushSave();
      await approveDraft(projectId);
      setSaveState({ status: "idle", message: "" });
    });

  const handleRevise = () =>
    runAction("revise", async () => {
      setHistoricSet(null);
      await startRevision(projectId);
      await load(); // load first so the Edit tab is available when we switch to it
      setView("edit");
    });

  const handleDiscard = () =>
    runAction("discard", async () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = null;
      await discardDraft(projectId);
      setSaveState({ status: "idle", message: "" });
    });

  const openHistoric = async (summary) => {
    const isCurrent = summary.id === data?.draft?.id || summary.id === data?.approved?.id;
    if (isCurrent) {
      setHistoricSet(null);
      return;
    }
    try {
      setHistoricSet(await getRequirementSet(projectId, summary.id));
    } catch (err) {
      setError(apiErrorMessage(err, "Could not open that version."));
    }
  };

  // ─── Derived requirement lists ─────────────────────────────
  const functionalRequirements = asArray(localReqs?.functional_requirements);
  const nonFunctionalRequirements = asArray(localReqs?.non_functional_requirements);
  const hasResults = !!localReqs && functionalRequirements.length + nonFunctionalRequirements.length > 0;
  const domainLabel = DOMAIN_OPTIONS.find((d) => d.id === (current?.domain || selectedDomain))?.name;
  const duplicateGroupCount = localReqs?.duplicates?.groups?.length || 0;

  // ─── Developer view ────────────────────────────────────────
  const developerPayload = useMemo(
    () => [
      ...functionalRequirements.map((r) => ({ ...r, type: "Functional" })),
      ...nonFunctionalRequirements.map((r) => ({ ...r, type: "Non-Functional" })),
    ],
    [functionalRequirements, nonFunctionalRequirements]
  );

  const handleAnalyzeForDevelopers = useCallback(async () => {
    if (!hasResults) return;
    setDeveloperLoading(true);
    setDeveloperError("");
    try {
      const response = await axios.post(ANALYZE_DEVELOPER_ENDPOINT, {
        requirements: developerPayload,
        domain: domainLabel || "General",
      });
      setDeveloperData(Array.isArray(response.data) ? response.data : []);
    } catch (err) {
      setDeveloperError(apiErrorMessage(err, "Failed to analyze requirements for developers."));
    } finally {
      setDeveloperLoading(false);
    }
  }, [hasResults, developerPayload, domainLabel]);

  const handleToggleTaskCheck = useCallback((reqId, taskIndex, totalTasks) => {
    setTaskProgress((prev) => {
      const list = Array.isArray(prev[reqId]) ? prev[reqId] : Array(totalTasks).fill(false);
      return { ...prev, [reqId]: list.map((v, i) => (i === taskIndex ? !v : v)) };
    });
  }, []);

  const handleExportDeveloperReport = useCallback(() => {
    const lines = [];
    let totalHours = 0;
    lines.push("====================================");
    lines.push("DEVELOPER IMPLEMENTATION REPORT");
    lines.push(`Project: ${project.name}`);
    lines.push(`Requirements: ${current?.version ? `v${current.version}` : "draft"}`);
    lines.push(`Domain: ${domainLabel || "General"}`);
    lines.push(`Generated: ${new Date().toLocaleString()}`);
    lines.push("====================================", "");

    functionalRequirements.forEach((req, index) => {
      const reqId = req?.id || `FR-${index + 1}`;
      const analysis = developerData.find((d) => String(d?.id || d?.requirement_id) === String(reqId));
      const tasks = normalizeList(analysis?.tasks);
      const stack = analysis?.tech_stack || {};
      const complexity = analysis?.complexity || {};
      const hours = Number.isFinite(Number(complexity.estimated_hours)) ? Number(complexity.estimated_hours) : 0;
      totalHours += hours;

      lines.push(`${reqId}: ${req?.description || ""}`);
      lines.push(`Complexity: ${complexity.level || "Medium"} | Estimated: ${hours} hours`);
      lines.push(`Category: ${req?.category || "General"}`, "", "Developer Tasks:");
      if (tasks.length) tasks.forEach((t, i) => lines.push(`  ${i + 1}. ${t}`));
      else lines.push("  1. No tasks returned");
      lines.push("", "Tech Stack:");
      ["frontend", "backend", "database", "other"].forEach((k) => {
        const v = normalizeList(stack[k]);
        lines.push(`  ${k.padEnd(9)} : ${v.length ? v.join(", ") : "-"}`);
      });
      lines.push("", "------------------------------------", "");
    });
    lines.push(`TOTAL ESTIMATED HOURS: ${totalHours}`);

    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "developer-report.txt";
    a.click();
    URL.revokeObjectURL(url);
  }, [project.name, current, domainLabel, functionalRequirements, developerData]);

  const handleExportJson = () => {
    if (!localReqs) return;
    const blob = new Blob([JSON.stringify(localReqs, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `requirements-${current?.version ? `v${current.version}` : "draft"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectView = (key) => {
    if (key === "tree") {
      navigate(`/projects/${projectId}/requirements/tree`, {
        state: { requirements: localReqs, selectedDomain: current?.domain || null, fileName: sourceLabel(current) },
      });
      return;
    }
    setView(key);
  };

  // ─── Render ────────────────────────────────────────────────
  if (!data && !loadError) {
    return (
      <div className="flex items-center gap-2 p-10 text-sm text-slate-500">
        <Loader2 size={16} className="animate-spin" /> Loading requirements…
      </div>
    );
  }

  const showInput = !hasAnySet || showUpload;
  const versionTitle = historicSet
    ? historicSet.status === "approved"
      ? `v${historicSet.version} (read-only)`
      : `Old draft from ${formatTime(historicSet.createdAt)} (read-only)`
    : isDraft
      ? `Draft${current.basedOnVersion ? ` · based on v${current.basedOnVersion}` : ""}`
      : current
        ? `v${current.version} approved`
        : "";

  return (
    <div className="flex flex-col">
      {/* Toolbar */}
      <div className="sticky top-[123px] z-20 flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur sm:px-8">
        <div className="mr-2 flex items-center gap-2">
          <h1 className="text-base font-semibold text-slate-900">Requirements</h1>
          {current ? (
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                isDraft
                  ? "border-amber-200 bg-amber-50 text-amber-700"
                  : historicSet
                    ? "border-slate-200 bg-slate-50 text-slate-600"
                    : "border-emerald-200 bg-emerald-50 text-emerald-700"
              }`}
            >
              {versionTitle}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Requirements view">
          {VIEWS.map((v) => {
            const disabled = !hasResults || (v.key === "edit" && !isDraft);
            return (
              <button
                key={v.key}
                type="button"
                role="tab"
                aria-selected={view === v.key}
                disabled={disabled}
                title={
                  v.key === "edit" && hasResults && !isDraft
                    ? "Approved versions are read-only. Start a revision to edit."
                    : !hasResults
                      ? "Generate requirements first"
                      : ""
                }
                onClick={() => selectView(v.key)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  view === v.key ? "bg-[#185fa5] text-white" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {v.label}
              </button>
            );
          })}
        </div>
        <div className="ml-auto flex items-center gap-3">
          {isDraft ? <SaveIndicator state={saveState} /> : null}
          {hasResults ? (
            <button
              type="button"
              onClick={handleExportJson}
              className="rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Export JSON
            </button>
          ) : null}
        </div>
      </div>

      {(error || loadError) && (
        <div className="error-banner" role="alert">
          <span className="error-message inline-flex items-center gap-2">
            <AlertTriangle size={16} />
            {error || loadError}
          </span>
          <button className="error-close" onClick={() => setError(null)} aria-label="Dismiss error">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="home-container">
        {/* Left panel: input or version control */}
        <section className="panel input-panel" aria-label="Input and versions">
          {showInput ? (
            <>
              <div className="panel-header">
                <h2 className="panel-title">
                  {uploadStep === "domain" ? <Compass size={18} /> : <FolderUp size={18} />}
                  <span>{uploadStep === "domain" ? "Choose domain" : "Add project description"}</span>
                </h2>
                {hasAnySet ? (
                  <button className="reset-btn" onClick={() => setShowUpload(false)} disabled={generating}>
                    Cancel
                  </button>
                ) : null}
              </div>
              <div className="panel-body">
                {hasAnySet && isDraft ? (
                  <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    Generating replaces the current draft. The old draft stays in version history.
                  </p>
                ) : null}
                {uploadStep === "domain" ? (
                  <DomainSelect
                    selectedDomain={selectedDomain}
                    onSelect={setSelectedDomain}
                    onContinue={() => setUploadStep("file")}
                  />
                ) : (
                  <FileUpload
                    generateUrl={generateEndpoint(projectId)}
                    selectedDomain={selectedDomain}
                    onDomainChange={setSelectedDomain}
                    onBackToDomainSelect={() => setUploadStep("domain")}
                    onResult={handleGenerated}
                    onError={handleError}
                    onLoading={handleLoading}
                  />
                )}
              </div>
            </>
          ) : (
            <>
              <div className="panel-header">
                <h2 className="panel-title">
                  <GitBranch size={18} />
                  <span>Version</span>
                </h2>
              </div>
              <div className="panel-body flex flex-col gap-5">
                {current ? (
                  <div className="flex flex-col gap-2 rounded-lg border border-slate-200 p-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                      {isDraft ? <ClipboardList size={16} className="text-amber-600" /> : <Lock size={15} className="text-emerald-600" />}
                      {versionTitle}
                    </div>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-slate-600">
                      <dt className="text-slate-400">Source</dt>
                      <dd className="truncate">{sourceLabel(current)}</dd>
                      <dt className="text-slate-400">Size</dt>
                      <dd>
                        {current.counts?.functional} FR · {current.counts?.nonFunctional} NFR
                      </dd>
                      <dt className="text-slate-400">Quality</dt>
                      <dd>{current.qualityScore != null ? `${current.qualityScore}%` : "—"}</dd>
                      {domainLabel ? (
                        <>
                          <dt className="text-slate-400">Domain</dt>
                          <dd>{domainLabel}</dd>
                        </>
                      ) : null}
                      <dt className="text-slate-400">{current.status === "approved" ? "Approved" : "Updated"}</dt>
                      <dd>{formatTime(current.approvedAt || current.updatedAt)}</dd>
                    </dl>

                    {historicSet ? (
                      <button
                        type="button"
                        onClick={() => setHistoricSet(null)}
                        className="mt-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Back to current version
                      </button>
                    ) : isDraft ? (
                      <div className="mt-2 flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={handleApprove}
                          disabled={!!actionBusy || !hasResults || (current.unchanged && saveState.status !== "pending")}
                          className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                        >
                          {actionBusy === "approve" ? <Loader2 size={15} className="animate-spin" /> : <CheckSquare size={15} />}
                          {current.unchanged && saveState.status !== "pending"
                            ? `No changes since v${current.basedOnVersion}`
                            : `Approve as v${latestApprovedVersion + 1}`}
                        </button>
                        <p className="text-xs text-slate-500">
                          {current.unchanged && saveState.status !== "pending"
                            ? `This draft is identical to v${current.basedOnVersion}. Change something in the Edit tab to create v${
                                latestApprovedVersion + 1
                              }, or discard the draft.`
                            : "Approving freezes this set. The Design phase then uses it as input."}
                        </p>
                        {data?.approved ? (
                          <button
                            type="button"
                            onClick={handleDiscard}
                            disabled={!!actionBusy}
                            className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-60"
                          >
                            Discard draft and go back to v{latestApprovedVersion}
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <div className="mt-2 flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={handleRevise}
                          disabled={!!actionBusy}
                          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#185fa5] px-3 py-2 text-sm font-semibold text-white hover:bg-[#0f4d89] disabled:opacity-60"
                        >
                          {actionBusy === "revise" ? <Loader2 size={15} className="animate-spin" /> : <GitBranch size={15} />}
                          Start revision (v{latestApprovedVersion + 1} draft)
                        </button>
                        <p className="text-xs text-slate-500">Approved versions are read-only.</p>
                      </div>
                    )}
                  </div>
                ) : null}

                <button
                  type="button"
                  onClick={() => {
                    setShowUpload(true);
                    setUploadStep("domain");
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:border-[#185fa5] hover:text-[#185fa5]"
                >
                  <FilePlus2 size={15} />
                  Generate a new draft from a document
                </button>

                {data?.history?.length ? (
                  <div className="flex flex-col gap-2">
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <History size={13} /> History
                    </h3>
                    <ul className="flex flex-col gap-1">
                      {data.history.map((h) => {
                        const active = current?.id === h.id;
                        return (
                          <li key={h.id}>
                            <button
                              type="button"
                              onClick={() => openHistoric(h)}
                              className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs ${
                                active ? "bg-blue-50 text-blue-800" : "text-slate-600 hover:bg-slate-50"
                              }`}
                            >
                              <span
                                className={`w-16 shrink-0 font-semibold ${
                                  h.status === "approved"
                                    ? "text-emerald-700"
                                    : h.status === "draft"
                                      ? "text-amber-700"
                                      : "text-slate-400"
                                }`}
                              >
                                {h.status === "approved" ? `v${h.version}` : h.status === "draft" ? "Draft" : "Discarded"}
                              </span>
                              <span className="truncate">{sourceLabel(h)}</span>
                              <span className="ml-auto shrink-0 text-slate-400">{formatTime(h.approvedAt || h.createdAt)}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </section>

        {/* Right panel: output */}
        <section className="panel output-panel" aria-label="Output section">
          <div className="panel-header output-panel-header">
            <h2>
              <span>{generating ? <Loader2 size={16} className="animate-spin" /> : <CheckSquare size={16} />}</span>
              <span>{generating ? "Generating…" : view === "edit" ? "Edit requirements" : "Generated Requirements"}</span>
              {hasResults && duplicateGroupCount > 0 ? (
                <span className="duplicates-header-badge">Duplicates Found: {duplicateGroupCount}</span>
              ) : null}
            </h2>
          </div>
          <div className="panel-body">
            {view === "edit" && isDraft ? (
              <RequirementsEditor requirements={localReqs} onChange={handleEdit} />
            ) : view === "developer" ? (
              <DeveloperView
                functionalRequirements={functionalRequirements}
                developerData={developerData}
                selectedDomainLabel={domainLabel || "General"}
                isLoading={developerLoading}
                error={developerError}
                onAnalyze={handleAnalyzeForDevelopers}
                onExportReport={handleExportDeveloperReport}
                taskProgress={taskProgress}
                onToggleTask={handleToggleTaskCheck}
              />
            ) : (
              <div className="flex flex-col gap-4">
                {view === "list" && hasResults && !generating ? <RequirementsVisuals requirements={localReqs} /> : null}
                <RequirementsOutput
                  requirements={generating ? null : localReqs}
                  isLoading={generating}
                  view={view === "analysis" ? "analysis" : "list"}
                  showExportButton={false}
                  onRequirementsChange={isDraft ? handleEdit : undefined}
                />
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default RequirementsPhase;
