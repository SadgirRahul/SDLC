import React, { useState } from "react";
import { Bot, Check, ChevronDown, ChevronRight, ExternalLink, Loader2, RotateCcw, ShieldAlert, Wrench, X } from "lucide-react";
import ReqChips from "../design/ReqChips";

export const SEVERITY_STYLE = {
  critical: "bg-red-600 text-white",
  high: "bg-red-100 text-red-800 border border-red-200",
  medium: "bg-amber-100 text-amber-800 border border-amber-200",
  low: "bg-slate-100 text-slate-700 border border-slate-200",
  info: "bg-slate-50 text-slate-500 border border-slate-200",
};

export const SourceBadge = ({ finding }) => {
  if (finding.source === "both") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700" title="Found by a static analysis tool and confirmed by the AI review">
        <ShieldAlert size={11} /> {finding.tool} + AI
      </span>
    );
  }
  if (finding.source === "ai") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700" title="Found by the AI review">
        <Bot size={11} /> AI review
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700" title="Found by a static analysis tool">
      <ShieldAlert size={11} /> {finding.tool}
    </span>
  );
};

const STATE_LABEL = { fixed: "Marked fixed", dismissed: "Not an issue" };

/**
 * One finding: severity, source, location (links to the exact line on GitHub), code, explanation,
 * suggested fix, linked requirements, and triage actions for drafts.
 */
const FindingCard = ({ finding, githubUrl, lookup, editable, onUpdate, defaultOpen = false }) => {
  const [open, setOpen] = useState(defaultOpen);
  const [dismissing, setDismissing] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const f = finding;
  const closed = f.state !== "open";

  const update = async (body) => {
    setBusy(true);
    setError("");
    try {
      await onUpdate(f.id, body);
      setDismissing(false);
    } catch (e) {
      setError(e?.response?.data?.error || e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className={`rounded-lg border bg-white ${closed ? "border-slate-200 opacity-70" : "border-slate-200 shadow-sm"}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full flex-wrap items-center gap-2 px-4 py-3 text-left"
        aria-expanded={open}
      >
        {open ? <ChevronDown size={15} className="text-slate-400" /> : <ChevronRight size={15} className="text-slate-400" />}
        <span className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ${SEVERITY_STYLE[f.severity]}`}>{f.severity}</span>
        <span className={`min-w-0 flex-1 text-sm font-medium ${closed ? "text-slate-500 line-through" : "text-slate-900"}`}>{f.title}</span>
        {closed ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{STATE_LABEL[f.state]}</span> : null}
        <SourceBadge finding={f} />
        <span className="font-mono text-xs text-slate-500">
          {f.file}
          {f.line ? `:${f.line}` : ""}
        </span>
      </button>

      {open ? (
        <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="capitalize">{f.category}</span>
            {f.ruleId && f.source !== "ai" ? <span className="font-mono">rule {f.ruleId}</span> : null}
            {f.cwe ? <span>{f.cwe}</span> : null}
            {githubUrl ? (
              <a href={githubUrl(f.file, f.line)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#185fa5] no-underline hover:underline">
                View on GitHub <ExternalLink size={11} />
              </a>
            ) : null}
            <ReqChips ids={f.requirementIds} lookup={lookup} />
          </div>

          {f.explanation ? <p className="leading-6 text-slate-700">{f.explanation}</p> : null}
          {f.message && f.message !== f.title && (!f.explanation || f.source !== "ai") ? (
            <p className="text-slate-600">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">{f.tool}: </span>
              {f.message}
            </p>
          ) : null}
          {f.snippet ? (
            <pre className="overflow-x-auto rounded-md bg-slate-900 p-3 font-mono text-xs leading-5 text-slate-100">{f.snippet}</pre>
          ) : null}

          {f.fix ? (
            <div className="flex flex-col gap-1.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Wrench size={12} /> Suggested fix
              </span>
              <div className="grid gap-2 lg:grid-cols-2">
                <pre className="overflow-x-auto rounded-md border border-red-200 bg-red-50 p-3 font-mono text-xs leading-5 text-red-900">
                  <span className="mb-1 block font-sans text-[10px] font-semibold uppercase text-red-500">Before</span>
                  {f.fix.before}
                </pre>
                <pre className="overflow-x-auto rounded-md border border-emerald-200 bg-emerald-50 p-3 font-mono text-xs leading-5 text-emerald-900">
                  <span className="mb-1 block font-sans text-[10px] font-semibold uppercase text-emerald-600">After</span>
                  {f.fix.after}
                </pre>
              </div>
            </div>
          ) : f.suggestion ? (
            <p className="text-slate-700">
              <span className="font-semibold">Suggestion: </span>
              {f.suggestion}
            </p>
          ) : null}

          {f.note ? <p className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">Note: {f.note}</p> : null}

          {editable ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              {f.state === "open" ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => update({ state: "fixed" })}
                    className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    <Check size={12} /> Mark fixed
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setDismissing((d) => !d)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <X size={12} /> Not an issue…
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => update({ state: "open" })}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RotateCcw size={12} /> Reopen
                </button>
              )}
              {busy ? <Loader2 size={14} className="animate-spin text-slate-400" /> : null}
              {dismissing ? (
                <div className="flex w-full flex-wrap items-center gap-2">
                  <label htmlFor={`reason-${f.id}`} className="sr-only">
                    Reason
                  </label>
                  <input
                    id={`reason-${f.id}`}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Why is this not an issue? (required)"
                    className="min-w-[240px] flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy || !reason.trim()}
                    onClick={() => update({ state: "dismissed", note: reason.trim() })}
                    className="rounded-md bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    Save
                  </button>
                </div>
              ) : null}
              {error ? <span className="text-xs text-red-600">{error}</span> : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
};

export default FindingCard;
