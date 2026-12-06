import React, { useEffect, useId, useState } from "react";
import { AlertTriangle, Check, Lightbulb, X } from "lucide-react";

/** Other requirement IDs merged into this one (duplicate merge). */
const mergedIds = (r) => (r.mergedFrom || []).filter((id) => id && id !== r.id);

const PRIORITY = {
  High: { edge: "border-l-red-500", badge: "bg-red-50 text-red-700 ring-red-200" },
  Medium: { edge: "border-l-amber-400", badge: "bg-amber-50 text-amber-700 ring-amber-200" },
  Low: { edge: "border-l-slate-400", badge: "bg-slate-100 text-slate-600 ring-slate-200" },
};
const priorityStyle = (p) => PRIORITY[p] || PRIORITY.Low;

const CHECKS = [
  { key: "testable", short: "T", label: "Testable", yes: "A tester can verify it as written.", no: "Add a concrete action or a measurable criterion (number, time, %, standard)." },
  { key: "specific", short: "S", label: "Specific", yes: "States one concrete obligation.", no: "Remove vague quantities (appropriate, some, etc.) and name the exact behaviour." },
  { key: "unambiguous", short: "C", label: "Clear", yes: "No vague wording.", no: "Replace vague words (fast, secure, user-friendly) or pin them down with a measurable criterion." },
];

/** T / S / C marks: green when the check passes, amber when it fails. */
export const CheckMarks = ({ signals }) =>
  signals ? (
    <span className="flex gap-1">
      {CHECKS.map((c) => {
        const ok = !!signals[c.key];
        return (
          <span
            key={c.key}
            title={`${c.label}: ${ok ? "yes" : "no"}`}
            className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${ok ? "bg-emerald-50 text-emerald-700" : "bg-amber-100 text-amber-800"}`}
          >
            {c.short}
          </span>
        );
      })}
    </span>
  ) : null;

const Card = ({ req, needsReview, onOpen }) => {
  const p = priorityStyle(req.priority);
  return (
    <button
      type="button"
      onClick={() => onOpen(req)}
      className={`group flex h-full flex-col gap-2 rounded-xl border border-l-4 bg-white p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#185fa5] ${p.edge} ${
        needsReview ? "border-amber-300" : "border-slate-200"
      }`}
      aria-label={`${req.id}: ${req.description}`}
    >
      <span className="flex items-center gap-2">
        <span className="font-mono text-sm font-bold text-[#185fa5]">{req.id}</span>
        <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ring-1 ${p.badge}`}>{req.priority || "—"}</span>
        {needsReview ? (
          <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-amber-700" title="Fails a quality check">
            <AlertTriangle size={12} /> Review
          </span>
        ) : null}
      </span>
      <span className="line-clamp-3 text-sm leading-5 text-slate-700">{req.description}</span>
      {mergedIds(req).length ? (
        <span className="self-start rounded bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-700" title="Duplicate requirements merged into this one; their IDs are kept retired so earlier links stay valid">
          Includes merged {mergedIds(req).join(", ")}
        </span>
      ) : null}
      <span className="mt-auto flex items-center gap-2 pt-1">
        <span className="truncate rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{req.category || "General"}</span>
        <span className="ml-auto">
          <CheckMarks signals={req.qualitySignals} />
        </span>
      </span>
    </button>
  );
};

const Details = ({ req, reasons, onClose }) => {
  const titleId = useId();
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const p = priorityStyle(req.priority);
  const sub = req.subcategory && req.subcategory !== req.category ? req.subcategory : null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:p-10" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby={titleId} className={`w-full max-w-xl rounded-xl border-l-4 bg-white shadow-2xl ${p.edge}`}>
        <header className="flex items-center gap-2 border-b border-slate-100 px-5 py-3">
          <h2 id={titleId} className="font-mono text-base font-bold text-[#185fa5]">
            {req.id}
          </h2>
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ring-1 ${p.badge}`}>{req.priority}</span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{req.category || "General"}</span>
          {sub ? <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">{sub}</span> : null}
          <button type="button" onClick={onClose} className="ml-auto rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
            <X size={16} />
          </button>
        </header>
        <div className="flex flex-col gap-4 px-5 py-4">
          <p className="text-[15px] leading-7 text-slate-800">{req.description}</p>

          {req.qualitySignals ? (
            <div className="flex flex-col gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Quality checks</p>
              {CHECKS.map((c) => {
                const ok = !!req.qualitySignals[c.key];
                return (
                  <div key={c.key} className="flex items-start gap-2 text-sm">
                    <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${ok ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                      {ok ? <Check size={12} /> : <AlertTriangle size={11} />}
                    </span>
                    <span>
                      <span className="font-medium text-slate-800">{c.label}.</span>{" "}
                      <span className="text-slate-600">{ok ? c.yes : c.no}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null}

          {req.ambiguity?.isAmbiguous && req.ambiguity.suggestedRewrite ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
              <p className="flex items-center gap-1.5 font-semibold text-amber-900">
                <Lightbulb size={14} /> Suggested measurable rewrite
              </p>
              <p className="mt-1 text-amber-900">{req.ambiguity.suggestedRewrite}</p>
              <p className="mt-1 text-xs text-amber-700">{req.ambiguity.reason}</p>
            </div>
          ) : null}

          {reasons.length && !req.ambiguity?.isAmbiguous ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Needs review: {reasons.join("; ")}. Fix it in the Edit tab.</p>
          ) : null}
        </div>
      </section>
    </div>
  );
};

/**
 * Functional / non-functional requirements as a card grid, one group at a time.
 * Clicking a card opens its full text, quality checks and suggested rewrite.
 */
const RequirementCards = ({ functional, nonFunctional, reviewReasons }) => {
  const [tab, setTab] = useState(functional.length || !nonFunctional.length ? "functional" : "nonFunctional");
  const [open, setOpen] = useState(null);
  const items = tab === "functional" ? functional : nonFunctional;

  // If filtering empties the current tab but not the other, switch so results stay visible.
  useEffect(() => {
    if (!items.length) {
      if (tab === "functional" && nonFunctional.length) setTab("nonFunctional");
      else if (tab === "nonFunctional" && functional.length) setTab("functional");
    }
  }, [items.length, functional.length, nonFunctional.length, tab]);

  const tabs = [
    ["functional", "Functional", functional.length, "bg-[#185fa5]"],
    ["nonFunctional", "Non-functional", nonFunctional.length, "bg-violet-600"],
  ];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-1" role="tablist" aria-label="Requirement type">
          {tabs.map(([key, label, count, tone]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-semibold transition ${
                tab === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {label}
              <span className={`rounded-full px-1.5 text-[11px] font-bold text-white ${tab === key ? tone : "bg-slate-400"}`}>{count}</span>
            </button>
          ))}
        </div>
        <span className="ml-auto hidden items-center gap-1.5 text-[11px] text-slate-500 sm:flex">
          <CheckMarks signals={{ testable: true, specific: true, unambiguous: true }} /> testable · specific · clear
        </span>
      </div>

      {items.some((r) => mergedIds(r).length) ? (
        <p className="text-xs text-slate-500">
          {items
            .filter((r) => mergedIds(r).length)
            .map((r) => `${mergedIds(r).join(", ")} merged into ${r.id}`)
            .join(" · ")}
          . Merged IDs are not reused, so design, code and test links stay correct.
        </p>
      ) : null}
      {items.length ? (
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(270px,1fr))]" role="tabpanel">
          {items.map((r) => (
            <Card key={r.id} req={r} needsReview={reviewReasons(r).length > 0} onOpen={setOpen} />
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">No requirements match the current filters.</p>
      )}

      {open ? <Details req={open} reasons={reviewReasons(open)} onClose={() => setOpen(null)} /> : null}
    </div>
  );
};

export default RequirementCards;
