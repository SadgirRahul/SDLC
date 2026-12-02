import React, { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, X, XCircle } from "lucide-react";

const RULES = [
  [/quota|\b429\b|rate.?limit|RESOURCE_EXHAUSTED|too many requests/i, "The AI service has reached its usage limit. Wait a few minutes (or until tomorrow for a daily limit) and try again."],
  [/ECONNREFUSED|ENOTFOUND|ETIMEDOUT|Network Error|timed? ?out|socket hang up/i, "Could not reach the service. Check the connection and try again."],
  [/Bad credentials|\b401\b|\b403\b|Resource not accessible|permission/i, "Access was refused. Check the repository token and its permissions."],
  [/npm ERR|ERESOLVE|Cannot find module|ModuleNotFound|pip install|Traceback|exit code|exited with/i, "A command failed while running the project. Open the details to see what it printed."],
  [/not found|\b404\b/i, "Something that was expected could not be found. It may have been removed or renamed."],
  [/analysis service|ECONNRESET|Python/i, "The code-analysis service is not responding. Check that it is running."],
];

/** Turns a raw error into a one-line reason plus the original text (shown on demand). */
export function explainError(raw) {
  const text = String(raw || "").trim();
  if (!text) return { summary: "Something went wrong.", detail: "" };
  const firstLine = text.split(/\r?\n/).find((l) => l.trim()) || text;
  for (const [re, summary] of RULES) {
    if (re.test(text)) return { summary, detail: text };
  }
  if (text.length <= 160 && !/\n/.test(text)) return { summary: text, detail: "" };
  const cut = firstLine.length > 160 ? `${firstLine.slice(0, 157).trim()}…` : firstLine;
  return { summary: cut, detail: text };
}

const Details = ({ detail, tone }) => {
  const [open, setOpen] = useState(false);
  if (!detail) return null;
  return (
    <span className="block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={`inline-flex items-center gap-1 text-xs font-medium underline-offset-2 hover:underline ${tone}`}
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />} {open ? "Hide details" : "Show details"}
      </button>
      {open ? (
        <pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-md border border-red-200 bg-white/70 p-2 font-mono text-[11px] leading-4 text-slate-700">
          {detail}
        </pre>
      ) : null}
    </span>
  );
};

/** Full-width banner under the phase header, with a dismiss button. */
export const ErrorBanner = ({ message, onDismiss }) => {
  const { summary, detail } = explainError(message);
  return (
    <div className="flex items-start justify-between gap-3 border-b border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 sm:px-8" role="alert">
      <span className="flex items-start gap-2">
        <AlertTriangle size={16} className="mt-0.5 shrink-0" />
        <span>
          {summary}
          <Details detail={detail} tone="text-red-700" />
        </span>
      </span>
      {onDismiss ? (
        <button type="button" onClick={onDismiss} aria-label="Dismiss error" className="mt-0.5 shrink-0">
          <X size={14} />
        </button>
      ) : null}
    </div>
  );
};

/** Box for failed job steps: one line per step, raw text behind "Show details". */
export const FailedSteps = ({ steps, lead }) => {
  if (!steps?.length) return null;
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
      {lead ? (
        <p className="flex items-center gap-2 font-medium">
          <XCircle size={15} className="shrink-0" /> {lead}
        </p>
      ) : null}
      {steps.map((s, i) => {
        const { summary, detail } = explainError(s.error);
        return (
          <p key={s.key || i} className="flex items-start gap-2">
            {lead ? <span className="w-[15px] shrink-0" /> : <XCircle size={15} className="mt-0.5 shrink-0" />}
            <span>
              <strong className="font-semibold">{s.label}:</strong> {summary}
              <Details detail={detail} tone="text-red-700" />
            </span>
          </p>
        );
      })}
    </div>
  );
};
