import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Plus, Search, Trash2, Wand2 } from "lucide-react";
import { CheckMarks } from "./RequirementCards";
import { reviewReasons } from "./RequirementsOutput";

const PRIORITIES = ["High", "Medium", "Low"];
const EDGE = { High: "border-l-red-500", Medium: "border-l-amber-400", Low: "border-l-slate-400" };

/** Next free id for a prefix, never reusing deleted ids (keeps traceability stable). */
const nextId = (items, prefix) => {
  const max = items.reduce((m, r) => {
    const match = String(r.id || "").match(new RegExp(`^${prefix}-(\\d+)$`));
    return match ? Math.max(m, Number(match[1])) : m;
  }, 0);
  return `${prefix}-${max + 1}`;
};

/** Textarea that grows with its content, so cards never need an inner scrollbar. */
const AutoTextarea = ({ value, autoFocus, ...props }) => {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  return <textarea ref={ref} value={value} rows={3} {...props} />;
};

const EditCard = ({ req, onUpdate, onRemove, isNew }) => {
  const reasons = reviewReasons(req);
  const ambiguous = req.ambiguity?.isAmbiguous;
  const empty = !req.description?.trim();
  const descId = `req-desc-${req.id}`;
  return (
    <div
      className={`flex flex-col gap-2 rounded-xl border border-l-4 bg-white p-3 shadow-sm transition focus-within:shadow-md focus-within:ring-2 focus-within:ring-[#185fa5]/20 ${
        EDGE[req.priority] || EDGE.Low
      } ${empty || reasons.length ? "border-amber-300" : "border-slate-200"}`}
    >
      <div className="flex items-center gap-1.5">
        <label htmlFor={descId} className="font-mono text-sm font-bold text-[#185fa5]">
          {req.id}
        </label>
        <select
          aria-label={`Priority for ${req.id}`}
          value={req.priority || "Medium"}
          onChange={(e) => onUpdate({ priority: e.target.value })}
          className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-slate-700 focus:border-[#185fa5] focus:outline-none"
        >
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <span className="ml-auto">
          <CheckMarks signals={req.qualitySignals} />
        </span>
        <button
          type="button"
          onClick={onRemove}
          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
          title={`Delete ${req.id}`}
          aria-label={`Delete ${req.id}`}
        >
          <Trash2 size={14} />
        </button>
      </div>

      <AutoTextarea
        id={descId}
        autoFocus={isNew}
        value={req.description || ""}
        onChange={(e) => onUpdate({ description: e.target.value })}
        placeholder="The system shall …"
        className={`w-full resize-none overflow-hidden rounded-md border px-2.5 py-2 text-sm leading-6 text-slate-800 focus:border-[#185fa5] focus:outline-none ${
          empty ? "border-amber-400 bg-amber-50/40" : "border-slate-200"
        }`}
      />

      <input
        aria-label={`Category for ${req.id}`}
        value={req.category || ""}
        onChange={(e) => onUpdate({ category: e.target.value })}
        placeholder="Category"
        className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 focus:border-[#185fa5] focus:bg-white focus:outline-none"
      />

      {ambiguous && req.ambiguity.suggestedRewrite ? (
        <div className="flex flex-col gap-1.5 rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-800">
          <span>
            <AlertTriangle size={12} className="mr-1 inline" />
            <strong>Vague:</strong> {req.ambiguity.ambiguousTerms?.join(", ")}. Try: <em>{req.ambiguity.suggestedRewrite}</em>
          </span>
          <button
            type="button"
            onClick={() => onUpdate({ description: req.ambiguity.suggestedRewrite })}
            className="inline-flex items-center gap-1 self-start rounded border border-amber-300 bg-white px-2 py-0.5 font-semibold text-amber-800 hover:bg-amber-100"
          >
            <Wand2 size={12} /> Use suggestion
          </button>
        </div>
      ) : reasons.length ? (
        <p className="text-[11px] text-amber-700">Needs review: {reasons.join("; ")}</p>
      ) : null}
    </div>
  );
};

/**
 * Inline editor for a draft requirement set, as editable cards grouped by type. Every change is
 * reported upward immediately; the parent debounces and auto-saves, and the server re-scores quality.
 */
const RequirementsEditor = ({ requirements, onChange }) => {
  const fr = requirements?.functional_requirements || [];
  const nfr = requirements?.non_functional_requirements || [];
  const [tab, setTab] = useState("functional");
  const [query, setQuery] = useState("");
  const [newId, setNewId] = useState(null);

  const isFr = tab === "functional";
  const items = isFr ? fr : nfr;
  const key = isFr ? "functional_requirements" : "non_functional_requirements";
  const prefix = isFr ? "FR" : "NFR";
  const setItems = (next) => onChange({ ...requirements, [key]: next });

  const q = query.trim().toLowerCase();
  const visible = items.map((r, index) => ({ r, index })).filter(({ r }) => !q || `${r.id} ${r.description} ${r.category}`.toLowerCase().includes(q));

  const add = () => {
    const id = nextId(items, prefix);
    setQuery("");
    setNewId(id);
    setItems([...items, { id, description: "", priority: "Medium", category: "General", subcategory: "General" }]);
  };

  const tabs = [
    ["functional", "Functional", fr.length, "bg-[#185fa5]"],
    ["nonFunctional", "Non-functional", nfr.length, "bg-violet-600"],
  ];

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-slate-500">
        Changes save automatically; quality checks (T / S / C) and duplicate detection rerun after each save. Deleted IDs are never
        reused, so later phases can keep referring to them.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-1" role="tablist" aria-label="Requirement type">
          {tabs.map(([k, label, count, tone]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-semibold transition ${
                tab === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {label}
              <span className={`rounded-full px-1.5 text-[11px] font-bold text-white ${tab === k ? tone : "bg-slate-400"}`}>{count}</span>
            </button>
          ))}
        </div>
        <label className="relative ml-auto min-w-[180px] flex-1 sm:max-w-xs">
          <span className="sr-only">Find a requirement</span>
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find ID or text…"
            className="w-full rounded-md border border-slate-300 py-1.5 pl-8 pr-2 text-sm focus:border-[#185fa5] focus:outline-none focus:ring-2 focus:ring-[#185fa5]/20"
          />
        </label>
      </div>

      <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(290px,1fr))]" role="tabpanel">
        {visible.map(({ r, index }) => (
          <EditCard
            key={r.id}
            req={r}
            isNew={r.id === newId}
            onUpdate={(patch) => setItems(items.map((x, i) => (i === index ? { ...x, ...patch } : x)))}
            onRemove={() => setItems(items.filter((_, i) => i !== index))}
          />
        ))}
        {!q ? (
          <button
            type="button"
            onClick={add}
            className="flex min-h-[150px] flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 text-sm font-medium text-slate-500 transition hover:border-[#185fa5] hover:bg-[#185fa5]/5 hover:text-[#185fa5]"
          >
            <Plus size={20} /> Add {isFr ? "functional" : "non-functional"} requirement
            <span className="font-mono text-xs text-slate-400">{nextId(items, prefix)}</span>
          </button>
        ) : null}
      </div>
      {q && !visible.length ? <p className="text-center text-sm text-slate-500">No requirement matches “{query}”.</p> : null}
    </div>
  );
};

export default RequirementsEditor;
