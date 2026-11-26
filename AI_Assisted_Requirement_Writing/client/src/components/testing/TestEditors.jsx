import React, { useEffect, useId, useMemo, useState } from "react";
import { AlertTriangle, Check, Loader2, RotateCcw, Save, Sparkles, Trash2, X } from "lucide-react";

const errText = (e) => e?.response?.data?.error || e?.message || "Something went wrong";

// ─── line diff ─────────────────────────────────────────────────────────
/** Line-level diff (LCS). Returns [{ type: "same" | "add" | "del", text }]. */
const diffLines = (a, b) => {
  const x = a.split("\n");
  const y = b.split("\n");
  if (x.length * y.length > 4_000_000) return [...x.map((t) => ({ type: "del", text: t })), ...y.map((t) => ({ type: "add", text: t }))];
  const dp = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) {
      out.push({ type: "same", text: x[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ type: "del", text: x[i++] });
    else out.push({ type: "add", text: y[j++] });
  }
  while (i < x.length) out.push({ type: "del", text: x[i++] });
  while (j < y.length) out.push({ type: "add", text: y[j++] });
  return out;
};

/** Changed lines with 2 lines of context; long unchanged stretches are folded. */
const LineDiff = ({ before, after }) => {
  const rows = useMemo(() => {
    const d = diffLines(before, after);
    const keep = d.map((r, k) => r.type !== "same" || d.slice(Math.max(0, k - 2), k + 3).some((n) => n.type !== "same"));
    const out = [];
    let folded = 0;
    d.forEach((r, k) => {
      if (keep[k]) {
        if (folded) out.push({ type: "fold", text: `… ${folded} unchanged line(s)` });
        folded = 0;
        out.push(r);
      } else folded++;
    });
    if (folded) out.push({ type: "fold", text: `… ${folded} unchanged line(s)` });
    return out;
  }, [before, after]);
  const added = rows.filter((r) => r.type === "add").length;
  const removed = rows.filter((r) => r.type === "del").length;
  return (
    <div className="overflow-hidden rounded-md border border-slate-200">
      <p className="border-b border-slate-200 bg-slate-50 px-3 py-1 text-[11px] text-slate-500">
        <span className="font-semibold text-emerald-700">+{added}</span> <span className="font-semibold text-red-700">−{removed}</span> lines
      </p>
      <pre className="max-h-[420px] overflow-auto bg-white py-1 font-mono text-[11.5px] leading-5">
        {rows.map((r, k) => (
          <div
            key={k}
            className={
              r.type === "add"
                ? "bg-emerald-50 px-3 text-emerald-900"
                : r.type === "del"
                  ? "bg-red-50 px-3 text-red-900 line-through decoration-red-300"
                  : r.type === "fold"
                    ? "bg-slate-50 px-3 italic text-slate-400"
                    : "px-3 text-slate-600"
            }
          >
            {r.type === "add" ? "+ " : r.type === "del" ? "− " : r.type === "fold" ? "" : "  "}
            {r.text || " "}
          </div>
        ))}
      </pre>
    </div>
  );
};

// ─── hand editor ───────────────────────────────────────────────────────
export const CodeEditor = ({ file, onSave, onClose }) => {
  const [text, setText] = useState(file.content);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useId();
  const dirty = text !== file.content;
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await onSave(text);
      onClose();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-xs font-medium text-slate-500">
        Edit the test code. Saving checks syntax, imports and routes against the reviewed commit (nothing is run here).
      </label>
      <textarea
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Tab") {
            e.preventDefault();
            const el = e.currentTarget;
            const { selectionStart: s, selectionEnd: t } = el;
            setText(text.slice(0, s) + "  " + text.slice(t));
            requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2));
          }
        }}
        spellCheck={false}
        rows={Math.min(28, Math.max(12, text.split("\n").length + 1))}
        className="w-full resize-y rounded-md border border-slate-300 bg-slate-900 p-3 font-mono text-xs leading-5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#185fa5]/40"
      />
      {error ? (
        <p className="flex items-start gap-1.5 text-xs text-red-700" role="alert">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {error}
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        <button type="button" onClick={save} disabled={!dirty || busy} className="inline-flex items-center gap-1.5 rounded-md bg-[#185fa5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0f4d89] disabled:opacity-50">
          {busy ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />} {busy ? "Checking…" : "Save file"}
        </button>
        <button type="button" onClick={onClose} disabled={busy} className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50">
          Cancel
        </button>
        <span className="text-[11px] text-slate-500">After saving, run the tests on GitHub again to get new results.</span>
      </div>
    </div>
  );
};

// ─── AI fix ────────────────────────────────────────────────────────────
export const AiFixPanel = ({ file, failures, initialInstruction = "", onPropose, onAccept, onClose }) => {
  const [instruction, setInstruction] = useState(initialInstruction);
  const [proposal, setProposal] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const id = useId();
  useEffect(() => setInstruction(initialInstruction), [initialInstruction]);
  const run = async (name, fn) => {
    setBusy(name);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-violet-200 bg-violet-50/60 p-3">
      <div className="flex items-center gap-2">
        <Sparkles size={14} className="text-violet-600" />
        <label htmlFor={id} className="text-xs font-semibold text-violet-900">
          Fix this file with AI
        </label>
        <span className="text-[11px] text-violet-700">
          {failures ? `${failures} failing test(s) and their AI triage are sent along.` : "No failures recorded for this file."}
        </span>
        <button type="button" onClick={onClose} className="ml-auto rounded p-1 text-violet-500 hover:bg-violet-100" aria-label="Close AI fix">
          <X size={14} />
        </button>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <textarea
          id={id}
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          rows={2}
          maxLength={1000}
          placeholder="Optional: what to change. Leave empty to fix the tests that fail because of a problem in the test."
          className="min-w-0 flex-1 resize-y rounded-md border border-violet-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300"
        />
        <button
          type="button"
          onClick={() => run("propose", async () => setProposal(await onPropose(instruction.trim())))}
          disabled={!!busy}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-md bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
        >
          {busy === "propose" ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
          {proposal ? "Propose again" : "Propose fix"}
        </button>
      </div>
      {busy === "propose" ? <p className="text-xs text-violet-700">Reading the failures and the code under test… free models can take up to a minute.</p> : null}
      {error ? (
        <p className="flex items-start gap-1.5 text-xs text-red-700" role="alert">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {error}
        </p>
      ) : null}
      {proposal ? (
        <div className="flex flex-col gap-3 rounded-lg border border-violet-200 bg-white p-3">
          {proposal.changes?.length ? (
            <ul className="flex flex-col gap-1 text-sm text-slate-700">
              {proposal.changes.map((c, k) => (
                <li key={k} className="flex gap-2">
                  <Check size={14} className="mt-0.5 shrink-0 text-emerald-600" /> {c}
                </li>
              ))}
            </ul>
          ) : null}
          {proposal.problems?.length ? (
            <div className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <p className="font-semibold">The checks still find problems in this version:</p>
              <ul className="mt-1 list-disc pl-4">
                {proposal.problems.map((p, k) => (
                  <li key={k}>{p}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <Check size={13} /> Passes the checks (syntax, imports, routes, no mocking of the code under test).
            </p>
          )}
          <LineDiff before={proposal.before} after={proposal.after} />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                run("accept", async () => {
                  await onAccept(proposal.after, instruction.trim());
                  onClose();
                })
              }
              disabled={!!busy}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy === "accept" ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Accept fix
            </button>
            <button type="button" onClick={() => setProposal(null)} disabled={!!busy} className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50">
              <RotateCcw size={12} /> Discard
            </button>
            <span className="text-[11px] text-slate-500">Nothing is saved until you accept. Then run the tests on GitHub again.</span>
          </div>
        </div>
      ) : null}
    </div>
  );
};

// ─── test case form ────────────────────────────────────────────────────
const TYPES = ["functional", "negative", "security", "performance", "usability", "reliability"];

export const nextCaseId = (cases) => `TC-${cases.reduce((m, c) => Math.max(m, Number(String(c.id).match(/^TC-(\d+)$/)?.[1] || 0)), 0) + 1}`;

export const CaseEditor = ({ initial, reqIds, onSave, onDelete, onClose }) => {
  const [c, setC] = useState(() => ({ ...initial, requirementIds: [...(initial.requirementIds || [])] }));
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const set = (k) => (e) => setC((prev) => ({ ...prev, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));
  const input = "w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm focus:border-[#185fa5] focus:outline-none focus:ring-2 focus:ring-[#185fa5]/20";
  const run = async (name, fn) => {
    setBusy(name);
    setError("");
    try {
      await fn();
      onClose();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy("");
    }
  };
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);
  const field = (label, node) => (
    <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
      {label}
      {node}
    </label>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:p-10" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <section role="dialog" aria-modal="true" aria-label={`Edit ${c.id}`} className="w-full max-w-2xl rounded-xl bg-white shadow-2xl">
        <header className="flex items-center gap-2 border-b border-slate-200 px-5 py-3">
          <h2 className="text-base font-semibold text-slate-900">
            {initial.title ? "Edit" : "New"} test case <span className="font-mono text-slate-500">{c.id}</span>
          </h2>
          <button type="button" onClick={onClose} className="ml-auto rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
            <X size={16} />
          </button>
        </header>
        <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto px-5 py-4">
          {field("Title", <input className={input} value={c.title || ""} onChange={set("title")} placeholder="e.g. Login fails with a wrong password" />)}
          <div className="grid gap-3 sm:grid-cols-3">
            {field(
              "Type",
              <select className={input} value={c.type || "functional"} onChange={set("type")}>
                {TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            )}
            {field(
              "Priority",
              <select className={input} value={c.priority || "medium"} onChange={set("priority")}>
                {["high", "medium", "low"].map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            )}
            <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700">
              <input type="checkbox" className="h-4 w-4 accent-[#185fa5]" checked={!!c.automatable} onChange={set("automatable")} /> Automatable
            </label>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-slate-500">Verifies requirements</span>
            <div className="flex flex-wrap gap-1">
              {reqIds.map((id) => {
                const on = c.requirementIds.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setC((p) => ({ ...p, requirementIds: on ? p.requirementIds.filter((x) => x !== id) : [...p.requirementIds, id] }))}
                    className={`rounded-full border px-2 py-0.5 font-mono text-[11px] ${on ? "border-[#185fa5] bg-[#185fa5] text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
                  >
                    {id}
                  </button>
                );
              })}
            </div>
          </div>
          {field("Preconditions (optional)", <input className={input} value={c.preconditions || ""} onChange={set("preconditions")} />)}
          {field("Given", <textarea rows={2} className={input} value={c.given || ""} onChange={set("given")} />)}
          {field("When", <textarea rows={2} className={input} value={c.when || ""} onChange={set("when")} />)}
          {field("Then", <textarea rows={2} className={input} value={c.then || ""} onChange={set("then")} />)}
        </div>
        <footer className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-5 py-3">
          {onDelete ? (
            <button type="button" onClick={() => run("delete", onDelete)} disabled={!!busy} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50">
              {busy === "delete" ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />} Delete case
            </button>
          ) : null}
          {error ? (
            <p className="flex min-w-0 flex-1 items-start gap-1.5 text-xs text-red-700" role="alert">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {error}
            </p>
          ) : (
            <span className="flex-1" />
          )}
          <button type="button" onClick={onClose} disabled={!!busy} className="rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50">
            Cancel
          </button>
          <button type="button" onClick={() => run("save", () => onSave(c))} disabled={!!busy} className="inline-flex items-center gap-1.5 rounded-md bg-[#185fa5] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#0f4d89] disabled:opacity-50">
            {busy === "save" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save case
          </button>
        </footer>
      </section>
    </div>
  );
};
