import React from "react";
import { AlertTriangle, Plus, Trash2, Wand2 } from "lucide-react";

const PRIORITIES = ["High", "Medium", "Low"];

/** Next free id for a prefix, never reusing deleted ids (keeps traceability stable). */
const nextId = (items, prefix) => {
  const max = items.reduce((m, r) => {
    const match = String(r.id || "").match(new RegExp(`^${prefix}-(\\d+)$`));
    return match ? Math.max(m, Number(match[1])) : m;
  }, 0);
  return `${prefix}-${max + 1}`;
};

const EditorSection = ({ title, prefix, items, accent, onChange }) => {
  const update = (index, patch) => onChange(items.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const remove = (index) => onChange(items.filter((_, i) => i !== index));
  const add = () =>
    onChange([
      ...items,
      { id: nextId(items, prefix), description: "", priority: "Medium", category: "General", subcategory: "General" },
    ]);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <span className="h-4 w-1 rounded-full" style={{ background: accent }} />
        <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
        <span className="rounded-full bg-slate-100 px-2 text-xs font-medium text-slate-600">{items.length}</span>
      </div>

      {items.length === 0 ? <p className="text-sm text-slate-400">None yet.</p> : null}

      {items.map((req, index) => {
        const ambiguous = req.ambiguity?.isAmbiguous;
        const descId = `req-desc-${req.id}-${index}`;
        return (
          <div key={`${req.id}-${index}`} className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor={descId} className="rounded bg-blue-50 px-2 py-0.5 font-mono text-xs font-medium text-blue-700">
                {req.id}
              </label>
              <select
                aria-label={`Priority for ${req.id}`}
                value={req.priority || "Medium"}
                onChange={(e) => update(index, { priority: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <input
                aria-label={`Category for ${req.id}`}
                value={req.category || ""}
                onChange={(e) => update(index, { category: e.target.value })}
                placeholder="Category"
                className="w-40 rounded-md border border-slate-300 px-2 py-1 text-xs"
              />
              <button
                type="button"
                onClick={() => remove(index)}
                className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-red-50 hover:text-red-600"
                title={`Delete ${req.id}`}
              >
                <Trash2 size={13} /> Delete
              </button>
            </div>

            <textarea
              id={descId}
              value={req.description || ""}
              onChange={(e) => update(index, { description: e.target.value })}
              rows={2}
              placeholder="The system shall …"
              className={`w-full resize-y rounded-md border px-3 py-2 text-sm leading-6 focus:outline-none focus:ring-2 focus:ring-[#185fa5]/20 ${
                req.description?.trim() ? "border-slate-300" : "border-amber-400"
              }`}
            />

            {ambiguous ? (
              <div className="flex flex-col gap-1.5 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 sm:flex-row sm:items-start">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span className="flex-1">
                  <strong>Vague wording:</strong> {req.ambiguity.ambiguousTerms?.join(", ")}. Suggested:{" "}
                  <em>{req.ambiguity.suggestedRewrite}</em>
                </span>
                <button
                  type="button"
                  onClick={() => update(index, { description: req.ambiguity.suggestedRewrite })}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-300 bg-white px-2 py-1 font-semibold text-amber-800 hover:bg-amber-100"
                >
                  <Wand2 size={12} /> Use suggestion
                </button>
              </div>
            ) : null}
          </div>
        );
      })}

      <button
        type="button"
        onClick={add}
        className="inline-flex items-center gap-1.5 self-start rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm font-medium text-slate-600 hover:border-[#185fa5] hover:text-[#185fa5]"
      >
        <Plus size={15} /> Add {prefix === "FR" ? "functional" : "non-functional"} requirement
      </button>
    </section>
  );
};

/**
 * Inline editor for a draft requirement set. Every change is reported upward
 * immediately; the parent debounces and auto-saves.
 */
const RequirementsEditor = ({ requirements, onChange }) => {
  const fr = requirements?.functional_requirements || [];
  const nfr = requirements?.non_functional_requirements || [];

  return (
    <div className="flex flex-col gap-8">
      <p className="text-sm text-slate-500">
        Changes save automatically. Quality checks and duplicate detection rerun after each save. Deleted IDs are not reused,
        so later phases can keep referring to them.
      </p>
      <EditorSection
        title="Functional Requirements"
        prefix="FR"
        items={fr}
        accent="#1a73e8"
        onChange={(next) => onChange({ ...requirements, functional_requirements: next })}
      />
      <EditorSection
        title="Non-Functional Requirements"
        prefix="NFR"
        items={nfr}
        accent="#7b1fa2"
        onChange={(next) => onChange({ ...requirements, non_functional_requirements: next })}
      />
    </div>
  );
};

export default RequirementsEditor;
