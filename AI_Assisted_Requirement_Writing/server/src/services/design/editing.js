const { z } = require("zod");
const { callJson } = require("../llm");
const schemas = require("./schemas");
const prompts = require("./prompts");
const { schemaCode } = require("./schemaCode");
const { sanitizeCovers, buildDiagrams, computeCoverage, consistencyWarnings } = require("./designPipeline");

/*
 * Editing a design draft, by hand (section forms) or by instruction (AI edit on a diagram).
 *
 * Both paths change the STRUCTURED design, never the Mermaid text: the diagrams, schema code,
 * coverage and consistency warnings are then rebuilt by code, so everything stays in step and
 * the Development phase sees the same components, entities and endpoints as the diagrams.
 */

const { architectureStep, dataModelStep, apiClassStep, behaviourStep, sequenceDeployStep } = schemas;

/**
 * Editable parts of a design.
 *   section: key in `design`; pick: only these keys of that section; indexed: one item of an array section.
 *   diagrams: diagrams rebuilt from this part (a hand-edited Mermaid version is replaced).
 */
const TARGETS = {
  architecture: { label: "Architecture", section: "architecture", schema: architectureStep.shape.architecture, diagrams: ["architecture", "deployment"] },
  techStack: { label: "Tech stack", section: "techStack", schema: architectureStep.shape.techStack, diagrams: [] },
  database: { label: "Database choice", section: "database", schema: architectureStep.shape.database, diagrams: [] },
  dataModel: { label: "Data model", section: "dataModel", schema: dataModelStep, diagrams: ["er"] },
  api: { label: "API endpoints", section: "api", schema: z.object({ endpoints: apiClassStep.shape.endpoints }), diagrams: [] },
  classes: { label: "Classes", section: "classes", schema: apiClassStep.pick({ classes: true, classRelations: true }), diagrams: ["class"] },
  useCases: {
    label: "Use cases",
    section: "behaviour",
    pick: ["systemName", "actors", "useCases"],
    schema: behaviourStep.pick({ systemName: true, actors: true, useCases: true }),
    diagrams: ["useCase"],
  },
  activity: { label: "Activity", section: "behaviour", pick: ["activity"], schema: behaviourStep.pick({ activity: true }), diagrams: ["activity"] },
  dfd: { label: "Data flow", section: "behaviour", pick: ["dfd"], schema: behaviourStep.pick({ dfd: true }), diagrams: ["dfd0", "dfd1"] },
  deployment: { label: "Deployment", section: "deployment", schema: sequenceDeployStep.shape.deployment, diagrams: ["deployment"] },
  sequence: { label: "Sequence", section: "sequences", indexed: true, schema: sequenceDeployStep.shape.sequences.element, diagrams: ["sequences"] },
};

/** Which editable part each diagram is drawn from. */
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

const httpError = (status, message) => Object.assign(new Error(message), { status });

const resolveTarget = (key, index, design) => {
  const target = TARGETS[key];
  if (!target) throw httpError(400, `Unknown design part "${key}".`);
  if (target.indexed) {
    const list = design?.[target.section];
    if (!Number.isInteger(index) || !Array.isArray(list) || !list[index]) throw httpError(400, "Unknown sequence diagram.");
  } else if (target.pick ? !design?.[target.section] : design?.[target.section] === undefined) {
    throw httpError(409, `${target.label} has not been generated yet. Regenerate that section first.`);
  }
  return target;
};

const readTarget = (design, target, index) => {
  const value = design[target.section];
  if (target.indexed) return value[index];
  if (target.pick) return Object.fromEntries(target.pick.map((k) => [k, value[k]]));
  return value;
};

const writeTarget = (design, target, value, index) => {
  const next = { ...design };
  if (target.indexed) {
    const list = [...design[target.section]];
    list[index] = value;
    next[target.section] = list;
  } else if (target.pick) {
    next[target.section] = { ...design[target.section], ...value };
  } else {
    next[target.section] = value;
  }
  return next;
};

const zodMessage = (error) =>
  error.issues
    .slice(0, 3)
    .map((i) => `${i.path.join(".") || "value"}: ${i.message}`)
    .join("; ");

/** Validate a proposed value for a target; throws 400 with a readable message. */
const validate = (target, value) => {
  const result = target.schema.safeParse(value);
  if (!result.success) throw httpError(400, `${target.label} is not valid: ${zodMessage(result.error)}`);
  return result.data;
};

const validIdsOf = (requirements) =>
  new Set([
    ...(requirements.functional_requirements || []).map((r) => r.id),
    ...(requirements.non_functional_requirements || []).map((r) => r.id),
  ]);

/**
 * Apply a new value for one design part and rebuild everything derived from the design.
 * Pure: returns the new fields, does not save.
 */
const applyEdit = ({ design, diagrams, requirements, targetKey, index, value }) => {
  const target = resolveTarget(targetKey, index, design);
  const stats = { removed: 0 };
  const clean = sanitizeCovers(validate(target, value), validIdsOf(requirements), stats);
  const nextDesign = writeTarget(design, target, clean, index);

  // Forget hand-written Mermaid for the diagrams this part draws, so they are rebuilt from the data.
  const previous = { ...(diagrams || {}) };
  target.diagrams.forEach((key) => {
    if (key === "sequences") {
      const list = Array.isArray(previous.sequences) ? [...previous.sequences] : [];
      list[index] = null;
      previous.sequences = list;
    } else {
      previous[key] = null;
    }
  });

  const warnings = consistencyWarnings(nextDesign);
  if (stats.removed) warnings.push(`${stats.removed} unknown requirement reference(s) were removed from ${target.label.toLowerCase()}.`);
  const nextDiagrams = buildDiagrams(nextDesign, previous, new Set(), warnings);
  return {
    target,
    value: clean,
    design: nextDesign,
    diagrams: nextDiagrams,
    schemaCode: nextDesign.dataModel ? schemaCode(nextDesign.dataModel, nextDesign.database) : null,
    coverage: computeCoverage(nextDesign, requirements),
    warnings,
  };
};

const diagramCode = (diagrams, key, index) => (key === "sequences" ? diagrams?.sequences?.[index]?.code : diagrams?.[key]?.code) || "";

/** Names elsewhere in the design, so the AI keeps references consistent. */
const designContext = (design) => {
  const names = (list, f) => (list || []).map(f).filter(Boolean).join(", ") || "none";
  return [
    `Architecture components: ${names(design.architecture?.components, (c) => `${c.id} (${c.name})`)}`,
    `Entities: ${names(design.dataModel?.entities, (e) => e.name)}`,
    `Classes: ${names(design.classes?.classes, (c) => c.name)}`,
    `Endpoints: ${names(design.api?.endpoints, (e) => `${e.method} ${e.path}`)}`,
  ].join("\n");
};

const DIAGRAM_NAMES = {
  architecture: "architecture (component) diagram",
  er: "entity-relationship diagram",
  class: "UML class diagram",
  useCase: "UML use case diagram",
  activity: "UML activity diagram",
  dfd0: "data flow diagram (level 0)",
  dfd1: "data flow diagram (level 1)",
  deployment: "deployment diagram",
  sequences: "UML sequence diagram",
};

const editPrompt = ({ diagramKey, target, current, instruction, design, requirements }) => ({
  system: `${prompts.ARCHITECT} You are editing ONE part of an existing design on the user's instruction.`,
  user: `${prompts.formatRequirements(requirements)}

OTHER PARTS OF THE DESIGN (for consistent names; do not return them):
${designContext(design)}

The user is looking at the ${DIAGRAM_NAMES[diagramKey]}. It is drawn from this JSON ("${target.label}"):
${JSON.stringify(current, null, 1)}

USER INSTRUCTION: ${instruction}

Return {"updated": <the complete JSON above with the instruction applied>, "changes": ["short past-tense description of each change"]}.
Rules:
- Same structure and field names as the input. Return the WHOLE object, not only the changed parts.
- Change only what the instruction asks for. Keep every other item, id and name exactly as it is.
- New items need a "covers" array where the structure has one. ${prompts.COVER_RULE}
- Connections, relationships, flows and steps may only refer to ids or names that exist after your change.
- If the instruction cannot be applied to this diagram, return the input unchanged with "changes": [].`,
});

/** Ask the AI for a revised version of the part a diagram is drawn from. Returns { value, changes }. */
const proposeAiEdit = async ({ design, requirements, diagramKey, index, instruction }) => {
  const targetKey = DIAGRAM_TARGET[diagramKey];
  if (!targetKey) throw httpError(400, `Unknown diagram "${diagramKey}".`);
  const target = resolveTarget(targetKey, index, design);
  const current = readTarget(design, target, index);
  const out = await callJson({
    ...editPrompt({ diagramKey, target, current, instruction, design, requirements }),
    schema: z.object({ updated: target.schema, changes: z.array(z.string()).catch([]) }),
    label: `design-edit:${diagramKey}`,
    maxTokens: 6000,
  });
  return { targetKey, current, value: out.updated, changes: out.changes.filter(Boolean).slice(0, 12) };
};

module.exports = { TARGETS, DIAGRAM_TARGET, resolveTarget, readTarget, writeTarget, applyEdit, diagramCode, proposeAiEdit, editPrompt };
