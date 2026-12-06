import React, { useId, useState } from "react";
import { AlertTriangle, ArrowRight, Check, Loader2, RotateCcw, Sparkles, X } from "lucide-react";

const EXAMPLES = {
  architecture: ["Add a Redis cache between the API and the database", "Add a payment gateway as an external service"],
  er: ["Add a Review entity linked to User and Product", "Add a phone number field to User"],
  class: ["Add a PaymentService class that OrderService depends on", "Add a validate() method to every controller"],
  useCase: ["Add an Admin actor who can manage products", "Add a 'Reset password' use case"],
  activity: ["Validate the coupon code before payment", "Add a retry when payment fails"],
  dfd0: ["Add a Payment Provider external entity"],
  dfd1: ["Add a separate process for notifications"],
  deployment: ["Run the database on a managed cloud service", "Put a CDN in front of the web client"],
  sequences: ["Add an error path when the payment fails", "Check stock before creating the order"],
};

/**
 * "Ask AI to change this diagram": instruction → AI proposal (before/after, coverage change) → accept or discard.
 * The AI edits the design data the diagram is drawn from, so tables, coverage and the schema follow.
 */
const AiEditPanel = ({ diagramKey, onPropose, onAccept, onClose, Preview }) => {
  const [instruction, setInstruction] = useState("");
  const [proposal, setProposal] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const inputId = useId();

  const run = async (name, fn) => {
    setBusy(name);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e?.response?.data?.error || e?.message || "Something went wrong");
    } finally {
      setBusy("");
    }
  };

  const propose = () => run("propose", async () => setProposal(await onPropose(instruction.trim())));
  const accept = () =>
    run("accept", async () => {
      await onAccept(proposal);
      onClose();
    });

  const cov = proposal?.coverage;
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-violet-200 bg-violet-50/60 p-3">
      <div className="flex items-center gap-2">
        <Sparkles size={14} className="text-violet-600" />
        <label htmlFor={inputId} className="text-xs font-semibold text-violet-900">
          Describe the change you want
        </label>
        <button type="button" onClick={onClose} className="ml-auto rounded p-1 text-violet-500 hover:bg-violet-100" aria-label="Close AI edit">
          <X size={14} />
        </button>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <textarea
          id={inputId}
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && instruction.trim().length >= 4) propose();
          }}
          rows={2}
          maxLength={1000}
          placeholder={EXAMPLES[diagramKey]?.[0] ? `e.g. ${EXAMPLES[diagramKey][0]}` : "e.g. add a component…"}
          className="min-w-0 flex-1 resize-y rounded-md border border-violet-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-300"
        />
        <button
          type="button"
          onClick={propose}
          disabled={instruction.trim().length < 4 || !!busy}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-md bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
        >
          {busy === "propose" ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
          {proposal ? "Propose again" : "Propose change"}
        </button>
      </div>
      {!proposal && !busy ? (
        <div className="flex flex-wrap gap-1.5">
          {(EXAMPLES[diagramKey] || []).map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setInstruction(ex)}
              className="rounded-full border border-violet-200 bg-white px-2.5 py-0.5 text-[11px] text-violet-700 hover:bg-violet-100"
            >
              {ex}
            </button>
          ))}
        </div>
      ) : null}
      {busy === "propose" ? (
        <p className="text-xs text-violet-700">The AI is reworking the design. Free models can take up to a minute.</p>
      ) : null}
      {error ? (
        <p className="flex items-start gap-1.5 text-xs text-red-700" role="alert">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {error}
        </p>
      ) : null}

      {proposal ? (
        <div className="flex flex-col gap-3 rounded-lg border border-violet-200 bg-white p-3">
          <div className="flex flex-wrap items-start gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Proposed changes to {proposal.targetLabel.toLowerCase()}</p>
              <ul className="mt-1 flex flex-col gap-1 text-sm text-slate-700">
                {proposal.changes.map((c, i) => (
                  <li key={i} className="flex gap-2">
                    <Check size={14} className="mt-0.5 shrink-0 text-emerald-600" /> {c}
                  </li>
                ))}
              </ul>
            </div>
            {cov ? (
              <div className="flex flex-col items-end gap-1 text-xs">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Requirement coverage</span>
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                  <span className="text-slate-500">{cov.before}%</span>
                  <ArrowRight size={13} className="text-slate-400" />
                  <span className={cov.after > cov.before ? "text-emerald-600" : cov.after < cov.before ? "text-red-600" : "text-slate-700"}>{cov.after}%</span>
                </span>
                {cov.gained.length ? <span className="text-emerald-700">Now covers {cov.gained.join(", ")}</span> : null}
                {cov.lost.length ? <span className="text-red-600">No longer covers {cov.lost.join(", ")}</span> : null}
              </div>
            ) : null}
          </div>
          {proposal.newWarnings?.length ? (
            <ul className="flex flex-col gap-1 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {proposal.newWarnings.map((w) => (
                <li key={w} className="flex gap-1.5">
                  <AlertTriangle size={12} className="mt-0.5 shrink-0" /> {w}
                </li>
              ))}
            </ul>
          ) : null}
          {proposal.replacesManualCode ? (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
              This diagram has hand-written Mermaid code. Accepting redraws it from the design and replaces that code.
            </p>
          ) : null}
          <div className="grid gap-3 lg:grid-cols-2">
            {[
              ["Before", proposal.before],
              ["After", proposal.after],
            ].map(([label, code]) => (
              <div key={label} className={`min-w-0 rounded-lg border p-2 ${label === "After" ? "border-violet-300" : "border-slate-200"}`}>
                <p className={`mb-1 text-xs font-semibold ${label === "After" ? "text-violet-700" : "text-slate-500"}`}>{label}</p>
                {code ? <Preview code={code} fit /> : <p className="p-4 text-xs text-slate-400">No diagram</p>}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={accept}
              disabled={!!busy}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy === "accept" ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Accept change
            </button>
            <button
              type="button"
              onClick={() => setProposal(null)}
              disabled={!!busy}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              <RotateCcw size={12} /> Discard
            </button>
            <span className="text-[11px] text-slate-500">Nothing is saved until you accept.</span>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default AiEditPanel;
