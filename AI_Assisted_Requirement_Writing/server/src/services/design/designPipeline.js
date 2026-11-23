const DesignSet = require("../../models/DesignSet");
const { callJson } = require("../llm");
const schemas = require("./schemas");
const prompts = require("./prompts");
const mermaid = require("./mermaid");
const { schemaCode } = require("./schemaCode");

/*
 * Phase 2 pipeline: approved requirements → structured design → diagrams + schema + coverage.
 *
 *   round 1:  architecture ∥ behaviour        (both need only the requirements)
 *   round 2:  dataModel                       (needs architecture)
 *   round 3:  apiClasses ∥ sequences          (need architecture + dataModel)
 *   then:     diagrams, schema code, coverage (pure code, no AI)
 */

const STEPS = [
  { key: "architecture", label: "Architecture & tech stack", needs: [] },
  { key: "behaviour", label: "Use cases, activity & DFD", needs: [] },
  { key: "dataModel", label: "Data model", needs: ["architecture"] },
  { key: "apiClasses", label: "API & class design", needs: ["architecture", "dataModel"] },
  { key: "sequences", label: "Sequence & deployment", needs: ["architecture", "dataModel"] },
];
const SECTION_KEYS = STEPS.map((s) => s.key);

// Which AI section each diagram is built from (regenerating a section rebuilds its diagrams).
const DIAGRAM_SOURCES = {
  architecture: "architecture",
  er: "dataModel",
  class: "apiClasses",
  useCase: "behaviour",
  activity: "behaviour",
  dfd0: "behaviour",
  dfd1: "behaviour",
  deployment: "sequences",
  sequences: "sequences",
};

const initialSteps = () => [
  ...STEPS.map((s) => ({ key: s.key, label: s.label, status: "pending", error: "", durationMs: 0 })),
  { key: "coverage", label: "Diagrams & coverage check", status: "pending", error: "", durationMs: 0 },
];

// ─── requirement-ID hygiene ────────────────────────────────────────────
const normalizeId = (raw) => {
  const m = String(raw || "")
    .toUpperCase()
    .replace(/\s+/g, "")
    .match(/^(NFR|FR)-?(\d+)$/);
  return m ? `${m[1]}-${Number(m[2])}` : null;
};

/** Walk any value and clean every `covers` array: normalise, keep only real IDs, dedupe. */
const sanitizeCovers = (value, validIds, stats) => {
  if (Array.isArray(value)) return value.map((v) => sanitizeCovers(v, validIds, stats));
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (k === "covers" && Array.isArray(v)) {
      const kept = [];
      v.forEach((id) => {
        const n = normalizeId(id);
        if (n && validIds.has(n)) {
          if (!kept.includes(n)) kept.push(n);
        } else {
          stats.removed += 1;
        }
      });
      out[k] = kept;
    } else {
      out[k] = sanitizeCovers(v, validIds, stats);
    }
  }
  return out;
};

// ─── step execution ────────────────────────────────────────────────────
const pickKeyRequirements = (requirements) => {
  const fr = requirements.functional_requirements || [];
  const order = { High: 0, Medium: 1, Low: 2 };
  return [...fr].sort((a, b) => (order[a.priority] ?? 1) - (order[b.priority] ?? 1)).slice(0, 4);
};

const runAiStep = async (key, input, design) => {
  switch (key) {
    case "architecture": {
      const out = await callJson({ ...prompts.architecturePrompt(input), schema: schemas.architectureStep, label: key });
      return { architecture: out.architecture, techStack: out.techStack, database: out.database };
    }
    case "behaviour": {
      const out = await callJson({ ...prompts.behaviourPrompt(input), schema: schemas.behaviourStep, label: key, maxTokens: 5000 });
      return { behaviour: out };
    }
    case "dataModel": {
      const out = await callJson({
        ...prompts.dataModelPrompt(input, design),
        schema: schemas.dataModelStep,
        label: key,
        maxTokens: 5000,
      });
      return { dataModel: out };
    }
    case "apiClasses": {
      const out = await callJson({
        ...prompts.apiClassPrompt(input, design, design.dataModel),
        schema: schemas.apiClassStep,
        label: key,
        maxTokens: 6000,
      });
      return { api: { endpoints: out.endpoints }, classes: { classes: out.classes, classRelations: out.classRelations } };
    }
    case "sequences": {
      const out = await callJson({
        ...prompts.sequenceDeployPrompt(input, design, design.dataModel, pickKeyRequirements(input.requirements)),
        schema: schemas.sequenceDeployStep,
        label: key,
        maxTokens: 6000,
      });
      return { sequences: out.sequences, deployment: out.deployment };
    }
    default:
      throw new Error(`Unknown design step: ${key}`);
  }
};

const sectionPresent = (design, key) => {
  switch (key) {
    case "architecture":
      return !!design.architecture;
    case "behaviour":
      return !!design.behaviour;
    case "dataModel":
      return !!design.dataModel;
    case "apiClasses":
      return !!design.api;
    case "sequences":
      return !!design.sequences;
    default:
      return false;
  }
};

// ─── derived artifacts (pure code) ─────────────────────────────────────
const safe = (fn, warnings, what) => {
  try {
    return fn();
  } catch (e) {
    warnings.push(`Could not build ${what}: ${e.message}`);
    return "";
  }
};

/** Rebuild diagrams from the structured design. Keeps user-edited diagrams unless their section was regenerated. */
const buildDiagrams = (design, previous = {}, regenerated = new Set(), warnings = []) => {
  const keep = (key) => previous[key]?.edited && !regenerated.has(DIAGRAM_SOURCES[key]);
  const make = (key, ready, build) => {
    if (keep(key)) return previous[key];
    if (!ready) return previous[key] && !regenerated.has(DIAGRAM_SOURCES[key]) ? previous[key] : null;
    return { code: safe(build, warnings, key), edited: false };
  };

  const diagrams = {
    architecture: make("architecture", !!design.architecture, () => mermaid.architectureDiagram(design.architecture)),
    er: make("er", !!design.dataModel, () => mermaid.erDiagram(design.dataModel)),
    class: make("class", !!design.classes, () => mermaid.classDiagram(design.classes)),
    useCase: make("useCase", !!design.behaviour, () => mermaid.useCaseDiagram(design.behaviour)),
    activity: make("activity", !!design.behaviour, () => mermaid.activityDiagram(design.behaviour.activity)),
    dfd0: make("dfd0", !!design.behaviour, () => mermaid.dfdLevel0(design.behaviour)),
    dfd1: make("dfd1", !!design.behaviour, () => mermaid.dfdLevel1(design.behaviour)),
    deployment: make("deployment", !!design.deployment, () => mermaid.deploymentDiagram(design.deployment, design.architecture)),
  };

  const prevSeq = Array.isArray(previous.sequences) ? previous.sequences : [];
  diagrams.sequences = (design.sequences || []).map((s, i) => {
    const old = prevSeq[i];
    if (old?.edited && !regenerated.has("sequences")) return old;
    return { title: s.title, covers: s.covers, code: safe(() => mermaid.sequenceDiagram(s), warnings, `sequence ${i + 1}`), edited: false };
  });
  return diagrams;
};

/**
 * Requirement → design elements that cover it.
 * Only concrete elements (components, entities, endpoints, classes, use cases, processes,
 * sequences, activity, deployment) count as coverage. Architecture rationale and tech-stack
 * reasons are listed as context but don't count: the model tends to cite every requirement there.
 */
const computeCoverage = (design, requirements) => {
  const all = [
    ...(requirements.functional_requirements || []).map((r) => ({ ...r, type: "Functional" })),
    ...(requirements.non_functional_requirements || []).map((r) => ({ ...r, type: "Non-Functional" })),
  ];
  const links = new Map(all.map((r) => [r.id, []]));
  const add = (section, label, covers = [], concrete = true) =>
    covers.forEach((id) => links.has(id) && links.get(id).push({ section, label, concrete }));

  (design.architecture?.rationale || []).forEach((r) => add("Architecture rationale", r.point, r.covers, false));
  (design.architecture?.components || []).forEach((c) => add("Component", c.name, c.covers));
  (design.techStack?.layers || []).forEach((l) =>
    l.choices.forEach((c) => add("Tech stack", `${l.layer}: ${c.name}`, c.covers, false))
  );
  if (design.database) add("Database choice", design.database.engine, design.database.covers, false);
  (design.dataModel?.entities || []).forEach((e) => add("Entity", e.name, e.covers));
  (design.api?.endpoints || []).forEach((e) => add("API", `${e.method} ${e.path}`, e.covers));
  (design.classes?.classes || []).forEach((c) => add("Class", c.name, c.covers));
  (design.behaviour?.useCases || []).forEach((u) => add("Use case", `${u.id} ${u.name}`, u.covers));
  if (design.behaviour?.activity) add("Activity", design.behaviour.activity.name, design.behaviour.activity.covers);
  (design.behaviour?.dfd?.level1?.processes || []).forEach((p) => add("DFD process", `${p.id} ${p.name}`, p.covers));
  (design.sequences || []).forEach((s) => add("Sequence", s.title, s.covers));
  if (design.deployment) add("Deployment", "Deployment topology", design.deployment.covers);

  const rows = all.map((r) => ({
    id: r.id,
    type: r.type,
    priority: r.priority,
    description: r.description,
    links: links.get(r.id),
  }));
  const isCovered = (r) => r.links.some((l) => l.concrete);
  const covered = rows.filter(isCovered).length;
  return {
    total: rows.length,
    covered,
    percent: rows.length ? Math.round((covered / rows.length) * 100) : 0,
    uncovered: rows.filter((r) => !isCovered(r)).map((r) => r.id),
    rows,
  };
};

/** Cross-section consistency checks (code, not AI). */
const consistencyWarnings = (design) => {
  const warnings = [];
  const entities = new Set((design.dataModel?.entities || []).map((e) => e.name.toLowerCase()));
  if (entities.size) {
    (design.dataModel?.relationships || []).forEach((r) => {
      if (!entities.has(r.from.toLowerCase()) || !entities.has(r.to.toLowerCase())) {
        warnings.push(`Relationship ${r.from} → ${r.to} refers to an entity that is not in the data model.`);
      }
    });
    (design.api?.endpoints || []).forEach((e) => {
      if (e.entity && !entities.has(e.entity.toLowerCase())) {
        warnings.push(`Endpoint ${e.method} ${e.path} uses entity "${e.entity}", which is not in the data model.`);
      }
    });
    const classNames = new Set((design.classes?.classes || []).map((c) => c.name.toLowerCase()));
    if (classNames.size) {
      (design.dataModel?.entities || []).forEach((e) => {
        if (!classNames.has(e.name.toLowerCase())) warnings.push(`Entity ${e.name} has no matching class in the class diagram.`);
      });
    }
  }
  return warnings;
};

const finalize = (doc, requirements, regenerated, idStats) => {
  const warnings = consistencyWarnings(doc.design);
  if (idStats.removed > 0) {
    warnings.push(`${idStats.removed} requirement reference(s) the AI made up were removed.`);
  }
  doc.diagrams = buildDiagrams(doc.design, doc.diagrams || {}, regenerated, warnings);
  doc.schemaCode = doc.design.dataModel ? schemaCode(doc.design.dataModel, doc.design.database) : null;
  doc.coverage = computeCoverage(doc.design, requirements);
  doc.warnings = warnings;
};

// ─── runner ────────────────────────────────────────────────────────────
/**
 * Run (or re-run) design steps for a draft in the background, persisting progress after
 * every step so the client can poll.
 * @param {string} designId
 * @param {{ input: {projectName, domain, requirements}, only?: string[] }} opts  only = subset of steps to run
 */
const runDesignGeneration = async (designId, { input, only }) => {
  const doc = await DesignSet.findById(designId);
  if (!doc) return;
  const design = { ...(doc.design || {}) };
  const steps = doc.generation.steps.length ? doc.generation.steps.map((s) => s.toObject?.() || s) : initialSteps();
  const targets = new Set(only && only.length ? only : SECTION_KEYS);
  const validIds = new Set([
    ...(input.requirements.functional_requirements || []).map((r) => r.id),
    ...(input.requirements.non_functional_requirements || []).map((r) => r.id),
  ]);
  const idStats = { removed: 0 };
  const regenerated = new Set();

  steps.forEach((s) => {
    if (targets.has(s.key) || s.key === "coverage") Object.assign(s, { status: "pending", error: "", durationMs: 0 });
  });

  // Serialise writes: parallel steps finish at different times.
  let writeChain = Promise.resolve();
  const persist = () => {
    writeChain = writeChain.then(() =>
      DesignSet.updateOne(
        { _id: designId },
        { $set: { design, "generation.steps": steps, "generation.status": "running" } }
      ).catch((e) => console.error("[design] persist failed:", e.message))
    );
    return writeChain;
  };

  const runOne = async (key) => {
    const step = steps.find((s) => s.key === key);
    const meta = STEPS.find((s) => s.key === key);
    const missing = meta.needs.filter((n) => !sectionPresent(design, n));
    if (missing.length) {
      Object.assign(step, { status: "skipped", error: `Needs: ${missing.join(", ")}` });
      await persist();
      return;
    }
    Object.assign(step, { status: "running", error: "" });
    await persist();
    const started = Date.now();
    try {
      const result = await runAiStep(key, input, design);
      Object.assign(design, sanitizeCovers(result, validIds, idStats));
      regenerated.add(key);
      Object.assign(step, { status: "done", durationMs: Date.now() - started });
    } catch (e) {
      console.error(`[design] step ${key} failed:`, e.message);
      Object.assign(step, { status: "failed", error: e.message, durationMs: Date.now() - started });
    }
    await persist();
  };

  const rounds = [["architecture", "behaviour"], ["dataModel"], ["apiClasses", "sequences"]];
  for (const round of rounds) {
    await Promise.all(round.filter((k) => targets.has(k)).map(runOne));
  }

  // Derived artifacts
  const coverageStep = steps.find((s) => s.key === "coverage");
  const started = Date.now();
  const fresh = await DesignSet.findById(designId);
  if (!fresh) return;
  fresh.design = design;
  try {
    finalize(fresh, input.requirements, regenerated, idStats);
    Object.assign(coverageStep, { status: "done", durationMs: Date.now() - started });
  } catch (e) {
    Object.assign(coverageStep, { status: "failed", error: e.message });
  }

  const failed = steps.filter((s) => s.status === "failed" || s.status === "skipped");
  fresh.generation.steps = steps;
  fresh.generation.status = failed.length === 0 ? "completed" : failed.length >= steps.length - 1 ? "failed" : "partial";
  fresh.generation.finishedAt = new Date();
  fresh.markModified("design");
  fresh.markModified("diagrams");
  fresh.markModified("generation");
  await writeChain;
  await fresh.save();
  console.log(`[design] ${designId} finished: ${fresh.generation.status}`);
};

module.exports = {
  STEPS,
  SECTION_KEYS,
  DIAGRAM_SOURCES,
  initialSteps,
  runDesignGeneration,
  // exported for tests
  sanitizeCovers,
  computeCoverage,
  buildDiagrams,
  consistencyWarnings,
  normalizeId,
};
