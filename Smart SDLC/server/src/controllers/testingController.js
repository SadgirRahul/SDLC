const crypto = require("crypto");
const mongoose = require("mongoose");
const Project = require("../models/Project");
const RequirementSet = require("../models/RequirementSet");
const DesignSet = require("../models/DesignSet");
const DevelopmentSet = require("../models/DevelopmentSet");
const TestingSet = require("../models/TestingSet");
const { GENERATE_STEPS, RUN_STEPS, steps, runGeneration, runOnGithub } = require("../services/testing/testingPipeline");
const wf = require("../services/testing/workflow");
const github = require("../services/github");
const editing = require("../services/testing/editing");
const { summarize } = require("../services/testing/testingPipeline");

const runningJobs = new Set(); // `${id}:generation` / `${id}:run`
const httpError = (status, message) => Object.assign(new Error(message), { status });

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error(`[testing] ${req.method} ${req.originalUrl}:`, error.message);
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
const getDraft = (projectId) => TestingSet.findOne({ project: projectId, status: "draft" });

const inputs = async (projectId) => {
  const [reqs, design, dev] = await Promise.all([
    latest(RequirementSet, projectId),
    latest(DesignSet, projectId),
    latest(DevelopmentSet, projectId),
  ]);
  return { reqs, design, dev };
};

const fingerprint = (set) =>
  crypto
    .createHash("sha1")
    .update(
      JSON.stringify({
        files: (set.testFiles || []).map((f) => [f.path, f.content]),
        results: (set.results || []).map((t) => [t.id, t.status]),
        dev: set.developmentVersion,
      })
    )
    .digest("hex");

/** Jobs that were running when the server stopped are reported as failed. */
const reconcile = async (set) => {
  if (!set) return set;
  let changed = false;
  for (const field of ["generation", "run"]) {
    if (set[field]?.status === "running" && !runningJobs.has(`${set._id}:${field}`)) {
      set[field].status = "failed";
      set[field].finishedAt = new Date();
      set[field].steps.forEach((s) => {
        if (s.status === "running" || s.status === "pending") {
          s.status = "failed";
          s.error = "Interrupted (server restarted). Start it again.";
        }
      });
      set.markModified(field);
      changed = true;
    }
  }
  if (changed) await set.save();
  return set;
};

const summary = (set) =>
  set && {
    id: set._id,
    status: set.status,
    version: set.version,
    requirementsVersion: set.requirementsVersion,
    designVersion: set.designVersion,
    developmentVersion: set.developmentVersion,
    commit: set.commit,
    generationStatus: set.generation?.status,
    runStatus: set.run?.status,
    passRate: set.summary?.passRate ?? null,
    createdAt: set.createdAt,
    updatedAt: set.updatedAt,
    approvedAt: set.approvedAt,
  };

const detail = (set, ctx) =>
  set && {
    ...summary(set),
    basedOnVersion: set.basedOnVersion,
    repository: set.repository,
    framework: set.framework,
    generation: set.generation,
    run: set.run,
    testCases: set.testCases,
    testFiles: set.testFiles,
    results: set.results,
    analyses: set.analyses,
    coverage: set.coverage,
    summary: set.summary,
    warnings: set.warnings,
    edits: set.edits || {},
    editedSinceRun: set.editedSinceRun || [],
    workflowFile: set.framework ? { path: wf.WORKFLOW_PATH, content: wf.workflowYaml(set.framework) } : null,
    stale:
      (ctx.reqs && ctx.reqs.version > set.requirementsVersion) ||
      (ctx.design && ctx.design.version > set.designVersion) ||
      (ctx.dev && ctx.dev.version > set.developmentVersion),
    unchanged: set.status === "draft" && !!set.baseFingerprint && fingerprint(set) === set.baseFingerprint,
  };

const start = (set, field, job, input) => {
  const key = `${set._id}:${field}`;
  runningJobs.add(key);
  job(String(set._id), input)
    .catch((e) => console.error(`[testing] ${key} crashed:`, e.message))
    .finally(() => runningJobs.delete(key));
};

const pipelineInput = (project, ctx) => ({
  projectName: project.name,
  requirements: ctx.reqs.requirements,
  design: ctx.design.design,
  development: { requirementMap: ctx.dev.requirementMap, findings: ctx.dev.findings },
});

// ─── endpoints ─────────────────────────────────────────────────────────
const getTesting = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const ctx = await inputs(project._id);
  const [draftRaw, approved, history] = await Promise.all([
    getDraft(project._id),
    latest(TestingSet, project._id),
    TestingSet.find({ project: project._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .select("status version requirementsVersion designVersion developmentVersion commit generation.status run.status summary.passRate createdAt updatedAt approvedAt"),
  ]);
  const draft = await reconcile(draftRaw);
  res.json({
    draft: detail(draft, ctx),
    approved: detail(approved, ctx),
    history: history.map(summary),
    inputs: {
      requirements: ctx.reqs ? { version: ctx.reqs.version } : null,
      design: ctx.design ? { version: ctx.design.version } : null,
      development: ctx.dev
        ? { version: ctx.dev.version, commit: ctx.dev.commit, repository: ctx.dev.repository, openFindings: ctx.dev.summary?.openFindings ?? null }
        : null,
    },
  });
});

const getTestingSet = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  if (!mongoose.isValidObjectId(req.params.setId)) throw httpError(404, "Version not found");
  const set = await TestingSet.findOne({ _id: req.params.setId, project: project._id });
  if (!set) throw httpError(404, "Version not found");
  res.json(detail(set, await inputs(project._id)));
});

/** POST /testing/generate — write test cases and test code (nothing is pushed). */
const generate = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const ctx = await inputs(project._id);
  if (!ctx.reqs || !ctx.design || !ctx.dev) throw httpError(409, "Approve the requirements, design and code review first.");

  const existing = await reconcile(await getDraft(project._id));
  if (existing && (existing.generation.status === "running" || existing.run.status === "running")) {
    throw httpError(409, "A testing job is already running. Wait for it to finish.");
  }
  if (existing) {
    existing.status = "discarded";
    await existing.save();
  }
  const base = await latest(TestingSet, project._id);
  const draft = await TestingSet.create({
    project: project._id,
    status: "draft",
    basedOnVersion: base?.version ?? null,
    baseFingerprint: base ? fingerprint(base) : "",
    requirementsVersion: ctx.reqs.version,
    requirementSet: ctx.reqs._id,
    designVersion: ctx.design.version,
    designSet: ctx.design._id,
    developmentVersion: ctx.dev.version,
    developmentSet: ctx.dev._id,
    repository: ctx.dev.repository,
    commit: { sha: ctx.dev.commit.sha, message: ctx.dev.commit.message },
    generation: { status: "running", steps: steps(GENERATE_STEPS), startedAt: new Date() },
    run: { status: "idle", steps: steps(RUN_STEPS) },
  });
  project.updatedAt = new Date();
  await project.save();
  start(draft, "generation", runGeneration, pipelineInput(project, ctx));
  res.status(202).json(detail(draft, ctx));
});

/** POST /testing/run — push the generated tests to smart-sdlc/tests and run them on GitHub Actions. */
const runTests = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const ctx = await inputs(project._id);
  const draft = await reconcile(await getDraft(project._id));
  if (!draft) throw httpError(409, "Generate tests first.");
  if (draft.generation.status === "running" || draft.run.status === "running") throw httpError(409, "A testing job is already running.");
  if (!(draft.testFiles || []).some((f) => f.valid)) throw httpError(409, "There are no valid test files to run. Generate tests again.");
  if (!ctx.dev) throw httpError(409, "The code review is no longer approved.");
  const repo = await github.getRepo(draft.repository.owner, draft.repository.name);
  if (!repo.canPush) {
    throw httpError(
      409,
      `Running tests pushes them to a branch of ${repo.fullName}, and your GitHub account cannot write to it. ` +
        "In Development, choose Change repository → Any public repository → Fork to my account, then re-analyse and generate the tests on your fork."
    );
  }

  draft.run = {
    ...draft.run.toObject?.(),
    status: "running",
    steps: steps(RUN_STEPS),
    startedAt: new Date(),
    finishedAt: null,
    workflowRunId: null,
    workflowUrl: "",
    conclusion: "",
    runCount: (draft.run?.runCount || 0) + 1,
  };
  draft.results = [];
  draft.analyses = [];
  draft.editedSinceRun = [];
  draft.markModified("run");
  await draft.save();
  start(draft, "run", runOnGithub, pipelineInput(project, ctx));
  res.status(202).json(detail(draft, ctx));
});

const approve = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const ctx = await inputs(project._id);
  const draft = await reconcile(await getDraft(project._id));
  if (!draft) throw httpError(409, "There is no test draft to approve.");
  if (draft.run.status === "running" || draft.generation.status === "running") throw httpError(409, "Wait for the running job to finish.");
  if (!(draft.results || []).length) throw httpError(400, "Run the tests on GitHub before approving.");
  if ((draft.editedSinceRun || []).length) {
    throw httpError(409, `${draft.editedSinceRun.length} test file(s) changed since the last run. Run them on GitHub before approving.`);
  }
  if (
    (ctx.reqs && ctx.reqs.version > draft.requirementsVersion) ||
    (ctx.design && ctx.design.version > draft.designVersion) ||
    (ctx.dev && ctx.dev.version > draft.developmentVersion)
  ) {
    throw httpError(409, "Requirements, design or code review changed after these tests were generated. Generate them again.");
  }
  if (draft.baseFingerprint && fingerprint(draft) === draft.baseFingerprint) {
    throw httpError(409, `No changes since test run v${draft.basedOnVersion}.`);
  }
  const prev = await latest(TestingSet, project._id);
  draft.status = "approved";
  draft.version = (prev?.version || 0) + 1;
  draft.approvedAt = new Date();
  await draft.save();
  project.updatedAt = new Date();
  await project.save();
  res.json(detail(draft, ctx));
});

// ─── editing ───────────────────────────────────────────────────────────
const MAX_INSTRUCTION = 1000;

/** The draft, ready for editing (no job running). */
const editableDraft = async (projectId) => {
  const draft = await reconcile(await getDraft(projectId));
  if (!draft) {
    const approved = await latest(TestingSet, projectId);
    throw httpError(409, approved ? `Test run v${approved.version} is approved and read-only. Start a revision to edit.` : "There is no test draft.");
  }
  if (draft.generation.status === "running" || draft.run.status === "running") throw httpError(409, "Wait for the running job to finish before editing.");
  return draft;
};

const markEdit = (draft, key, source, instruction = "") => {
  draft.edits = { ...(draft.edits || {}), [key]: { by: source, at: new Date(), instruction: String(instruction || "").slice(0, MAX_INSTRUCTION) } };
  draft.markModified("edits");
};

/** POST /testing/revise — new draft copied from the latest approved run, to edit and re-run. */
const revise = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const ctx = await inputs(project._id);
  const existing = await getDraft(project._id);
  if (existing) return res.json(detail(existing, ctx));
  const approved = await latest(TestingSet, project._id);
  if (!approved) throw httpError(409, "Nothing to revise yet. Generate and approve tests first.");
  const copy = approved.toObject();
  ["_id", "__v", "createdAt", "updatedAt", "approvedAt", "version"].forEach((k) => delete copy[k]);
  const draft = await TestingSet.create({
    ...copy,
    status: "draft",
    basedOnVersion: approved.version,
    baseFingerprint: fingerprint(approved),
    edits: {},
    editedSinceRun: [],
  });
  res.status(201).json(detail(draft, ctx));
});

/** PUT /testing/draft/files { path, content, source?, instruction? } — save an edited test file (checked, not run). */
const saveTestFile = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await editableDraft(project._id);
  const { path: filePath, content } = req.body || {};
  const updated = await editing.saveFile({ doc: draft, path: filePath, content });
  draft.testFiles = draft.testFiles.map((f) => (f.path === filePath ? updated : f));
  draft.editedSinceRun = [...new Set([...(draft.editedSinceRun || []), filePath])];
  markEdit(draft, `file:${filePath}`, req.body?.source === "ai" ? "ai" : "manual", req.body?.instruction);
  draft.markModified("testFiles");
  await draft.save();
  res.json(detail(draft, await inputs(project._id)));
});

/** POST /testing/draft/files/ai-fix { path, instruction? } — AI proposal for one file (preview only). */
const aiFixTestFile = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await editableDraft(project._id);
  const instruction = String(req.body?.instruction || "").trim();
  if (instruction.length > MAX_INSTRUCTION) throw httpError(400, `Keep the instruction under ${MAX_INSTRUCTION} characters.`);
  res.json(await editing.proposeFix({ doc: draft, path: req.body?.path, instruction }));
});

/** PUT /testing/draft/cases { cases } — replace the acceptance cases; coverage is recomputed. */
const saveCases = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await editableDraft(project._id);
  const reqSet = await RequirementSet.findById(draft.requirementSet);
  const requirements = reqSet?.requirements || {};
  const valid = new Set([
    ...(requirements.functional_requirements || []).map((r) => r.id),
    ...(requirements.non_functional_requirements || []).map((r) => r.id),
  ]);
  draft.testCases = editing.cleanCases(req.body?.cases, valid);
  draft.markModified("testCases");
  if ((draft.results || []).length) {
    const s = summarize(draft, draft.results, draft.analyses || [], requirements);
    draft.coverage = s.coverage;
    draft.summary = s.summary;
    draft.markModified("coverage");
    draft.markModified("summary");
  }
  markEdit(draft, "cases", "manual");
  await draft.save();
  res.json(detail(draft, await inputs(project._id)));
});

const discard = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await getDraft(project._id);
  if (!draft) throw httpError(404, "There is no test draft to discard.");
  draft.status = "discarded";
  await draft.save();
  res.status(204).end();
});

module.exports = { getTesting, getTestingSet, generate, runTests, approve, discard, revise, saveTestFile, aiFixTestFile, saveCases };
