const crypto = require("crypto");
const mongoose = require("mongoose");
const Project = require("../models/Project");
const RequirementSet = require("../models/RequirementSet");
const DesignSet = require("../models/DesignSet");
const DevelopmentSet = require("../models/DevelopmentSet");
const TestingSet = require("../models/TestingSet");
const DeploymentSet = require("../models/DeploymentSet");
const { initialSteps, runAssessment } = require("../services/deployment/deploymentPipeline");
const { assessReadiness } = require("../services/deployment/readiness");
const { effectiveChecks, applyOverride, applyChecklist } = require("../services/deployment/overrides");

const runningJobs = new Set();
const httpError = (status, message) => Object.assign(new Error(message), { status });

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error(`[deployment] ${req.method} ${req.originalUrl}:`, error.message);
    res.status(status).json({ error: error.message || "Internal server error" });
  }
};

const loadProject = async (id) => {
  if (!mongoose.isValidObjectId(id)) throw httpError(404, "Project not found");
  const project = await Project.findById(id);
  if (!project) throw httpError(404, "Project not found");
  return project;
};

const latest = (Model, projectId) => Model.findOne({ project: projectId, status: "approved" }).sort({ version: -1 });
const getDraft = (projectId) => DeploymentSet.findOne({ project: projectId, status: "draft" });

const inputs = async (projectId) => {
  const [reqs, design, dev, test] = await Promise.all([
    latest(RequirementSet, projectId),
    latest(DesignSet, projectId),
    latest(DevelopmentSet, projectId),
    latest(TestingSet, projectId),
  ]);
  return { reqs, design, dev, test };
};

const fingerprint = (set) =>
  crypto
    .createHash("sha1")
    .update(JSON.stringify({ sha: set.commit?.sha, test: set.testingVersion, score: set.readiness?.score, decision: set.readiness?.decision, checks: (set.checks || []).map((c) => [c.id, c.status]), overrides: Object.keys(set.overrides || {}).sort() }))
    .digest("hex");

const reconcile = async (set) => {
  if (!set || set.generation?.status !== "running" || runningJobs.has(String(set._id))) return set;
  set.generation.status = "failed";
  set.generation.finishedAt = new Date();
  set.generation.steps.forEach((s) => {
    if (s.status === "running" || s.status === "pending") {
      s.status = "failed";
      s.error = "Interrupted (server restarted). Run the assessment again.";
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
    testingVersion: set.testingVersion,
    commit: set.commit,
    generationStatus: set.generation?.status,
    score: set.readiness?.score ?? null,
    decision: set.readiness?.decision ?? null,
    createdAt: set.createdAt,
    updatedAt: set.updatedAt,
    approvedAt: set.approvedAt,
  };

const detail = (set, ctx) =>
  set && {
    ...summary(set),
    basedOnVersion: set.basedOnVersion,
    requirementsVersion: set.requirementsVersion,
    designVersion: set.designVersion,
    developmentVersion: set.developmentVersion,
    repository: set.repository,
    generation: set.generation,
    checks: set.checks,
    audit: set.audit,
    readiness: set.readiness,
    report: set.report,
    suggestedFiles: set.suggestedFiles,
    environment: set.environment,
    warnings: set.warnings,
    approval: set.approval,
    overrides: set.overrides || {},
    checklistProgress: set.checklistProgress || {},
    stale: (ctx.test && ctx.test.version > set.testingVersion) || (ctx.dev && ctx.dev.version > set.developmentVersion),
    unchanged: set.status === "draft" && !!set.baseFingerprint && set.generation?.status !== "running" && fingerprint(set) === set.baseFingerprint,
  };

const getDeployment = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const ctx = await inputs(project._id);
  const [draftRaw, approved, history] = await Promise.all([
    getDraft(project._id),
    latest(DeploymentSet, project._id),
    DeploymentSet.find({ project: project._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .select("status version testingVersion commit generation.status readiness.score readiness.decision createdAt updatedAt approvedAt"),
  ]);
  const draft = await reconcile(draftRaw);
  res.json({
    draft: detail(draft, ctx),
    approved: detail(approved, ctx),
    history: history.map(summary),
    inputs: {
      testing: ctx.test ? { version: ctx.test.version, passRate: ctx.test.summary?.passRate ?? null } : null,
      development: ctx.dev ? { version: ctx.dev.version, commit: ctx.dev.commit, repository: ctx.dev.repository } : null,
    },
  });
});

const getDeploymentSet = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  if (!mongoose.isValidObjectId(req.params.setId)) throw httpError(404, "Version not found");
  const set = await DeploymentSet.findOne({ _id: req.params.setId, project: project._id });
  if (!set) throw httpError(404, "Version not found");
  res.json(detail(set, await inputs(project._id)));
});

/** POST /deployment/assess — run checks, audit, readiness and report for the tested commit. */
const assess = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const ctx = await inputs(project._id);
  if (!ctx.reqs || !ctx.design || !ctx.dev || !ctx.test) throw httpError(409, "Approve the requirements, design, code review and tests first.");
  const existing = await reconcile(await getDraft(project._id));
  if (existing?.generation.status === "running") throw httpError(409, "An assessment is already running.");
  if (existing) {
    existing.status = "discarded";
    await existing.save();
  }
  const base = await latest(DeploymentSet, project._id);
  const draft = await DeploymentSet.create({
    project: project._id,
    status: "draft",
    basedOnVersion: base?.version ?? null,
    baseFingerprint: base ? fingerprint(base) : "",
    requirementsVersion: ctx.reqs.version,
    designVersion: ctx.design.version,
    developmentVersion: ctx.dev.version,
    testingVersion: ctx.test.version,
    testingSet: ctx.test._id,
    repository: ctx.test.repository,
    commit: ctx.test.commit,
    generation: { status: "running", steps: initialSteps(), startedAt: new Date() },
  });
  project.updatedAt = new Date();
  await project.save();

  const id = String(draft._id);
  runningJobs.add(id);
  runAssessment(id, {
    projectName: project.name,
    requirements: ctx.reqs.requirements,
    design: ctx.design.design,
    development: {
      findings: ctx.dev.findings,
      requirementMap: ctx.dev.requirementMap,
      routes: ctx.dev.routes,
      // code size, for the code-health score
      summary: ctx.dev.summary,
      inventory: ctx.dev.inventory ? { totalLines: ctx.dev.inventory.totalLines } : null,
    },
    testing: { summary: ctx.test.summary, coverage: ctx.test.coverage, analyses: ctx.test.analyses },
  })
    .catch((e) => console.error(`[deployment] job ${id} crashed:`, e.message))
    .finally(() => runningJobs.delete(id));
  res.status(202).json(detail(draft, ctx));
});

/** POST /deployment/approve  { acceptRisks?: boolean, reason?: string } */
const approve = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const ctx = await inputs(project._id);
  const draft = await reconcile(await getDraft(project._id));
  if (!draft) throw httpError(409, "There is no assessment to approve.");
  if (draft.generation.status === "running") throw httpError(409, "Wait for the assessment to finish.");
  if (!draft.readiness) throw httpError(400, "The assessment did not complete. Run it again.");
  if ((ctx.test && ctx.test.version > draft.testingVersion) || (ctx.dev && ctx.dev.version > draft.developmentVersion)) {
    throw httpError(409, "The code review or tests changed after this assessment. Run it again.");
  }
  if (draft.baseFingerprint && fingerprint(draft) === draft.baseFingerprint) {
    throw httpError(409, `No changes since assessment v${draft.basedOnVersion}.`);
  }
  const reason = String(req.body?.reason || "").trim().slice(0, 2000);
  if (draft.readiness.decision === "no-go" && (!req.body?.acceptRisks || reason.length < 10)) {
    throw httpError(400, "This release is a NO-GO. To approve it anyway, accept the risks and give a reason (at least 10 characters).");
  }
  const prev = await latest(DeploymentSet, project._id);
  draft.status = "approved";
  draft.version = (prev?.version || 0) + 1;
  draft.approvedAt = new Date();
  draft.approval = { acceptedRisks: draft.readiness.decision === "no-go", reason };
  await draft.save();
  project.updatedAt = new Date();
  await project.save();
  res.json(detail(draft, ctx));
});

// ─── manual decisions ──────────────────────────────────────────────────
/** Recompute readiness for a set from its own inputs (the versions it was assessed against). */
const recompute = async (set) => {
  const [development, testing, reqSet] = await Promise.all([
    DevelopmentSet.findOne({ project: set.project, version: set.developmentVersion, status: "approved" }),
    TestingSet.findById(set.testingSet),
    RequirementSet.findOne({ project: set.project, version: set.requirementsVersion, status: "approved" }),
  ]);
  const readiness = assessReadiness({
    checks: effectiveChecks(set.checks, set.overrides),
    audit: set.audit || { counts: {}, vulnerabilities: [], runs: [] },
    development,
    testing,
    requirements: reqSet?.requirements,
  });
  readiness.overridden = Object.keys(set.overrides || {}).length;
  set.readiness = readiness;
  set.markModified("readiness");
};

/** PUT /deployment/draft/checks/:checkId { status: "resolved" | "not-applicable" | null, reason } */
const overrideCheck = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await reconcile(await getDraft(project._id));
  if (!draft) {
    const approved = await latest(DeploymentSet, project._id);
    throw httpError(409, approved ? `Assessment v${approved.version} is approved and read-only. Start a revision to change it.` : "Run an assessment first.");
  }
  if (draft.generation.status === "running") throw httpError(409, "Wait for the assessment to finish.");
  if (!draft.readiness) throw httpError(400, "The assessment did not complete. Run it again.");
  draft.overrides = applyOverride(draft.checks, draft.overrides, req.params.checkId, req.body);
  draft.markModified("overrides");
  await recompute(draft);
  await draft.save();
  res.json(detail(draft, await inputs(project._id)));
});

/** PUT /deployment/sets/:setId/checklist/:index { done, note } — progress can be tracked after approval too. */
const updateChecklist = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  if (!mongoose.isValidObjectId(req.params.setId)) throw httpError(404, "Assessment not found.");
  const set = await DeploymentSet.findOne({ _id: req.params.setId, project: project._id, status: { $ne: "discarded" } });
  if (!set) throw httpError(404, "Assessment not found.");
  set.checklistProgress = applyChecklist(set.report?.checklist, set.checklistProgress, req.params.index, req.body);
  set.markModified("checklistProgress");
  await set.save();
  res.json(detail(set, await inputs(project._id)));
});

/** POST /deployment/revise — new draft copied from the approved assessment, to change manual decisions. */
const revise = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const ctx = await inputs(project._id);
  const existing = await getDraft(project._id);
  if (existing) return res.json(detail(existing, ctx));
  const approved = await latest(DeploymentSet, project._id);
  if (!approved) throw httpError(409, "Nothing to revise yet. Run and approve an assessment first.");
  const copy = approved.toObject();
  ["_id", "__v", "createdAt", "updatedAt", "approvedAt", "version", "approval"].forEach((k) => delete copy[k]);
  const draft = await DeploymentSet.create({ ...copy, status: "draft", basedOnVersion: approved.version, baseFingerprint: fingerprint(approved) });
  res.status(201).json(detail(draft, ctx));
});

const discard = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await getDraft(project._id);
  if (!draft) throw httpError(404, "There is no assessment draft to discard.");
  draft.status = "discarded";
  await draft.save();
  res.status(204).end();
});

module.exports = { getDeployment, getDeploymentSet, assess, approve, discard, overrideCheck, updateChecklist, revise };
