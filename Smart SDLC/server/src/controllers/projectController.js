const crypto = require("crypto");
const mongoose = require("mongoose");
const Project = require("../models/Project");
const RequirementSet = require("../models/RequirementSet");
const DesignSet = require("../models/DesignSet");
const DevelopmentSet = require("../models/DevelopmentSet");
const TestingSet = require("../models/TestingSet");
const DeploymentSet = require("../models/DeploymentSet");
const Issue = require("../models/Issue");
const MaintenanceState = require("../models/MaintenanceState");
const { parseFile } = require("../services/fileParser");
const { generateFromText, rescoreSemantic } = require("../services/requirementsPipeline");
const { refreshQuality } = require("../services/qualityService");
const { computeImpact } = require("../services/impact");
const { isUpstreamLlmError } = require("../utils/llmErrors");

const PHASES = ["requirements", "design", "development", "testing", "deployment", "maintenance"];
const MIN_TEXT_LENGTH = 40;
const MAX_SOURCE_TEXT = 100000;

const httpError = (status, message) => Object.assign(new Error(message), { status });

const wordCount = (text = "") => String(text).trim().split(/\s+/).filter(Boolean).length;

const loadProject = async (id) => {
  if (!mongoose.isValidObjectId(id)) throw httpError(404, "Project not found");
  const project = await Project.findById(id);
  if (!project) throw httpError(404, "Project not found");
  return project;
};

const getDraft = (projectId) => RequirementSet.findOne({ project: projectId, status: "draft" });

const getLatestApproved = (projectId) =>
  RequirementSet.findOne({ project: projectId, status: "approved" }).sort({ version: -1 });

const counts = (requirements = {}) => ({
  functional: (requirements.functional_requirements || []).length,
  nonFunctional: (requirements.non_functional_requirements || []).length,
});

/** Lightweight row for history lists (no requirement bodies). */
const setSummary = (set) =>
  set && {
    id: set._id,
    status: set.status,
    version: set.version,
    basedOnVersion: set.basedOnVersion,
    revision: set.revision,
    source: set.source,
    domain: set.domain,
    counts: counts(set.requirements),
    qualityScore: set.requirements?.qualityScorecard?.overall ?? null,
    createdAt: set.createdAt,
    updatedAt: set.updatedAt,
    approvedAt: set.approvedAt,
  };

/**
 * Fingerprint of the user-owned content of a requirement set (ids, wording, priority,
 * category). Derived fields such as quality signals are ignored.
 */
const fingerprint = (requirements = {}) => {
  const pick = (list = []) =>
    list.map((r) => [r.id, String(r.description || "").trim(), r.priority, r.category, r.subcategory]);
  return crypto
    .createHash("sha1")
    .update(JSON.stringify([pick(requirements.functional_requirements), pick(requirements.non_functional_requirements)]))
    .digest("hex");
};

/** True when a draft has the same content as the approved version it was based on. */
const isUnchangedDraft = (set) =>
  !!set && set.status === "draft" && !!set.baseFingerprint && fingerprint(set.requirements) === set.baseFingerprint;

/** Drafts created before baseFingerprint existed: fill it in from their base version. */
const ensureBaseFingerprint = async (draft) => {
  if (!draft || draft.baseFingerprint || !draft.basedOnVersion) return draft;
  const base = await RequirementSet.findOne({ project: draft.project, status: "approved", version: draft.basedOnVersion });
  if (base) {
    draft.baseFingerprint = fingerprint(base.requirements);
    await draft.save();
  }
  return draft;
};

/** Full set for viewing/editing. */
const setDetail = (set) =>
  set && {
    ...setSummary(set),
    unchanged: isUnchangedDraft(set),
    autoDetection: set.autoDetection,
    // Quality signals are derived data: recompute so sets saved under older rules show current scores.
    requirements: refreshQuality(set.requirements),
  };

/**
 * Phase gating: a phase unlocks when the previous phase has an approved output.
 *   Requirements → always open
 *   Design       → needs approved requirements
 *   Development  → needs an approved design
 */
const computePhases = ({ draft, approved, designDraft, designApproved, devDraft, devApproved, testDraft, testApproved, deployDraft, deployApproved, issueCounts }) => {
  const requirementsStatus = approved ? "approved" : draft ? "draft" : "not_started";
  return PHASES.map((key, index) => {
    if (key === "requirements") {
      return {
        key,
        status: requirementsStatus,
        approvedVersion: approved?.version ?? null,
        hasDraft: !!draft,
      };
    }
    if (key === "design") {
      if (!approved) return { key, status: "locked" };
      const base = { key, inputVersion: approved.version, hasDraft: !!designDraft };
      if (designApproved) {
        return {
          ...base,
          status: "approved",
          approvedVersion: designApproved.version,
          // requirements moved on since this design was approved
          stale: approved.version > designApproved.requirementsVersion,
          generating: designDraft?.generation?.status === "running",
        };
      }
      if (designDraft) {
        return { ...base, status: designDraft.generation?.status === "running" ? "generating" : "draft" };
      }
      return { ...base, status: "ready" };
    }
    if (key === "development") {
      if (!designApproved) return { key, status: "locked", order: index + 1 };
      const base = { key, inputVersion: designApproved.version, hasDraft: !!devDraft };
      if (devApproved) {
        return {
          ...base,
          status: "approved",
          approvedVersion: devApproved.version,
          stale:
            (approved && approved.version > devApproved.requirementsVersion) || designApproved.version > devApproved.designVersion,
          generating: devDraft?.generation?.status === "running",
        };
      }
      if (devDraft) return { ...base, status: devDraft.generation?.status === "running" ? "generating" : "draft" };
      return { ...base, status: "ready" };
    }
    if (key === "testing") {
      if (!devApproved) return { key, status: "locked", order: index + 1 };
      const busy = (t) => t?.generation?.status === "running" || t?.run?.status === "running";
      const base = { key, inputVersion: devApproved.version, hasDraft: !!testDraft };
      if (testApproved) {
        return {
          ...base,
          status: "approved",
          approvedVersion: testApproved.version,
          stale: devApproved.version > testApproved.developmentVersion,
          generating: busy(testDraft),
        };
      }
      if (testDraft) return { ...base, status: busy(testDraft) ? "generating" : "draft" };
      return { ...base, status: "ready" };
    }
    if (key === "deployment") {
      if (!testApproved) return { key, status: "locked", order: index + 1 };
      const base = { key, inputVersion: testApproved.version, hasDraft: !!deployDraft };
      if (deployApproved) {
        return {
          ...base,
          status: "approved",
          approvedVersion: deployApproved.version,
          decision: deployApproved.readiness?.decision || null,
          stale: testApproved.version > deployApproved.testingVersion,
          generating: deployDraft?.generation?.status === "running",
        };
      }
      if (deployDraft) return { ...base, status: deployDraft.generation?.status === "running" ? "generating" : "draft" };
      return { ...base, status: "ready" };
    }
    if (key === "maintenance") {
      if (!deployApproved) return { key, status: "locked", order: index + 1 };
      const total = issueCounts?.total || 0;
      return total
        ? { key, status: "active", inputVersion: deployApproved.version, openIssues: issueCounts.open || 0, totalIssues: total }
        : { key, status: "ready", inputVersion: deployApproved.version };
    }
    return { key, status: "locked", order: index + 1 };
  });
};

/**
 * One headline number per phase for the lifecycle pipeline banner, from the latest approved
 * version of each phase.
 */
const withMetrics = (phases, s) => {
  const reqCount = s.approved
    ? (s.approved.requirements?.functional_requirements?.length || 0) + (s.approved.requirements?.non_functional_requirements?.length || 0)
    : null;
  const metric = {
    requirements: reqCount != null ? { value: reqCount, label: "requirements" } : null,
    design: s.designApproved?.coverage?.percent != null ? { value: `${s.designApproved.coverage.percent}%`, label: "coverage" } : null,
    development: s.devApproved?.summary?.openFindings != null
      ? (() => {
          const sev = s.devApproved.summary.bySeverity || {};
          return { value: s.devApproved.summary.openFindings, label: "open findings", tone: sev.critical ? "bad" : sev.high ? "warn" : "good" };
        })()
      : null,
    testing: s.testApproved?.summary?.passRate != null ? { value: `${s.testApproved.summary.passRate}%`, label: "tests pass", tone: s.testApproved.summary.passRate >= 90 ? "good" : s.testApproved.summary.passRate >= 60 ? "warn" : "bad" } : null,
    deployment: s.deployApproved?.readiness?.decision
      ? {
          value: `${{ go: "GO", "go-with-risks": "RISKY", "no-go": "NO-GO" }[s.deployApproved.readiness.decision]} ${s.deployApproved.readiness.score ?? ""}`.trim(),
          label: "readiness",
          tone: { go: "good", "go-with-risks": "warn", "no-go": "bad" }[s.deployApproved.readiness.decision],
        }
      : null,
    maintenance: s.issueCounts?.total ? { value: s.issueCounts.open, label: "open issues", tone: s.issueCounts.open ? "warn" : "good" } : null,
  };
  return phases.map((p) => ({ ...p, metric: metric[p.key] || null }));
};

/** Current draft + latest approved of each phase for one project. */
const loadPhaseState = async (projectId) => {
  const [draft, approved, designDraft, designApproved, devDraft, devApproved, testDraft, testApproved, deployDraft, deployApproved, total, open] = await Promise.all([
    getDraft(projectId),
    getLatestApproved(projectId),
    DesignSet.findOne({ project: projectId, status: "draft" }).select("generation.status requirementsVersion"),
    DesignSet.findOne({ project: projectId, status: "approved" }).sort({ version: -1 }).select("version requirementsVersion coverage.percent"),
    DevelopmentSet.findOne({ project: projectId, status: "draft" }).select("generation.status"),
    DevelopmentSet.findOne({ project: projectId, status: "approved" })
      .sort({ version: -1 })
      .select("version requirementsVersion designVersion summary.bySeverity summary.openFindings"),
    TestingSet.findOne({ project: projectId, status: "draft" }).select("generation.status run.status"),
    TestingSet.findOne({ project: projectId, status: "approved" }).sort({ version: -1 }).select("version developmentVersion summary.passRate summary.executed"),
    DeploymentSet.findOne({ project: projectId, status: "draft" }).select("generation.status"),
    DeploymentSet.findOne({ project: projectId, status: "approved" }).sort({ version: -1 }).select("version testingVersion readiness.decision readiness.score"),
    Issue.countDocuments({ project: projectId }),
    Issue.countDocuments({ project: projectId, state: { $in: ["open", "in_progress"] } }),
  ]);
  return { draft, approved, designDraft, designApproved, devDraft, devApproved, testDraft, testApproved, deployDraft, deployApproved, issueCounts: { total, open } };
};

const projectSummary = (project, state = {}) => ({
  id: project._id,
  name: project.name,
  description: project.description,
  domain: project.domain,
  createdAt: project.createdAt,
  updatedAt: project.updatedAt,
  requirements: {
    status: state.approved ? "approved" : state.draft ? "draft" : "not_started",
    approvedVersion: state.approved?.version ?? null,
    hasDraft: !!state.draft,
    counts: counts((state.draft || state.approved)?.requirements),
  },
  repository: project.repository?.name
    ? { owner: project.repository.owner, name: project.repository.name, branch: project.repository.branch }
    : null,
  phases: withMetrics(computePhases(state), state),
});

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    const status = error.status || (isUpstreamLlmError(error.message) ? 503 : 500);
    if (status >= 500) console.error(`[projects] ${req.method} ${req.originalUrl}:`, error.message);
    res.status(status).json({ error: error.message || "Internal server error" });
  }
};

// ─── Projects ──────────────────────────────────────────────────────────

/** GET /api/projects */
const listProjects = handle(async (req, res) => {
  const projects = await Project.find().sort({ updatedAt: -1 }).lean();
  const ids = projects.map((p) => p._id);
  const sets = await RequirementSet.find({ project: { $in: ids }, status: { $in: ["draft", "approved"] } })
    .select("project status version requirements.functional_requirements requirements.non_functional_requirements")
    .lean();

  const designs = await DesignSet.find({ project: { $in: ids }, status: { $in: ["draft", "approved"] } })
    .select("project status version requirementsVersion generation.status coverage.percent")
    .lean();

  const devs = await DevelopmentSet.find({ project: { $in: ids }, status: { $in: ["draft", "approved"] } })
    .select("project status version requirementsVersion designVersion generation.status summary.bySeverity summary.openFindings")
    .lean();

  const testSets = await TestingSet.find({ project: { $in: ids }, status: { $in: ["draft", "approved"] } })
    .select("project status version developmentVersion generation.status run.status summary.passRate summary.executed")
    .lean();

  const deploys = await DeploymentSet.find({ project: { $in: ids }, status: { $in: ["draft", "approved"] } })
    .select("project status version testingVersion generation.status readiness.decision readiness.score")
    .lean();

  const byProject = new Map();
  const entryFor = (projectId) => {
    const key = String(projectId);
    if (!byProject.has(key)) byProject.set(key, {});
    return byProject.get(key);
  };
  const issueAgg = await Issue.aggregate([
    { $match: { project: { $in: ids } } },
    { $group: { _id: "$project", total: { $sum: 1 }, open: { $sum: { $cond: [{ $in: ["$state", ["open", "in_progress"]] }, 1, 0] } } } },
  ]);
  for (const a of issueAgg) entryFor(a._id).issueCounts = { total: a.total, open: a.open };
  for (const d of deploys) {
    const entry = entryFor(d.project);
    if (d.status === "draft") entry.deployDraft = d;
    if (d.status === "approved" && (!entry.deployApproved || d.version > entry.deployApproved.version)) entry.deployApproved = d;
  }
  for (const t of testSets) {
    const entry = entryFor(t.project);
    if (t.status === "draft") entry.testDraft = t;
    if (t.status === "approved" && (!entry.testApproved || t.version > entry.testApproved.version)) entry.testApproved = t;
  }
  for (const d of devs) {
    const entry = entryFor(d.project);
    if (d.status === "draft") entry.devDraft = d;
    if (d.status === "approved" && (!entry.devApproved || d.version > entry.devApproved.version)) entry.devApproved = d;
  }
  for (const s of sets) {
    const entry = entryFor(s.project);
    if (s.status === "draft") entry.draft = s;
    if (s.status === "approved" && (!entry.approved || s.version > entry.approved.version)) entry.approved = s;
  }
  for (const d of designs) {
    const entry = entryFor(d.project);
    if (d.status === "draft") entry.designDraft = d;
    if (d.status === "approved" && (!entry.designApproved || d.version > entry.designApproved.version)) entry.designApproved = d;
  }

  res.json(projects.map((p) => projectSummary(p, byProject.get(String(p._id)) || {})));
});

/** POST /api/projects  { name, description? } */
const createProject = handle(async (req, res) => {
  const name = String(req.body?.name || "").trim();
  const description = String(req.body?.description || "").trim();
  if (!name) throw httpError(400, "Project name is required");
  if (name.length > 120) throw httpError(400, "Project name must be 120 characters or fewer");

  const project = await Project.create({ name, description });
  res.status(201).json(projectSummary(project, {}));
});

/** GET /api/projects/:projectId */
const getProject = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  res.json(projectSummary(project, await loadPhaseState(project._id)));
});

/** PATCH /api/projects/:projectId  { name?, description? } */
const updateProject = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  if (typeof req.body?.name === "string") {
    const name = req.body.name.trim();
    if (!name) throw httpError(400, "Project name is required");
    project.name = name;
  }
  if (typeof req.body?.description === "string") project.description = req.body.description.trim();
  await project.save();
  res.json(projectSummary(project, await loadPhaseState(project._id)));
});

/** DELETE /api/projects/:projectId — removes the project and all its requirement sets. */
const deleteProject = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  await RequirementSet.deleteMany({ project: project._id });
  await DesignSet.deleteMany({ project: project._id });
  await DevelopmentSet.deleteMany({ project: project._id });
  await TestingSet.deleteMany({ project: project._id });
  await DeploymentSet.deleteMany({ project: project._id });
  await Issue.deleteMany({ project: project._id });
  await MaintenanceState.deleteMany({ project: project._id });
  await project.deleteOne();
  res.status(204).end();
});

// ─── Requirements phase ────────────────────────────────────────────────

/** GET /api/projects/:projectId/requirements — current draft, latest approved, and history. */
const getRequirements = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const [draft, approved, history] = await Promise.all([
    getDraft(project._id),
    getLatestApproved(project._id),
    RequirementSet.find({ project: project._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .select("-sourceText"),
  ]);

  await ensureBaseFingerprint(draft);

  res.json({
    draft: setDetail(draft),
    approved: setDetail(approved),
    history: history.map(setSummary),
  });
});

/** GET /api/projects/:projectId/requirements/sets/:setId — any version, read-only view. */
const getRequirementSet = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  if (!mongoose.isValidObjectId(req.params.setId)) throw httpError(404, "Version not found");
  const set = await RequirementSet.findOne({ _id: req.params.setId, project: project._id });
  if (!set) throw httpError(404, "Version not found");
  res.json(setDetail(set));
});

/**
 * POST /api/projects/:projectId/requirements/generate
 * multipart: file (pdf/docx) OR text; optional domain.
 * Replaces the current draft (the old one is kept as "discarded" history).
 */
const generateRequirementsForProject = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const domain = typeof req.body?.domain === "string" ? req.body.domain.trim() : "";

  let text;
  let source;
  if (req.file) {
    text = await parseFile(req.file).catch((err) => {
      throw httpError(400, err.message);
    });
    source = { type: "file", filename: req.file.originalname };
  } else {
    text = String(req.body?.text || "");
    source = { type: "text", filename: "" };
  }

  if (!text || text.trim().length < MIN_TEXT_LENGTH) {
    throw httpError(
      400,
      req.file
        ? "No usable text could be extracted from the file"
        : `Please enter at least ${MIN_TEXT_LENGTH} characters describing the project`
    );
  }
  source.wordCount = wordCount(text);

  const result = await generateFromText(text, domain);
  const approved = await getLatestApproved(project._id);

  await RequirementSet.updateMany({ project: project._id, status: "draft" }, { status: "discarded" });
  const draft = await RequirementSet.create({
    project: project._id,
    status: "draft",
    basedOnVersion: approved?.version ?? null,
    baseFingerprint: approved ? fingerprint(approved.requirements) : "",
    source,
    sourceText: text.slice(0, MAX_SOURCE_TEXT),
    domain: result.domain || "",
    autoDetection: result.autoDetection,
    requirements: result.requirements,
  });

  if (result.domain && result.domain !== project.domain) project.domain = result.domain;
  project.updatedAt = new Date();
  await project.save();

  res.status(201).json(setDetail(draft));
});

/**
 * PUT /api/projects/:projectId/requirements/draft
 * { functional_requirements, non_functional_requirements } — saves user edits.
 * Quality signals, scorecard and duplicate groups are recomputed server-side.
 */
const saveDraft = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await ensureBaseFingerprint(await getDraft(project._id));
  if (!draft) {
    const approved = await getLatestApproved(project._id);
    throw httpError(
      409,
      approved
        ? `Version ${approved.version} is approved and read-only. Start a revision to edit.`
        : "No draft to save. Generate requirements first."
    );
  }

  const fr = req.body?.functional_requirements;
  const nfr = req.body?.non_functional_requirements;
  if (!Array.isArray(fr) || !Array.isArray(nfr)) {
    throw httpError(400, "functional_requirements and non_functional_requirements must be arrays");
  }

  draft.requirements = await rescoreSemantic({
    functional_requirements: fr,
    non_functional_requirements: nfr,
    qualityReport: draft.requirements?.qualityReport,
  });
  draft.revision += 1;
  draft.markModified("requirements");
  await draft.save();

  project.updatedAt = new Date();
  await project.save();

  res.json(setDetail(draft));
});

/** POST /api/projects/:projectId/requirements/approve — freezes the draft as the next version. */
const approveDraft = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await ensureBaseFingerprint(await getDraft(project._id));
  if (!draft) throw httpError(409, "There is no draft to approve.");
  if (isUnchangedDraft(draft)) {
    throw httpError(
      409,
      `No changes since v${draft.basedOnVersion}. Edit the requirements first, or discard this draft.`
    );
  }

  const { functional, nonFunctional } = counts(draft.requirements);
  if (functional + nonFunctional === 0) throw httpError(400, "Cannot approve an empty requirement set.");
  const blank = [
    ...(draft.requirements.functional_requirements || []),
    ...(draft.requirements.non_functional_requirements || []),
  ].filter((r) => !String(r.description || "").trim());
  if (blank.length > 0) {
    throw httpError(400, `Fill in or delete requirements with no description: ${blank.map((r) => r.id).join(", ")}`);
  }

  const latest = await getLatestApproved(project._id);
  draft.status = "approved";
  draft.version = (latest?.version || 0) + 1;
  draft.approvedAt = new Date();
  await draft.save();

  project.updatedAt = new Date();
  await project.save();

  res.json(setDetail(draft));
});

/**
 * GET /api/projects/:projectId/requirements/impact
 * What approving the current draft would affect: the requirements that changed since the latest
 * approved version, and the design, code, tests, deployment blockers and issues linked to them.
 */
const getRequirementsImpact = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const [draft, approved] = await Promise.all([getDraft(project._id), getLatestApproved(project._id)]);
  if (!draft) throw httpError(409, "There is no draft to compare.");
  if (!approved) return res.json({ firstVersion: true, ...computeImpact({ approved: null, draft }) });

  const latestOf = (Model, select) =>
    Model.findOne({ project: project._id, status: "approved" }).sort({ version: -1 }).select(select).lean();
  const [design, dev, test, deploy, issues] = await Promise.all([
    latestOf(DesignSet, "version requirementsVersion coverage.rows"),
    latestOf(DevelopmentSet, "version requirementsVersion designVersion requirementMap findings"),
    latestOf(TestingSet, "version developmentVersion coverage.rows testCases results"),
    latestOf(DeploymentSet, "version testingVersion readiness.blockers"),
    Issue.find({ project: project._id }).select("state title triage.requirementIds").lean(),
  ]);
  res.json({ firstVersion: false, ...computeImpact({ approved, draft, design, dev, test, deploy, issues }) });
});

/** POST /api/projects/:projectId/requirements/revise — new draft copied from the latest approved version. */
const startRevision = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const existing = await getDraft(project._id);
  if (existing) return res.json(setDetail(existing));

  const approved = await getLatestApproved(project._id);
  if (!approved) throw httpError(409, "Nothing to revise yet. Generate and approve requirements first.");

  const draft = await RequirementSet.create({
    project: project._id,
    status: "draft",
    basedOnVersion: approved.version,
    baseFingerprint: fingerprint(approved.requirements),
    source: { type: "revision", filename: approved.source?.filename || "", wordCount: approved.source?.wordCount || 0 },
    sourceText: approved.sourceText,
    domain: approved.domain,
    autoDetection: approved.autoDetection,
    requirements: approved.requirements,
  });

  res.status(201).json(setDetail(draft));
});

/** DELETE /api/projects/:projectId/requirements/draft — throw away the current draft. */
const discardDraft = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await getDraft(project._id);
  if (!draft) throw httpError(404, "There is no draft to discard.");
  draft.status = "discarded";
  await draft.save();
  res.status(204).end();
});

module.exports = {
  listProjects,
  createProject,
  getProject,
  updateProject,
  deleteProject,
  getRequirements,
  getRequirementSet,
  generateRequirementsForProject,
  saveDraft,
  approveDraft,
  getRequirementsImpact,
  startRevision,
  discardDraft,
  // shared with the Maintenance phase (adding recommended requirements to a draft)
  requirementsFingerprint: fingerprint,
};
