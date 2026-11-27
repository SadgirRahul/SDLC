import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckSquare, Download, History, Loader2, Lock, Play, RefreshCw, Rocket, X, XCircle } from "lucide-react";
import GenerationProgress from "../../components/GenerationProgress";
import { ChecksTab, DECISION, DependenciesTab, FilesTab, ReadinessTab, ReportTab } from "../../components/deployment/DeploymentSections";
import {
  apiErrorMessage,
  approveDeployment,
  assessDeployment,
  discardDeploymentDraft,
  getDeployment,
  getDeploymentSet,
  overrideDeploymentCheck,
  reviseDeployment,
  updateDeploymentChecklist,
} from "../../services/projectsApi";

const POLL_MS = 3000;
const TABS = [
  { key: "readiness", label: "Readiness", Component: ReadinessTab },
  { key: "report", label: "Report & checklist", Component: ReportTab },
  { key: "checks", label: "Checks", Component: ChecksTab },
  { key: "dependencies", label: "Dependencies", Component: DependenciesTab },
  { key: "files", label: "Suggested files", Component: FilesTab },
];
const formatTime = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

/** The whole assessment as a Markdown document (for the project report or a pull request). */
const toMarkdown = (projectName, s) => {
  const r = s.readiness || {};
  const lines = [
    `# Deployment readiness: ${projectName}`,
    "",
    `- Commit: \`${s.commit?.sha?.slice(0, 7)}\` (${s.repository?.owner}/${s.repository?.name})`,
    `- Based on: requirements v${s.requirementsVersion}, design v${s.designVersion}, code review v${s.developmentVersion}, tests v${s.testingVersion}`,
    `- Decision: **${DECISION[r.decision]?.label}**, readiness score **${r.score}/100**`,
    s.approval?.acceptedRisks ? `- Approved with accepted risks: ${s.approval.reason}` : "",
    "",
    "## Category scores",
    ...Object.entries(r.categories || {}).map(([k, v]) => `- ${k}: ${v}`),
    "",
    "## Blockers",
    ...(r.blockers?.length ? r.blockers.map((b) => `- **${b.title}** (${b.source}): ${b.detail}`) : ["- None"]),
    "",
    "## Risks",
    ...(r.risks?.length ? r.risks.map((x) => `- ${x.title} (${x.source})`) : ["- None"]),
  ];
  if (s.report) {
    lines.push("", "## Summary", s.report.summary, "", "## Remediation plan", ...s.report.remediation.map((a, i) => `${i + 1}. **${a.title}**${a.blocking ? " (blocker)" : ""}: ${a.why} _Effort: ${a.effort}_`));
    lines.push("", "## Deployment checklist");
    for (const [stage, label] of [["before", "Before"], ["deploy", "Deploy"], ["after", "After"], ["rollback", "Rollback"]]) {
      const items = s.report.checklist.filter((x) => x.stage === stage);
      if (items.length) lines.push(`### ${label}`, ...items.map((x) => `- [ ] ${x.item}${x.detail ? `: ${x.detail}` : ""}`));
    }
    lines.push("", "## Rollback plan", s.report.rollbackPlan || "-", "", "## Monitoring", ...(s.report.monitoring || []).map((m) => `- ${m}`));
  }
  lines.push("", "## Checks", "| Status | Check | Details |", "|---|---|---|", ...(s.checks || []).map((c) => `| ${c.status} | ${c.title} | ${String(c.detail).replace(/\|/g, "/")} |`));
  lines.push("", "## Dependency vulnerabilities", ...((s.audit?.vulnerabilities || []).length ? s.audit.vulnerabilities.map((v) => `- ${v.severity}: ${v.package} (${v.range}): ${v.title}. ${v.fix}`) : ["- None known"]));
  return lines.filter((l) => l !== null).join("\n");
};

const DeploymentPhase = ({ project, onProjectChange }) => {
  const projectId = project.id;
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [historic, setHistoric] = useState(null);
  const [tab, setTab] = useState("readiness");
  const [approving, setApproving] = useState(false);
  const [acceptRisks, setAcceptRisks] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const wasRunning = useRef(false);

  const load = useCallback(async () => {
    try {
      const next = await getDeployment(projectId);
      setData(next);
      setLoadError("");
      return next;
    } catch (err) {
      setLoadError(apiErrorMessage(err, "Could not load the deployment phase."));
      return null;
    }
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  const current = historic || data?.draft || data?.approved || null;
  const running = !historic && current?.generation?.status === "running";
  const isDraft = !historic && current?.status === "draft";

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

  const act = async (name, fn) => {
    setBusy(name);
    setError("");
    try {
      await fn();
      await load();
      onProjectChange?.();
      return true;
    } catch (err) {
      setError(apiErrorMessage(err));
      return false;
    } finally {
      setBusy("");
    }
  };

  const editable = isDraft && !running;
  const canRevise = !historic && !running && current?.status === "approved" && !data?.draft;
  const replaceSet = (set) =>
    setData((prev) => (prev ? { ...prev, draft: prev.draft?.id === set.id ? set : prev.draft, approved: prev.approved?.id === set.id ? set : prev.approved } : prev));
  const startEditing = async () => {
    if (editable) return;
    setBusy("revise");
    setError("");
    try {
      await reviseDeployment(projectId);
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
    setTab,
    editable,
    canEdit: editable || canRevise,
    onOverride: async (checkId, body) => {
      await startEditing();
      replaceSet(await overrideDeploymentCheck(projectId, checkId, body));
      if (!editable) await load();
      onProjectChange?.();
    },
    // Checklist progress can be tracked on the draft and on the approved assessment.
    onChecklist: current && !historic && !running ? async (index, body) => replaceSet(await updateDeploymentChecklist(projectId, current.id, index, body)) : null,
  };

  if (!data && !loadError) {
    return (
      <div className="flex items-center gap-2 p-10 text-sm text-slate-500">
        <Loader2 size={16} className="animate-spin" /> Loading deployment…
      </div>
    );
  }

  const inputs = data?.inputs || {};
  const ActiveTab = TABS.find((t) => t.key === tab)?.Component || ReadinessTab;
  const decision = current?.readiness?.decision;
  const noGo = decision === "no-go";
  const failedSteps = (current?.generation?.steps || []).filter((s) => s.status === "failed" || s.status === "skipped");
  const latestApprovedVersion = data?.approved?.version || 0;

  const exportMarkdown = () => {
    const url = URL.createObjectURL(new Blob([toMarkdown(project.name, current)], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `deployment-readiness-${current.commit?.sha?.slice(0, 7) || "report"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const badge = historic
    ? { text: historic.status === "approved" ? `v${historic.version} (read-only)` : "Old assessment (read-only)", tone: "border-slate-200 bg-slate-50 text-slate-600" }
    : running
      ? { text: "Assessing…", tone: "border-sky-200 bg-sky-50 text-sky-700" }
      : isDraft
        ? { text: "Draft assessment", tone: "border-amber-200 bg-amber-50 text-amber-700" }
        : current
          ? { text: `v${current.version} signed off`, tone: "border-emerald-200 bg-emerald-50 text-emerald-700" }
          : null;

  return (
    <div className="flex flex-col">
      <div className="sticky top-[115px] z-20 grid grid-cols-1 items-center gap-2 border-b md:grid-cols-[1fr_auto_1fr] md:gap-3 border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur sm:px-8">
        <div className="flex items-center gap-2">
          {badge ? <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.tone}`}>{badge.text}</span> : null}
          {decision && !running ? <span className={`rounded px-2 py-0.5 text-xs font-bold ${DECISION[decision].style}`}>{DECISION[decision].label}</span> : null}
        </div>
        {current && !running ? (
          <div className="flex flex-wrap justify-center gap-1 md:justify-self-center" role="tablist" aria-label="Deployment sections">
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
        {!current ? (
          <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#185fa5] text-white">
                <Rocket size={20} />
              </span>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Assess release readiness</h2>
                <p className="text-sm text-slate-500">
                  For commit <span className="font-mono">{inputs.development?.commit?.sha?.slice(0, 7)}</span>, using test run v{inputs.testing?.version}
                  {inputs.testing?.passRate != null ? ` (${inputs.testing.passRate}% passed)` : ""}.
                </p>
              </div>
            </div>
            <ol className="grid gap-1.5 text-sm text-slate-700 md:grid-cols-2">
              <li>1. Configuration and security checks (secrets, .env.example, Docker, CI, health endpoint)</li>
              <li>2. Dependency vulnerability audit (npm audit / pip-audit)</li>
              <li>3. Readiness score and GO / NO-GO from fixed rules</li>
              <li>4. Report, remediation plan, deployment checklist and rollback plan</li>
            </ol>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => act("assess", () => assessDeployment(projectId))}
                disabled={!!busy}
                className="inline-flex items-center gap-2 rounded-lg bg-[#185fa5] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0f4d89] disabled:opacity-60"
              >
                {busy === "assess" ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}
                Run assessment
              </button>
              <span className="text-xs text-slate-500">Read-only: nothing is deployed or pushed.</span>
            </div>
          </section>
        ) : running ? (
          <GenerationProgress title="Assessing release readiness" generation={current.generation} estimate="1–4 minutes" />
        ) : (
          <>
            <section className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Commit</span>
                <span className="text-sm">
                  <span className="font-mono">{current.commit?.sha?.slice(0, 7)}</span>{" "}
                  <span className="text-slate-500">
                    {current.repository?.owner}/{current.repository?.name}
                  </span>
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Based on</span>
                <span className="text-sm">
                  <Link to={`/projects/${projectId}/development`} className="text-[#185fa5] no-underline hover:underline">
                    Review v{current.developmentVersion}
                  </Link>
                  {" · "}
                  <Link to={`/projects/${projectId}/testing`} className="text-[#185fa5] no-underline hover:underline">
                    Tests v{current.testingVersion}
                  </Link>
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Assessed</span>
                <span className="text-sm text-slate-700">{formatTime(current.generation?.finishedAt || current.createdAt)}</span>
              </div>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <button type="button" onClick={exportMarkdown} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                  <Download size={14} /> Export report
                </button>
                {historic ? (
                  <button type="button" onClick={() => setHistoric(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                    Back to current
                  </button>
                ) : (
                  <>
                    {isDraft && data?.approved ? (
                      <button type="button" onClick={() => act("discard", () => discardDeploymentDraft(projectId))} disabled={!!busy} className="rounded-lg px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-60">
                        Discard draft
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => act("assess", () => assessDeployment(projectId))}
                      disabled={!!busy}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      <RefreshCw size={14} /> Re-assess
                    </button>
                    {isDraft ? (
                      <button
                        type="button"
                        onClick={() => setApproving(true)}
                        disabled={!!busy || !current.readiness || current.stale || current.unchanged}
                        title={current.stale ? "The code review or tests changed: re-assess" : current.unchanged ? `No changes since v${current.basedOnVersion}` : "Sign off this release assessment. Maintenance then uses it."}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                      >
                        <CheckSquare size={14} /> Sign off v{latestApprovedVersion + 1}
                      </button>
                    ) : null}
                  </>
                )}
                {data?.history?.length > 1 ? (
                  <label className="flex items-center gap-1.5 text-xs text-slate-500">
                    <History size={13} />
                    <select
                      aria-label="Open an assessment version"
                      value={historic?.id || ""}
                      onChange={async (e) => {
                        const id = e.target.value;
                        if (!id || id === data?.draft?.id || id === data?.approved?.id) return setHistoric(null);
                        try {
                          setHistoric(await getDeploymentSet(projectId, id));
                        } catch (err) {
                          setError(apiErrorMessage(err, "Could not open that version."));
                        }
                      }}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
                    >
                      <option value="">Current</option>
                      {data.history.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.status === "approved" ? `v${h.version}` : h.status === "draft" ? "Draft" : "Discarded"}
                          {h.decision ? ` · ${DECISION[h.decision]?.label} ${h.score}` : ""} · {formatTime(h.approvedAt || h.createdAt)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
            </section>

            {approving ? (
              <section className={`flex flex-col gap-3 rounded-xl border px-5 py-4 text-sm ${noGo ? "border-red-300 bg-red-50" : "border-emerald-300 bg-emerald-50"}`} role="alertdialog" aria-label="Sign off release">
                {noGo ? (
                  <>
                    <p className="flex items-start gap-2 text-red-900">
                      <XCircle size={16} className="mt-0.5 shrink-0" />
                      This release is a <strong>NO-GO</strong> with {current.readiness.blockers.length} blocker(s). Signing off records that you accept these risks.
                    </p>
                    <label className="flex items-center gap-2 text-red-900">
                      <input id="accept-risks" type="checkbox" checked={acceptRisks} onChange={(e) => setAcceptRisks(e.target.checked)} className="h-4 w-4" />
                      I accept the risks of releasing with the blockers listed on the Readiness tab.
                    </label>
                    <label htmlFor="accept-reason" className="flex flex-col gap-1 text-red-900">
                      Reason (recorded with the sign-off)
                      <textarea id="accept-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="e.g. Demo release for evaluation only; blockers tracked for the next iteration." className="rounded-md border border-red-200 bg-white px-3 py-2 text-sm text-slate-800" />
                    </label>
                  </>
                ) : (
                  <p className="text-emerald-900">
                    Sign off this {DECISION[decision].label} assessment (score {current.readiness.score}/100). The Maintenance phase will use it.
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={!!busy || (noGo && (!acceptRisks || reason.trim().length < 10))}
                    onClick={async () => {
                      const ok = await act("approve", () => approveDeployment(projectId, noGo ? { acceptRisks, reason: reason.trim() } : {}));
                      if (ok) setApproving(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busy === "approve" ? <Loader2 size={14} className="animate-spin" /> : <CheckSquare size={14} />} Sign off
                  </button>
                  <button type="button" onClick={() => setApproving(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                    Cancel
                  </button>
                </div>
              </section>
            ) : null}

            {current.stale && !historic ? (
              <p className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
                <AlertTriangle size={15} className="shrink-0" /> The code review or tests were approved again after this assessment. Re-assess.
              </p>
            ) : null}
            {failedSteps.length && !historic ? (
              <p className="flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
                <XCircle size={15} className="shrink-0" /> {failedSteps.map((s) => `${s.label}: ${s.error}`).join(" · ")}
              </p>
            ) : null}
            {current.approval?.acceptedRisks ? (
              <p className="rounded-lg border border-red-200 bg-white px-4 py-2 text-sm text-red-800">
                Signed off as a NO-GO with accepted risks: “{current.approval.reason}”
              </p>
            ) : null}
            {!isDraft ? (
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <Lock size={12} /> {historic ? "Viewing an older assessment." : "Signed-off assessments are read-only. Re-assess to start a new draft."}
              </p>
            ) : null}

            <ActiveTab ctx={ctx} />
          </>
        )}
      </div>
    </div>
  );
};

export default DeploymentPhase;
