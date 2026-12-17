import React, { useState } from "react";
import { AlertTriangle, Check, Copy, Download, KeyRound, Link2 } from "lucide-react";
import MermaidDiagram from "./MermaidDiagram";
import ReqChips from "./ReqChips";
import CoverageHeatmap from "../visual/CoverageHeatmap";
import Gauge from "../visual/Gauge";

const Card = ({ title, children, right, className = "" }) => (
  <section className={`flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-5 ${className}`}>
    {title || right ? (
      <div className="flex flex-wrap items-center gap-2">
        {title ? <h3 className="text-sm font-semibold text-fg">{title}</h3> : null}
        {right ? <div className="ml-auto flex items-center gap-2">{right}</div> : null}
      </div>
    ) : null}
    {children}
  </section>
);

const Table = ({ head, children }) => (
  <div className="overflow-x-auto rounded-lg border border-line">
    <table className="w-full min-w-[640px] border-collapse text-left text-sm">
      <thead className="bg-subtle text-[11px] uppercase tracking-wide text-dim">
        <tr>
          {head.map((h) => (
            <th key={h} className="px-3 py-2 font-semibold">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line-soft align-top">{children}</tbody>
    </table>
  </div>
);

const Empty = ({ what, action }) => (
  <Card>
    <p className="text-sm text-dim">{what} has not been generated.</p>
    {action}
  </Card>
);

// Which editable design part each diagram is drawn from (mirrors the server).
const DIAGRAM_TARGET = {
  architecture: "architecture",
  er: "dataModel",
  class: "classes",
  useCase: "useCases",
  activity: "activity",
  dfd0: "dfd",
  dfd1: "dfd",
  deployment: "deployment",
  sequences: "sequence",
};

/** Shared props for diagram cards. */
const diagramProps = (ctx, key, index) => ({
  diagramKey: key,
  diagram: key === "sequences" ? ctx.set.diagrams?.sequences?.[index] : ctx.set.diagrams?.[key],
  reqLookup: ctx.lookup,
  editable: ctx.editable,
  editInfo: ctx.set.edits?.[key === "sequences" ? `sequence:${index}` : DIAGRAM_TARGET[key]],
  onSave: (code) => ctx.onSaveDiagram(key, code, index),
  onReset: () => ctx.onResetDiagram(key, index),
  onStartEdit: ctx.onStartEdit,
  onAiPropose: (instruction) => ctx.onAiPropose(key, instruction, index),
  onAiAccept: (p) => ctx.onSaveSection(p.target, p.value, p.index ?? undefined, "ai", p.instruction),
});

const Actions = ({ children }) => <>{children}</>;

// ─── Overview ──────────────────────────────────────────────────────────
export const OverviewTab = ({ ctx }) => {
  const a = ctx.set.design?.architecture;
  if (!a) return <Empty what="The architecture" action={ctx.regen("architecture")} />;
  return (
    <div className="flex flex-col gap-4">
      <MermaidDiagram
        title={`Architecture diagram: ${a.style}`}
        description="Components grouped by tier, with how they communicate."
        {...diagramProps(ctx, "architecture")}
      />

      <Card
        title="Recommended architecture"
        right={
          <Actions>
            {ctx.editBadge("architecture")}
            {ctx.edit("architecture")}
            {ctx.regen("architecture")}
          </Actions>
        }
      >
        <p className="text-lg font-semibold text-accent">{a.style}</p>
        {a.summary ? <p className="text-sm leading-6 text-fg-2">{a.summary}</p> : null}
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-dim">Why this architecture</h4>
            <ul className="flex flex-col gap-2 text-sm text-fg-2">
              {(a.rationale || []).map((r, i) => (
                <li key={i} className="flex flex-col gap-1">
                  <span className="flex gap-2">
                    <Check size={14} className="mt-1 shrink-0 text-emerald-600" />
                    {r.point}
                  </span>
                  <ReqChips ids={r.covers} lookup={ctx.lookup} className="ml-6" />
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-dim">Alternatives considered</h4>
            <ul className="flex flex-col gap-2 text-sm text-fg-2">
              {(a.alternatives || []).map((alt, i) => (
                <li key={i}>
                  <span className="font-medium text-fg">{alt.style}:</span> {alt.reasonRejected}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      <Card title="Components" right={ctx.edit("architecture")}>
        <Table head={["Component", "Type", "Technology", "Responsibility", "Requirements"]}>
          {(a.components || []).map((c) => (
            <tr key={c.id}>
              <td className="px-3 py-2 font-medium text-fg">{c.name}</td>
              <td className="px-3 py-2 capitalize text-fg-3">{c.type}</td>
              <td className="px-3 py-2 text-fg-3">{c.technology || "—"}</td>
              <td className="px-3 py-2 text-fg-3">{c.description}</td>
              <td className="px-3 py-2">
                <ReqChips ids={c.covers} lookup={ctx.lookup} />
              </td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
};

// ─── Tech stack ────────────────────────────────────────────────────────
export const TechStackTab = ({ ctx }) => {
  const stack = ctx.set.design?.techStack;
  const db = ctx.set.design?.database;
  if (!stack) return <Empty what="The tech stack" action={ctx.regen("architecture")} />;
  return (
    <div className="flex flex-col gap-4">
      {db ? (
        <Card
          title="Database choice"
          right={
            <Actions>
              {ctx.editBadge("database")}
              {ctx.edit("database")}
              {ctx.regen("architecture")}
            </Actions>
          }
        >
          <p className="text-sm text-fg-2">
            <span className="font-semibold text-fg">{db.engine}</span>{" "}
            <span className="rounded bg-muted px-1.5 py-0.5 text-xs uppercase text-fg-3">{db.type}</span>
          </p>
          <p className="text-sm text-fg-3">{db.reason}</p>
          <ReqChips ids={db.covers} lookup={ctx.lookup} />
        </Card>
      ) : null}
      {ctx.editable || ctx.set.edits?.techStack ? (
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-fg">Technology by layer</h3>
          <span className="ml-auto flex items-center gap-2">
            {ctx.editBadge("techStack")}
            {ctx.edit("techStack")}
          </span>
        </div>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {stack.layers.map((layer) => (
          <Card key={layer.layer} title={layer.layer}>
            <ul className="flex flex-col gap-3">
              {layer.choices.map((c, i) => (
                <li key={i} className="flex flex-col gap-1 border-l-2 border-accent/30 pl-3">
                  <span className="text-sm font-semibold text-fg">
                    {c.name}
                    {c.purpose ? <span className="font-normal text-dim">: {c.purpose}</span> : null}
                  </span>
                  {c.reason ? <span className="text-sm text-fg-3">{c.reason}</span> : null}
                  <ReqChips ids={c.covers} lookup={ctx.lookup} />
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
};

// ─── Database ──────────────────────────────────────────────────────────
const CodeBlock = ({ code, language, filename }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="rounded bg-muted px-2 py-0.5 font-mono text-xs text-fg-3">{language}</span>
        <button type="button" onClick={copy} className="ml-auto inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs text-fg-3 hover:bg-subtle">
          {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? "Copied" : "Copy"}
        </button>
        <button
          type="button"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([code], { type: "text/plain" }));
            const a = document.createElement("a");
            a.href = url;
            a.download = filename;
            a.click();
            URL.revokeObjectURL(url);
          }}
          className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs text-fg-3 hover:bg-subtle"
        >
          <Download size={12} /> Download
        </button>
      </div>
      <pre className="max-h-[480px] overflow-auto rounded-lg bg-canvas p-4 font-mono text-xs leading-5 text-fg">{code}</pre>
    </div>
  );
};

export const DatabaseTab = ({ ctx }) => {
  const dm = ctx.set.design?.dataModel;
  if (!dm) return <Empty what="The data model" action={ctx.regen("dataModel")} />;
  const schema = ctx.set.schemaCode;
  return (
    <div className="flex flex-col gap-4">
      <MermaidDiagram
        title="Entity-relationship diagram"
        description={`${dm.entities.length} entities, ${dm.relationships.length} relationships. PK = primary key, FK = foreign key, UK = unique.`}
        actions={
          <Actions>
            {ctx.edit("dataModel")}
            {ctx.regen("dataModel")}
          </Actions>
        }
        {...diagramProps(ctx, "er")}
      />
      <div className="grid gap-4 xl:grid-cols-2">
        {dm.entities.map((e) => (
          <Card key={e.name} title={e.name} right={<ReqChips ids={e.covers} lookup={ctx.lookup} />}>
            {e.description ? <p className="-mt-1 text-xs text-dim">{e.description}</p> : null}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase tracking-wide text-faint">
                  <tr>
                    <th className="py-1 pr-2">Field</th>
                    <th className="py-1 pr-2">Type</th>
                    <th className="py-1 pr-2">Keys</th>
                    <th className="py-1">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-soft">
                  {e.fields.map((f) => (
                    <tr key={f.name}>
                      <td className="py-1 pr-2 font-mono text-fg">
                        {f.name}
                        {f.required ? <span className="text-red-500">*</span> : null}
                      </td>
                      <td className="py-1 pr-2 font-mono text-dim">{f.type}</td>
                      <td className="py-1 pr-2">
                        <span className="flex gap-1">
                          {f.pk ? <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1 text-amber-700"><KeyRound size={10} />PK</span> : null}
                          {f.fk ? <span className="inline-flex items-center gap-0.5 rounded bg-sky-50 px-1 text-sky-700" title={f.fk}><Link2 size={10} />FK</span> : null}
                          {f.unique && !f.pk ? <span className="rounded bg-muted px-1 text-fg-3">UK</span> : null}
                        </span>
                      </td>
                      <td className="py-1 text-dim">{f.fk ? `→ ${f.fk}` : f.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ))}
      </div>
      {schema ? (
        <Card title={`Database schema (${ctx.set.design?.database?.engine || schema.language})`}>
          <p className="-mt-1 text-xs text-dim">Generated from the data model above, ready to use as a starting point.</p>
          <CodeBlock code={schema.code} language={schema.language} filename={schema.language === "sql" ? "schema.sql" : "models.js"} />
        </Card>
      ) : null}
    </div>
  );
};

// ─── UML ───────────────────────────────────────────────────────────────
export const UmlTab = ({ ctx }) => {
  const b = ctx.set.design?.behaviour;
  const seqs = ctx.set.design?.sequences || [];
  return (
    <div className="flex flex-col gap-4">
      {b ? (
        <>
          <MermaidDiagram
            title="Use case diagram"
            description={`${b.actors.length} actors, ${b.useCases.length} use cases.`}
            actions={
              <Actions>
                {ctx.edit("useCases")}
                {ctx.regen("behaviour")}
              </Actions>
            }
            {...diagramProps(ctx, "useCase")}
          />
          <Card title="Use cases">
            <Table head={["ID", "Use case", "Actors", "Requirements"]}>
              {b.useCases.map((u) => (
                <tr key={u.id}>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-dim">{u.id}</td>
                  <td className="px-3 py-2 text-fg">{u.name}</td>
                  <td className="px-3 py-2 text-fg-3">{u.actors.join(", ")}</td>
                  <td className="px-3 py-2">
                    <ReqChips ids={u.covers} lookup={ctx.lookup} />
                  </td>
                </tr>
              ))}
            </Table>
          </Card>
        </>
      ) : (
        <Empty what="The use case model" action={ctx.regen("behaviour")} />
      )}

      {ctx.set.design?.classes ? (
        <MermaidDiagram
          title="Class diagram"
          description="Entity, controller and service classes with their relationships."
          actions={
            <Actions>
              {ctx.edit("classes")}
              {ctx.regen("apiClasses")}
            </Actions>
          }
          {...diagramProps(ctx, "class")}
        />
      ) : (
        <Empty what="The class diagram" action={ctx.regen("apiClasses")} />
      )}

      {seqs.length ? (
        seqs.map((s, i) => (
          <MermaidDiagram
            key={`${s.title}-${i}`}
            title={`Sequence diagram: ${s.title}`}
            covers={s.covers}
            actions={i === 0 ? ctx.regen("sequences") : null}
            {...diagramProps(ctx, "sequences", i)}
          />
        ))
      ) : (
        <Empty what="The sequence diagrams" action={ctx.regen("sequences")} />
      )}

      {b ? (
        <MermaidDiagram
          title={`Activity diagram: ${b.activity.name}`}
          covers={b.activity.covers}
          {...diagramProps(ctx, "activity")}
        />
      ) : null}
    </div>
  );
};

// ─── DFD ───────────────────────────────────────────────────────────────
export const DfdTab = ({ ctx }) => {
  const b = ctx.set.design?.behaviour;
  if (!b) return <Empty what="The data flow model" action={ctx.regen("behaviour")} />;
  return (
    <div className="flex flex-col gap-4">
      <MermaidDiagram
        title="DFD Level 0 (context diagram)"
        description="The whole system as one process and the external entities it exchanges data with."
        actions={ctx.regen("behaviour")}
        {...diagramProps(ctx, "dfd0")}
      />
      <MermaidDiagram
        title="DFD Level 1"
        description="Main processes (circles), data stores (cylinders) and external entities (boxes)."
        {...diagramProps(ctx, "dfd1")}
      />
      <Card title="Level 1 processes">
        <ul className="flex flex-col gap-2 text-sm">
          {b.dfd.level1.processes.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-dim">{p.id}</span>
              <span className="text-fg">{p.name}</span>
              <ReqChips ids={p.covers} lookup={ctx.lookup} />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
};

// ─── Deployment ────────────────────────────────────────────────────────
export const DeploymentTab = ({ ctx }) => {
  const d = ctx.set.design?.deployment;
  if (!d) return <Empty what="The deployment design" action={ctx.regen("sequences")} />;
  return (
    <div className="flex flex-col gap-4">
      <MermaidDiagram
        title="Deployment diagram"
        description="Where each component runs in production and how the nodes connect."
        covers={d.covers}
        actions={
          <Actions>
            {ctx.edit("deployment")}
            {ctx.regen("sequences")}
          </Actions>
        }
        {...diagramProps(ctx, "deployment")}
      />
      <Card title="Nodes">
        <Table head={["Node", "Kind", "Runs"]}>
          {d.nodes.map((n) => (
            <tr key={n.id}>
              <td className="px-3 py-2 font-medium text-fg">{n.name}</td>
              <td className="px-3 py-2 capitalize text-fg-3">{n.kind}</td>
              <td className="px-3 py-2 text-fg-3">{n.hosts.join(", ") || "—"}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
};

// ─── API ───────────────────────────────────────────────────────────────
const METHOD_STYLE = {
  GET: "bg-emerald-50 text-emerald-700",
  POST: "bg-blue-50 text-blue-700",
  PUT: "bg-amber-50 text-amber-700",
  PATCH: "bg-amber-50 text-amber-700",
  DELETE: "bg-red-50 text-red-700",
};

export const ApiTab = ({ ctx }) => {
  const endpoints = ctx.set.design?.api?.endpoints;
  if (!endpoints) return <Empty what="The API design" action={ctx.regen("apiClasses")} />;
  return (
    <Card
      title={`REST API (${endpoints.length} endpoints)`}
      right={
        <Actions>
          {ctx.editBadge("api")}
          {ctx.edit("api")}
          {ctx.regen("apiClasses")}
        </Actions>
      }
    >
      <Table head={["Method", "Path", "Purpose", "Auth", "Request → Response", "Requirements"]}>
        {endpoints.map((e, i) => (
          <tr key={i}>
            <td className="px-3 py-2">
              <span className={`rounded px-1.5 py-0.5 font-mono text-xs font-semibold ${METHOD_STYLE[e.method] || "bg-muted"}`}>{e.method}</span>
            </td>
            <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-fg">{e.path}</td>
            <td className="px-3 py-2 text-fg-2">{e.summary}</td>
            <td className="px-3 py-2 text-xs text-dim">{e.auth ? "Required" : "Public"}</td>
            <td className="px-3 py-2 text-xs text-fg-3">
              {e.request || "—"} → {e.response || "—"}
            </td>
            <td className="px-3 py-2">
              <ReqChips ids={e.covers} lookup={ctx.lookup} />
            </td>
          </tr>
        ))}
      </Table>
    </Card>
  );
};

// ─── Coverage ──────────────────────────────────────────────────────────
export const CoverageTab = ({ ctx }) => {
  const cov = ctx.set.coverage;
  if (!cov) return <Empty what="The coverage check" />;
  return (
    <div className="flex flex-col gap-4">
      <Card title="Requirement coverage">
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <div className="w-[190px] shrink-0">
            <Gauge value={cov.percent} label="Covered" sublabel={`${cov.covered} of ${cov.total} requirements`} size={190} />
          </div>
          <span className="max-w-2xl text-sm text-fg-3">
            {cov.covered} of {cov.total} requirements are implemented by at least one concrete design element (component, entity,
            endpoint, class, use case, process or sequence). Mentions in the architecture rationale or tech stack are listed but do
            not count.
          </span>
        </div>
        {cov.uncovered.length ? (
          <p className="flex items-center gap-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            <AlertTriangle size={14} /> Not covered: <ReqChips ids={cov.uncovered} lookup={ctx.lookup} />
          </p>
        ) : null}
      </Card>
      <CoverageHeatmap coverage={cov} lookup={ctx.lookup} />
      {ctx.set.warnings?.length ? (
        <Card title="Consistency checks">
          <ul className="flex flex-col gap-1 text-sm text-amber-800">
            {ctx.set.warnings.map((w, i) => (
              <li key={i} className="flex gap-2">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {w}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <Card title="Traceability: requirement → design">
        <Table head={["Requirement", "Description", "Designed in"]}>
          {cov.rows.map((r) => {
            const concrete = r.links.filter((l) => l.concrete !== false);
            const context = r.links.filter((l) => l.concrete === false);
            return (
              <tr key={r.id} className={concrete.length ? "" : "bg-red-50/60"}>
                <td className="whitespace-nowrap px-3 py-2">
                  <ReqChips ids={[r.id]} lookup={ctx.lookup} />
                  <span className="mt-1 block text-[11px] text-faint">{r.priority}</span>
                </td>
                <td className="px-3 py-2 text-fg-2">{r.description}</td>
                <td className="px-3 py-2">
                  {concrete.length ? (
                    <span className="flex flex-wrap gap-1">
                      {concrete.map((l, i) => (
                        <span key={i} className="rounded border border-line bg-subtle px-1.5 py-0.5 text-[11px] text-fg-2">
                          <span className="text-faint">{l.section}:</span> {l.label}
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-red-600">No design element</span>
                  )}
                  {context.length ? (
                    <span className="mt-1 block text-[11px] text-faint">
                      Also mentioned in: {[...new Set(context.map((l) => l.section))].join(", ")}
                    </span>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </div>
  );
};
