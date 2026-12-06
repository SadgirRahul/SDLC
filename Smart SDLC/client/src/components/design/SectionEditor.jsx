import React, { useEffect, useId, useState } from "react";
import { AlertTriangle, Loader2, Plus, Save, Trash2, X } from "lucide-react";

/*
 * Form editor for the structured design. Each section is described by a small spec
 * (fields, lists, selects); one generic form renders all of them. The server validates
 * the result with the same schemas the AI output goes through.
 */

const COMPONENT_TYPES = ["client", "gateway", "service", "database", "cache", "queue", "storage", "external", "infrastructure"];
const FIELD_TYPES = ["string", "text", "int", "decimal", "boolean", "date", "datetime", "uuid", "json", "enum", "objectid"];
const VIS = ["+", "-", "#"];

const ids = (root, path, key) => (path(root) || []).map((x) => x?.[key]).filter(Boolean);

/** Section specs. `options` may be a function of the whole value (for references between lists). */
export const SECTION_FORMS = {
  architecture: {
    title: "Architecture",
    hint: "Components and connections redraw the architecture and deployment diagrams.",
    fields: [
      { key: "style", label: "Architecture style" },
      { key: "summary", label: "Summary", type: "textarea", wide: true },
      {
        key: "components",
        label: "Components",
        type: "list",
        item: "component",
        title: (c) => c.name || c.id,
        empty: { id: "", name: "", type: "service", technology: "", description: "", covers: [] },
        fields: [
          { key: "id", label: "ID", placeholder: "e.g. orders" },
          { key: "name", label: "Name" },
          { key: "type", label: "Type", type: "select", options: COMPONENT_TYPES },
          { key: "technology", label: "Technology" },
          { key: "description", label: "Responsibility", type: "textarea", wide: true },
          { key: "covers", label: "Requirements", type: "ids", wide: true },
        ],
      },
      {
        key: "connections",
        label: "Connections",
        type: "list",
        layout: "row",
        item: "connection",
        empty: { from: "", to: "", label: "" },
        fields: [
          { key: "from", label: "From", type: "select", options: (root) => ids(root, (r) => r.components, "id") },
          { key: "to", label: "To", type: "select", options: (root) => ids(root, (r) => r.components, "id") },
          { key: "label", label: "Label", placeholder: "e.g. REST / HTTPS" },
        ],
      },
      {
        key: "rationale",
        label: "Why this architecture",
        type: "list",
        item: "reason",
        empty: { point: "", covers: [] },
        fields: [
          { key: "point", label: "Reason", wide: true },
          { key: "covers", label: "Requirements", type: "ids", wide: true },
        ],
      },
      {
        key: "alternatives",
        label: "Alternatives considered",
        type: "list",
        layout: "row",
        item: "alternative",
        empty: { style: "", reasonRejected: "" },
        fields: [
          { key: "style", label: "Style" },
          { key: "reasonRejected", label: "Why not", grow: true },
        ],
      },
    ],
  },
  techStack: {
    title: "Tech stack",
    fields: [
      {
        key: "layers",
        label: "Layers",
        type: "list",
        item: "layer",
        title: (l) => l.layer,
        empty: { layer: "", choices: [{ name: "", purpose: "", reason: "", covers: [] }] },
        fields: [
          { key: "layer", label: "Layer", placeholder: "e.g. Frontend" },
          {
            key: "choices",
            label: "Technologies",
            type: "list",
            item: "technology",
            wide: true,
            title: (c) => c.name,
            empty: { name: "", purpose: "", reason: "", covers: [] },
            fields: [
              { key: "name", label: "Technology" },
              { key: "purpose", label: "Purpose" },
              { key: "reason", label: "Reason", type: "textarea", wide: true },
              { key: "covers", label: "Requirements", type: "ids", wide: true },
            ],
          },
        ],
      },
    ],
  },
  database: {
    title: "Database choice",
    hint: "Changing the engine regenerates the schema code (SQL or Mongoose).",
    fields: [
      { key: "engine", label: "Engine", placeholder: "e.g. PostgreSQL" },
      { key: "type", label: "Type", type: "select", options: ["sql", "nosql"] },
      { key: "reason", label: "Reason", type: "textarea", wide: true },
      { key: "covers", label: "Requirements", type: "ids", wide: true },
    ],
  },
  dataModel: {
    title: "Data model",
    hint: "Redraws the ER diagram and regenerates the schema code.",
    fields: [
      {
        key: "entities",
        label: "Entities",
        type: "list",
        item: "entity",
        title: (e) => e.name,
        empty: {
          name: "",
          description: "",
          covers: [],
          fields: [{ name: "id", type: "uuid", pk: true, fk: null, required: true, unique: true, note: "" }],
        },
        fields: [
          { key: "name", label: "Entity name" },
          { key: "description", label: "Description" },
          { key: "covers", label: "Requirements", type: "ids", wide: true },
          {
            key: "fields",
            label: "Fields",
            type: "list",
            layout: "row",
            item: "field",
            wide: true,
            empty: { name: "", type: "string", pk: false, fk: null, required: true, unique: false, note: "" },
            fields: [
              { key: "name", label: "Name" },
              { key: "type", label: "Type", type: "select", options: FIELD_TYPES },
              { key: "pk", label: "PK", type: "bool" },
              { key: "required", label: "Req.", type: "bool" },
              { key: "unique", label: "Unique", type: "bool" },
              { key: "fk", label: "Foreign key", placeholder: "Entity.field", nullable: true },
              { key: "note", label: "Note", grow: true },
            ],
          },
        ],
      },
      {
        key: "relationships",
        label: "Relationships",
        type: "list",
        layout: "row",
        item: "relationship",
        empty: { from: "", to: "", cardinality: "one-to-many", label: "has" },
        fields: [
          { key: "from", label: "From", type: "select", options: (root) => ids(root, (r) => r.entities, "name") },
          { key: "cardinality", label: "Cardinality", type: "select", options: ["one-to-one", "one-to-many", "many-to-many"] },
          { key: "to", label: "To", type: "select", options: (root) => ids(root, (r) => r.entities, "name") },
          { key: "label", label: "Label" },
        ],
      },
    ],
  },
  api: {
    title: "API endpoints",
    fields: [
      {
        key: "endpoints",
        label: "Endpoints",
        type: "list",
        item: "endpoint",
        title: (e) => (e.path ? `${e.method} ${e.path}` : ""),
        empty: { method: "GET", path: "/api/", summary: "", auth: true, request: "", response: "", entity: "", covers: [] },
        fields: [
          { key: "method", label: "Method", type: "select", options: ["GET", "POST", "PUT", "PATCH", "DELETE"] },
          { key: "path", label: "Path" },
          { key: "auth", label: "Login required", type: "bool" },
          { key: "summary", label: "Purpose", wide: true },
          { key: "request", label: "Request" },
          { key: "response", label: "Response" },
          { key: "entity", label: "Entity" },
          { key: "covers", label: "Requirements", type: "ids", wide: true },
        ],
      },
    ],
  },
  classes: {
    title: "Classes",
    hint: "Redraws the class diagram.",
    fields: [
      {
        key: "classes",
        label: "Classes",
        type: "list",
        item: "class",
        title: (c) => c.name,
        empty: { name: "", stereotype: "service", attributes: [], methods: [], covers: [] },
        fields: [
          { key: "name", label: "Class name" },
          { key: "stereotype", label: "Stereotype", type: "select", options: ["entity", "controller", "service", "repository", "utility"] },
          { key: "covers", label: "Requirements", type: "ids", wide: true },
          {
            key: "attributes",
            label: "Attributes",
            type: "list",
            layout: "row",
            item: "attribute",
            wide: true,
            empty: { visibility: "-", name: "", type: "String" },
            fields: [
              { key: "visibility", label: "Vis.", type: "select", options: VIS },
              { key: "name", label: "Name" },
              { key: "type", label: "Type" },
            ],
          },
          {
            key: "methods",
            label: "Methods",
            type: "list",
            layout: "row",
            item: "method",
            wide: true,
            empty: { visibility: "+", name: "", params: "", returns: "void" },
            fields: [
              { key: "visibility", label: "Vis.", type: "select", options: VIS },
              { key: "name", label: "Name" },
              { key: "params", label: "Parameters", grow: true },
              { key: "returns", label: "Returns" },
            ],
          },
        ],
      },
      {
        key: "classRelations",
        label: "Relationships",
        type: "list",
        layout: "row",
        item: "relationship",
        empty: { from: "", to: "", type: "association", label: "" },
        fields: [
          { key: "from", label: "From", type: "select", options: (root) => ids(root, (r) => r.classes, "name") },
          { key: "type", label: "Type", type: "select", options: ["association", "inheritance", "composition", "aggregation", "dependency"] },
          { key: "to", label: "To", type: "select", options: (root) => ids(root, (r) => r.classes, "name") },
          { key: "label", label: "Label" },
        ],
      },
    ],
  },
  useCases: {
    title: "Use cases",
    hint: "Redraws the use case diagram.",
    fields: [
      { key: "systemName", label: "System name" },
      {
        key: "actors",
        label: "Actors",
        type: "list",
        layout: "row",
        item: "actor",
        empty: { name: "", description: "" },
        fields: [
          { key: "name", label: "Name" },
          { key: "description", label: "Description", grow: true },
        ],
      },
      {
        key: "useCases",
        label: "Use cases",
        type: "list",
        item: "use case",
        title: (u) => (u.id ? `${u.id} ${u.name}` : u.name),
        empty: { id: "", name: "", actors: [], includes: [], extends: [], covers: [] },
        fields: [
          { key: "id", label: "ID", placeholder: "UC-10" },
          { key: "name", label: "Name" },
          { key: "actors", label: "Actors", type: "multi", options: (root) => ids(root, (r) => r.actors, "name"), wide: true },
          { key: "includes", label: "Includes", type: "multi", options: (root) => ids(root, (r) => r.useCases, "id") },
          { key: "extends", label: "Extends", type: "multi", options: (root) => ids(root, (r) => r.useCases, "id") },
          { key: "covers", label: "Requirements", type: "ids", wide: true },
        ],
      },
    ],
  },
  deployment: {
    title: "Deployment",
    hint: "Redraws the deployment diagram. Hosts are architecture component IDs.",
    fields: [
      {
        key: "nodes",
        label: "Nodes",
        type: "list",
        layout: "row",
        item: "node",
        empty: { id: "", name: "", kind: "server", hosts: [] },
        fields: [
          { key: "id", label: "ID" },
          { key: "name", label: "Name" },
          { key: "kind", label: "Kind", type: "select", options: ["device", "server", "container", "database", "cloud", "cdn"] },
          { key: "hosts", label: "Hosts (comma separated)", type: "csv", grow: true },
        ],
      },
      {
        key: "links",
        label: "Links",
        type: "list",
        layout: "row",
        item: "link",
        empty: { from: "", to: "", protocol: "" },
        fields: [
          { key: "from", label: "From", type: "select", options: (root) => ids(root, (r) => r.nodes, "id") },
          { key: "to", label: "To", type: "select", options: (root) => ids(root, (r) => r.nodes, "id") },
          { key: "protocol", label: "Protocol" },
        ],
      },
      { key: "covers", label: "Requirements", type: "ids", wide: true },
    ],
  },
};

const inputCls =
  "w-full min-w-0 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 focus:border-[#185fa5] focus:outline-none focus:ring-2 focus:ring-[#185fa5]/20";

/** Comma-separated list, committed on blur so typing a comma does not jump the cursor. */
const CsvInput = ({ id, value, onChange }) => {
  const [text, setText] = useState((value || []).join(", "));
  useEffect(() => setText((value || []).join(", ")), [value]);
  return (
    <input
      id={id}
      className={inputCls}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onChange(text.split(",").map((s) => s.trim()).filter(Boolean))}
    />
  );
};

/** Toggle chips for a set of values (requirement IDs, actors, use cases). */
const ChipPicker = ({ options, value, onChange, tone = "blue" }) => {
  const selected = new Set(value || []);
  const unknown = (value || []).filter((v) => !options.includes(v));
  if (!options.length && !unknown.length) return <p className="text-xs text-slate-400">Nothing to choose yet.</p>;
  const on = tone === "blue" ? "border-[#185fa5] bg-[#185fa5] text-white" : "border-violet-600 bg-violet-600 text-white";
  return (
    <div className="flex flex-wrap gap-1">
      {[...options, ...unknown].map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={selected.has(o)}
          onClick={() => onChange(selected.has(o) ? value.filter((v) => v !== o) : [...(value || []), o])}
          className={`rounded-full border px-2 py-0.5 font-mono text-[11px] ${selected.has(o) ? on : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
        >
          {o}
        </button>
      ))}
    </div>
  );
};

const Field = ({ spec, value, onChange, root, reqIds, compact }) => {
  const id = useId();
  const options = typeof spec.options === "function" ? spec.options(root) : spec.options || [];
  let control;
  switch (spec.type) {
    case "textarea":
      control = <textarea id={id} rows={2} className={`${inputCls} resize-y`} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />;
      break;
    case "select": {
      const all = value && !options.includes(value) ? [value, ...options] : options;
      control = (
        <select id={id} className={inputCls} value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
          {!value ? <option value="">Choose…</option> : null}
          {all.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
      break;
    }
    case "bool":
      control = (
        <input id={id} type="checkbox" className="h-4 w-4 accent-[#185fa5]" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
      );
      break;
    case "ids":
      control = <ChipPicker options={reqIds} value={value} onChange={onChange} />;
      break;
    case "multi":
      control = <ChipPicker options={options} value={value} onChange={onChange} tone="violet" />;
      break;
    case "csv":
      control = <CsvInput id={id} value={value} onChange={onChange} />;
      break;
    case "list":
      return <ListField spec={spec} value={value || []} onChange={onChange} root={root} reqIds={reqIds} />;
    default:
      control = (
        <input
          id={id}
          className={inputCls}
          value={value ?? ""}
          placeholder={spec.placeholder}
          onChange={(e) => onChange(spec.nullable && !e.target.value ? null : e.target.value)}
        />
      );
  }
  const isChoice = spec.type === "ids" || spec.type === "multi";
  return (
    <div className={`flex min-w-0 ${spec.type === "bool" ? "items-center gap-1.5" : "flex-col gap-1"}`}>
      <label
        htmlFor={isChoice ? undefined : id}
        className={`text-[11px] font-medium text-slate-500 ${compact && spec.type !== "bool" ? "sr-only" : ""} ${spec.type === "bool" ? "order-2" : ""}`}
      >
        {spec.label}
      </label>
      {control}
    </div>
  );
};

const ListField = ({ spec, value, onChange, root, reqIds }) => {
  const update = (i, item) => onChange(value.map((v, j) => (j === i ? item : v)));
  const remove = (i) => onChange(value.filter((_, j) => j !== i));
  const add = () => onChange([...value, JSON.parse(JSON.stringify(spec.empty))]);
  const row = spec.layout === "row";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold text-slate-700">{spec.label}</span>
        <span className="text-[11px] text-slate-400">{value.length}</span>
      </div>
      {row && value.length ? (
        <div className="hidden gap-2 px-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400 md:flex">
          {spec.fields.map((f) => (
            <span key={f.key} className={f.type === "bool" ? "w-14" : f.grow ? "flex-[2]" : "flex-1"}>
              {f.type === "bool" ? "" : f.label}
            </span>
          ))}
          <span className="w-7" />
        </div>
      ) : null}
      {value.map((item, i) =>
        row ? (
          <div key={i} className="flex flex-col gap-2 rounded-md border border-slate-200 bg-white p-2 md:flex-row md:items-center">
            {spec.fields.map((f) => (
              <div key={f.key} className={f.type === "bool" ? "md:w-14" : f.grow ? "md:flex-[2]" : "md:flex-1"}>
                <Field spec={f} value={item[f.key]} onChange={(v) => update(i, { ...item, [f.key]: v })} root={root} reqIds={reqIds} compact />
              </div>
            ))}
            <RemoveButton onClick={() => remove(i)} what={spec.item} />
          </div>
        ) : (
          <div key={i} className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold text-slate-800">{spec.title?.(item) || `New ${spec.item}`}</span>
              <span className="ml-auto" />
              <RemoveButton onClick={() => remove(i)} what={spec.item} />
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {spec.fields.map((f) => (
                <div key={f.key} className={f.wide || f.type === "list" ? "sm:col-span-2 lg:col-span-3" : ""}>
                  <Field spec={f} value={item[f.key]} onChange={(v) => update(i, { ...item, [f.key]: v })} root={root} reqIds={reqIds} />
                </div>
              ))}
            </div>
          </div>
        )
      )}
      <button
        type="button"
        onClick={add}
        className="inline-flex items-center gap-1 self-start rounded-md border border-dashed border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-[#185fa5] hover:text-[#185fa5]"
      >
        <Plus size={12} /> Add {spec.item}
      </button>
    </div>
  );
};

const RemoveButton = ({ onClick, what }) => (
  <button type="button" onClick={onClick} className="shrink-0 rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={`Remove ${what}`} title={`Remove ${what}`}>
    <Trash2 size={13} />
  </button>
);

/** Modal dialog editing one design section. */
const SectionEditor = ({ target, initial, reqIds, onSave, onClose }) => {
  const spec = SECTION_FORMS[target];
  const [value, setValue] = useState(() => JSON.parse(JSON.stringify(initial || {})));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const titleId = useId();

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await onSave(value);
      onClose();
    } catch (e) {
      setError(e?.response?.data?.error || e?.message || "Could not save");
    } finally {
      setBusy(false);
    }
  };

  if (!spec) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:p-8" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex w-full max-w-4xl flex-col rounded-xl bg-white shadow-2xl">
        <header className="flex items-start gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id={titleId} className="text-base font-semibold text-slate-900">
              Edit {spec.title.toLowerCase()}
            </h2>
            <p className="text-xs text-slate-500">{spec.hint || "Changes are checked and saved to this draft."} Coverage is recalculated on save.</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} className="ml-auto rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
            <X size={16} />
          </button>
        </header>
        <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto px-5 py-4">
          {spec.fields.map((f) => (
            <div key={f.key}>
              <Field spec={f} value={value[f.key]} onChange={(v) => setValue((prev) => ({ ...prev, [f.key]: v }))} root={value} reqIds={reqIds} />
            </div>
          ))}
        </div>
        <footer className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-5 py-3">
          {error ? (
            <p className="flex min-w-0 flex-1 items-start gap-1.5 text-xs text-red-700" role="alert">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {error}
            </p>
          ) : (
            <span className="flex-1" />
          )}
          <button type="button" onClick={onClose} disabled={busy} className="rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50">
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#185fa5] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#0f4d89] disabled:opacity-50"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save changes
          </button>
        </footer>
      </section>
    </div>
  );
};

export default SectionEditor;
