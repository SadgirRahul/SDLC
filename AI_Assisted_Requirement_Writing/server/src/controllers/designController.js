const crypto = require("crypto");
const mongoose = require("mongoose");
const Project = require("../models/Project");
const RequirementSet = require("../models/RequirementSet");
const DesignSet = require("../models/DesignSet");
const { isUpstreamLlmError } = require("../utils/llmErrors");
const {
  SECTION_KEYS,
  DIAGRAM_SOURCES,
  initialSteps,
  runDesignGeneration,
  buildDiagrams,
} = require("../services/design/designPipeline");
const editing = require("../services/design/editing");

const MAX_DIAGRAM_CODE = 30000;

// Generation jobs running in this server process. A draft marked "running" that is not in
// this set was interrupted (e.g. server restart) and is reported as failed so it can be retried.
const runningJobs = new Set();

const httpError = (status, message) => Object.assign(new Error(message), { status });

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    const status = error.status || (isUpstreamLlmError(error.message) ? 503 : 500);
    if (status >= 500) console.error(`[design] ${req.method} ${req.originalUrl}:`, error.message);
    res.status(status).json({ error: error.message || "Internal server error" });
  }
};

const loadProject = async (id) => {
  if (!mongoose.isValidObjectId(id)) throw httpError(404, "Project not found");
  const project = await Project.findById(id);
  if (!project) throw httpError(404, "Project not found");
  return project;
};

const latestApprovedRequirements = (projectId) =>
  RequirementSet.findOne({ project: projectId, status: "approved" }).sort({ version: -1 });

const getDraft = (projectId) => DesignSet.findOne({ project: projectId, status: "draft" });
const getLatestApproved = (projectId) => DesignSet.findOne({ project: projectId, status: "approved" }).sort({ version: -1 });

const fingerprint = (set) =>
  crypto
    .createHash("sha1")
    .update(
      JSON.stringify({
        design: set.design || {},
        diagrams: Object.fromEntries(
          Object.entries(set.diagrams || {}).map(([k, v]) => [k, Array.isArray(v) ? v.map((s) => s?.code) : v?.code])
        ),
      })
    )
    .digest("hex");

/** Mark drafts whose job died with the server as failed, so the UI offers a retry. */
const reconcileInterrupted = async (set) => {
  if (!set || set.generation?.status !== "running" || runningJobs.has(String(set._id))) return set;
  set.generation.status = "failed";
  set.generation.finishedAt = new Date();
  set.generation.steps.forEach((s) => {
    if (s.status === "running" || s.status === "pending") {
      s.status = "failed";
      s.error = "Interrupted (server restarted). Retry this section.";
    }
  });
  set.markModified("generation");
  await set.save();
  return set;
};

const summary = (set) =>
  set && {
    id: set._id,
    status: set.status,
    version: set.version,
    basedOnVersion: set.basedOnVersion,
    requirementsVersion: set.requirementsVersion,
    revision: set.revision,
    generationStatus: set.generation?.status,
    architectureStyle: set.design?.architecture?.style || null,
    coveragePercent: set.coverage?.percent ?? null,
    createdAt: set.createdAt,
    updatedAt: set.updatedAt,
    approvedAt: set.approvedAt,
  };

const detail = (set, latestRequirementsVersion) =>
  set && {
    ...summary(set),
    generation: set.generation,
    design: set.design,
    diagrams: set.diagrams,
    schemaCode: set.schemaCode,
    coverage: set.coverage,
    warnings: set.warnings,
    edits: set.edits || {},
    stale: !!latestRequirementsVersion && latestRequirementsVersion > set.requirementsVersion,
    latestRequirementsVersion: latestRequirementsVersion || null,
    unchanged:
      set.status === "draft" && !!set.baseFingerprint && set.generation?.status !== "running" && fingerprint(set) === set.baseFingerprint,
  };

const buildInput = (project, reqSet) => ({
  projectName: project.name,
  domain: reqSet.domain || project.domain,
  requirements: reqSet.requirements,
});

const startJob = (set, input, only) => {
  const id = String(set._id);
  runningJobs.add(id);
  runDesignGeneration(id, { input, only })
    .catch((e) => console.error(`[design] job ${id} crashed:`, e.message))
    .finally(() => runningJobs.delete(id));
};

const touchProject = (project) => {
  project.updatedAt = new Date();
  return project.save();
};

// ─── endpoints ─────────────────────────────────────────────────────────

/** GET /api/projects/:projectId/design */
const getDesign = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const [draftRaw, approved, history, reqs] = await Promise.all([
    getDraft(project._id),
    getLatestApproved(project._id),
    DesignSet.find({ project: project._id }).sort({ createdAt: -1 }).limit(50).select("-diagrams -schemaCode"),
    latestApprovedRequirements(project._id),
  ]);
  const draft = await reconcileInterrupted(draftRaw);
  const latest = reqs?.version || null;
  res.json({
    draft: detail(draft, latest),
    approved: detail(approved, latest),
    history: history.map(summary),
    latestRequirements: reqs ? { version: reqs.version, id: reqs._id } : null,
  });
});

/** GET /api/projects/:projectId/design/sets/:setId */
const getDesignSet = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  if (!mongoose.isValidObjectId(req.params.setId)) throw httpError(404, "Version not found");
  const set = await DesignSet.findOne({ _id: req.params.setId, project: project._id });
  if (!set) throw httpError(404, "Version not found");
  const reqs = await latestApprovedRequirements(project._id);
  res.json(detail(set, reqs?.version));
});

/** POST /api/projects/:projectId/design/generate — new draft from the latest approved requirements. */
const generateDesign = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const reqs = await latestApprovedRequirements(project._id);
  if (!reqs) throw httpError(409, "Approve the requirements first. Design is generated from an approved requirements version.");

  const existing = await reconcileInterrupted(await getDraft(project._id));
  if (existing && existing.generation.status === "running") {
    throw httpError(409, "A design is already being generated. Wait for it to finish.");
  }
  if (existing) {
    existing.status = "discarded";
    await existing.save();
  }

  const approvedDesign = await getLatestApproved(project._id);
  const draft = await DesignSet.create({
    project: project._id,
    status: "draft",
    basedOnVersion: approvedDesign?.version ?? null,
    requirementsVersion: reqs.version,
    requirementSet: reqs._id,
    generation: { status: "running", steps: initialSteps(), startedAt: new Date() },
    design: {},
    diagrams: {},
  });
  await touchProject(project);

  startJob(draft, buildInput(project, reqs));
  res.status(202).json(detail(draft, reqs.version));
});

/**
 * POST /api/projects/:projectId/design/regenerate  { section }
 * section: one of architecture | behaviour | dataModel | apiClasses | sequences, or "failed" to retry failed steps.
 * Uses the same requirements version the draft was built from.
 */
const regenerateSection = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await reconcileInterrupted(await getDraft(project._id));
  if (!draft) throw httpError(409, "There is no design draft. Generate a design first.");
  if (draft.generation.status === "running") throw httpError(409, "Generation is already running.");

  const section = String(req.body?.section || "");
  let only;
  if (section === "failed") {
    only = draft.generation.steps.filter((s) => (s.status === "failed" || s.status === "skipped") && s.key !== "coverage").map((s) => s.key);
    if (only.length === 0) only = SECTION_KEYS.filter((k) => !draft.design?.[k === "apiClasses" ? "api" : k]);
    if (only.length === 0) throw httpError(400, "Nothing failed. Choose a section to regenerate.");
  } else if (SECTION_KEYS.includes(section)) {
    only = [section];
  } else {
    throw httpError(400, `Unknown section "${section}". Use one of: ${SECTION_KEYS.join(", ")}, failed.`);
  }

  const reqSet = await RequirementSet.findById(draft.requirementSet);
  if (!reqSet) throw httpError(409, "The requirements this design was built from no longer exist. Generate a new design.");

  draft.generation.status = "running";
  draft.generation.startedAt = new Date();
  draft.generation.finishedAt = null;
  draft.generation.steps.forEach((s) => {
    if (only.includes(s.key) || s.key === "coverage") {
      s.status = "pending";
      s.error = "";
    }
  });
  draft.revision += 1;
  draft.markModified("generation");
  await draft.save();

  startJob(draft, buildInput(project, reqSet), only);
  const reqs = await latestApprovedRequirements(project._id);
  res.status(202).json(detail(draft, reqs?.version));
});

const DIAGRAM_KEYS = Object.keys(DIAGRAM_SOURCES);

const editableDraft = async (projectId) => {
  const draft = await getDraft(projectId);
  if (!draft) {
    const approved = await getLatestApproved(projectId);
    throw httpError(
      409,
      approved ? `Design v${approved.version} is approved and read-only. Start a revision to edit.` : "There is no design draft."
    );
  }
  if (draft.generation.status === "running") throw httpError(409, "Wait for generation to finish before editing.");
  return draft;
};

/** PUT /api/projects/:projectId/design/draft/diagrams  { key, index?, code } — save a hand-edited diagram. */
const saveDiagram = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await editableDraft(project._id);
  const { key, index } = req.body || {};
  const code = String(req.body?.code ?? "");
  if (!DIAGRAM_KEYS.includes(key)) throw httpError(400, `Unknown diagram "${key}"`);
  if (!code.trim()) throw httpError(400, "Diagram code cannot be empty.");
  if (code.length > MAX_DIAGRAM_CODE) throw httpError(400, "Diagram code is too long.");

  const diagrams = { ...(draft.diagrams || {}) };
  if (key === "sequences") {
    const list = Array.isArray(diagrams.sequences) ? [...diagrams.sequences] : [];
    if (!Number.isInteger(index) || !list[index]) throw httpError(400, "Unknown sequence diagram.");
    list[index] = { ...list[index], code, edited: true };
    diagrams.sequences = list;
  } else {
    diagrams[key] = { code, edited: true };
  }
  draft.diagrams = diagrams;
  draft.revision += 1;
  draft.markModified("diagrams");
  await draft.save();
  await touchProject(project);

  const reqs = await latestApprovedRequirements(project._id);
  res.json(detail(draft, reqs?.version));
});

/** POST /api/projects/:projectId/design/draft/diagrams/reset  { key, index? } — discard a manual edit. */
const resetDiagram = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await editableDraft(project._id);
  const { key, index } = req.body || {};
  if (!DIAGRAM_KEYS.includes(key)) throw httpError(400, `Unknown diagram "${key}"`);

  const fresh = buildDiagrams(draft.design || {}, {}, new Set(), []);
  const diagrams = { ...(draft.diagrams || {}) };
  if (key === "sequences") {
    const list = Array.isArray(diagrams.sequences) ? [...diagrams.sequences] : [];
    if (!Number.isInteger(index) || !fresh.sequences[index]) throw httpError(400, "Unknown sequence diagram.");
    list[index] = fresh.sequences[index];
    diagrams.sequences = list;
  } else {
    diagrams[key] = fresh[key];
  }
  draft.diagrams = diagrams;
  draft.revision += 1;
  draft.markModified("diagrams");
  await draft.save();

  const reqs = await latestApprovedRequirements(project._id);
  res.json(detail(draft, reqs?.version));
});

const MAX_INSTRUCTION = 1000;
const editKey = (target, index) => (Number.isInteger(index) ? `${target}:${index}` : target);

const draftRequirements = async (draft) => {
  const reqSet = await RequirementSet.findById(draft.requirementSet);
  if (!reqSet) throw httpError(409, "The requirements this design was built from no longer exist. Generate a new design.");
  return reqSet.requirements;
};

/**
 * PUT /api/projects/:projectId/design/draft/section  { target, index?, value, source?, instruction? }
 * Replace one part of the structured design (a form edit, or an accepted AI edit) and rebuild
 * the diagrams, schema code and coverage from it.
 */
const saveSection = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await editableDraft(project._id);
  const { target, index, value } = req.body || {};
  const source = req.body?.source === "ai" ? "ai" : "manual";
  const requirements = await draftRequirements(draft);

  const out = editing.applyEdit({ design: draft.design || {}, diagrams: draft.diagrams, requirements, targetKey: target, index, value });
  draft.design = out.design;
  draft.diagrams = out.diagrams;
  draft.schemaCode = out.schemaCode;
  draft.coverage = out.coverage;
  draft.warnings = out.warnings;
  draft.edits = {
    ...(draft.edits || {}),
    [editKey(target, index)]: {
      by: source,
      at: new Date(),
      instruction: source === "ai" ? String(req.body?.instruction || "").slice(0, MAX_INSTRUCTION) : "",
    },
  };
  draft.revision += 1;
  ["design", "diagrams", "schemaCode", "coverage", "edits"].forEach((f) => draft.markModified(f));
  await draft.save();
  await touchProject(project);

  const reqs = await latestApprovedRequirements(project._id);
  res.json(detail(draft, reqs?.version));
});

/**
 * POST /api/projects/:projectId/design/draft/ai-edit  { diagram, index?, instruction }
 * Ask the AI to change the data a diagram is drawn from. Returns a preview only; the client
 * saves it through saveSection when the user accepts.
 */
const aiEditDiagram = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await editableDraft(project._id);
  const { diagram, index } = req.body || {};
  const instruction = String(req.body?.instruction || "").trim();
  if (instruction.length < 4) throw httpError(400, "Describe the change you want.");
  if (instruction.length > MAX_INSTRUCTION) throw httpError(400, `Keep the instruction under ${MAX_INSTRUCTION} characters.`);
  const requirements = await draftRequirements(draft);
  const design = draft.design || {};

  const proposal = await editing.proposeAiEdit({ design, requirements, diagramKey: diagram, index, instruction });
  if (JSON.stringify(proposal.value) === JSON.stringify(proposal.current) || !proposal.changes.length) {
    throw httpError(422, "The AI could not apply that to this diagram. Try describing the change differently.");
  }
  let out;
  try {
    out = editing.applyEdit({ design, diagrams: draft.diagrams, requirements, targetKey: proposal.targetKey, index, value: proposal.value });
  } catch (e) {
    if (e.status === 400) throw httpError(422, `The AI's change was not usable (${e.message}). Try again or rephrase.`);
    throw e;
  }
  const before = draft.coverage || { percent: 0, uncovered: [] };
  const wasUncovered = new Set(before.uncovered || []);
  const nowUncovered = new Set(out.coverage.uncovered);
  const after = editing.diagramCode(out.diagrams, diagram, index);
  if (!after) throw httpError(422, "The AI's change could not be drawn. Try again or rephrase.");

  res.json({
    diagram,
    index: Number.isInteger(index) ? index : null,
    target: proposal.targetKey,
    targetLabel: out.target.label,
    instruction,
    changes: proposal.changes,
    value: out.value,
    before: editing.diagramCode(draft.diagrams, diagram, index),
    after,
    replacesManualCode: out.target.diagrams.some((k) =>
      k === "sequences" ? !!draft.diagrams?.sequences?.[index]?.edited : !!draft.diagrams?.[k]?.edited
    ),
    coverage: {
      before: before.percent ?? 0,
      after: out.coverage.percent,
      gained: [...wasUncovered].filter((id) => !nowUncovered.has(id)),
      lost: [...nowUncovered].filter((id) => !wasUncovered.has(id)),
    },
    newWarnings: out.warnings.filter((w) => !(draft.warnings || []).includes(w)),
  });
});

/** POST /api/projects/:projectId/design/approve */
const approveDesign = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await reconcileInterrupted(await getDraft(project._id));
  if (!draft) throw httpError(409, "There is no design draft to approve.");
  if (draft.generation.status === "running") throw httpError(409, "Wait for generation to finish before approving.");
  if (draft.generation.status !== "completed") {
    throw httpError(400, "Some design sections failed. Retry them before approving.");
  }
  if (draft.baseFingerprint && fingerprint(draft) === draft.baseFingerprint) {
    throw httpError(409, `No changes since design v${draft.basedOnVersion}. Edit or regenerate something first, or discard this draft.`);
  }
  const reqs = await latestApprovedRequirements(project._id);
  if (reqs && reqs.version > draft.requirementsVersion) {
    throw httpError(
      409,
      `This design was built from requirements v${draft.requirementsVersion}, but v${reqs.version} is now approved. Generate a new design first.`
    );
  }

  const latest = await getLatestApproved(project._id);
  draft.status = "approved";
  draft.version = (latest?.version || 0) + 1;
  draft.approvedAt = new Date();
  await draft.save();
  await touchProject(project);
  res.json(detail(draft, reqs?.version));
});

/** POST /api/projects/:projectId/design/revise — new draft copied from the latest approved design. */
const reviseDesign = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const reqs = await latestApprovedRequirements(project._id);
  const existing = await getDraft(project._id);
  if (existing) return res.json(detail(existing, reqs?.version));

  const approved = await getLatestApproved(project._id);
  if (!approved) throw httpError(409, "Nothing to revise yet. Generate and approve a design first.");

  const draft = await DesignSet.create({
    project: project._id,
    status: "draft",
    basedOnVersion: approved.version,
    baseFingerprint: fingerprint(approved),
    requirementsVersion: approved.requirementsVersion,
    requirementSet: approved.requirementSet,
    generation: approved.generation,
    design: approved.design,
    diagrams: approved.diagrams,
    schemaCode: approved.schemaCode,
    coverage: approved.coverage,
    warnings: approved.warnings,
    edits: approved.edits || {},
  });
  res.status(201).json(detail(draft, reqs?.version));
});

/** DELETE /api/projects/:projectId/design/draft */
const discardDesignDraft = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await getDraft(project._id);
  if (!draft) throw httpError(404, "There is no design draft to discard.");
  draft.status = "discarded";
  await draft.save();
  res.status(204).end();
});

module.exports = {
  getDesign,
  getDesignSet,
  generateDesign,
  regenerateSection,
  saveDiagram,
  resetDiagram,
  saveSection,
  aiEditDiagram,
  approveDesign,
  reviseDesign,
  discardDesignDraft,
};
