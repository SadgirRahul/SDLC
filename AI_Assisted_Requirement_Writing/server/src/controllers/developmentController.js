const crypto = require("crypto");
const mongoose = require("mongoose");
const Project = require("../models/Project");
const RequirementSet = require("../models/RequirementSet");
const DesignSet = require("../models/DesignSet");
const DevelopmentSet = require("../models/DevelopmentSet");
const github = require("../services/github");
const analysisClient = require("../services/analysisClient");
const { initialSteps, runDevelopmentAnalysis, summarize } = require("../services/development/developmentPipeline");
const { codeLinesOf } = require("../services/development/health");

const runningJobs = new Set();
const FINDING_STATES = ["open", "fixed", "dismissed"];

const httpError = (status, message) => Object.assign(new Error(message), { status });

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error(`[development] ${req.method} ${req.originalUrl}:`, error.message);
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
const getDraft = (projectId) => DevelopmentSet.findOne({ project: projectId, status: "draft" });

/** Same commit and same triage decisions as the base version = nothing new to approve. */
const fingerprint = (set) =>
  crypto
    .createHash("sha1")
    .update(
      JSON.stringify({
        sha: set.commit?.sha,
        req: set.requirementsVersion,
        design: set.designVersion,
        states: (set.findings || []).map((f) => [f.id, f.state, f.note]),
      })
    )
    .digest("hex");

const reconcileInterrupted = async (set) => {
  if (!set || set.generation?.status !== "running" || runningJobs.has(String(set._id))) return set;
  set.generation.status = "failed";
  set.generation.finishedAt = new Date();
  set.generation.steps.forEach((s) => {
    if (s.status === "running" || s.status === "pending") {
      s.status = "failed";
      s.error = "Interrupted (server restarted). Run the analysis again.";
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
    requirementsVersion: set.requirementsVersion,
    designVersion: set.designVersion,
    repository: set.repository,
    commit: set.commit,
    generationStatus: set.generation?.status,
    healthScore: set.summary?.healthScore ?? null,
    openFindings: set.summary?.openFindings ?? null,
    createdAt: set.createdAt,
    updatedAt: set.updatedAt,
    approvedAt: set.approvedAt,
  };

const detail = (set, ctx = {}) =>
  set && {
    ...summary(set),
    basedOnVersion: set.basedOnVersion,
    generation: set.generation,
    inventory: set.inventory,
    toolRuns: set.toolRuns,
    findings: set.findings,
    requirementMap: set.requirementMap,
    designChecks: set.designChecks,
    routes: set.routes,
    summary: set.summary,
    warnings: set.warnings,
    stale:
      (!!ctx.requirementsVersion && ctx.requirementsVersion > set.requirementsVersion) ||
      (!!ctx.designVersion && ctx.designVersion > set.designVersion),
    latestRequirementsVersion: ctx.requirementsVersion || null,
    latestDesignVersion: ctx.designVersion || null,
    unchanged:
      set.status === "draft" && !!set.baseFingerprint && set.generation?.status !== "running" && fingerprint(set) === set.baseFingerprint,
  };

const versionsCtx = async (projectId) => {
  const [reqs, design] = await Promise.all([latest(RequirementSet, projectId), latest(DesignSet, projectId)]);
  return { reqs, design, requirementsVersion: reqs?.version, designVersion: design?.version };
};

const repoView = (project) =>
  project.repository?.name
    ? {
        owner: project.repository.owner,
        name: project.repository.name,
        branch: project.repository.branch,
        url: project.repository.url,
        private: project.repository.private,
        canPush: project.repository.canPush,
        parent: project.repository.parent,
        connectedAt: project.repository.connectedAt,
      }
    : null;

// ─── GitHub helpers (no project) ───────────────────────────────────────
const githubStatus = handle(async (req, res) => {
  const [gh, analysis] = await Promise.all([
    github.status(),
    analysisClient.health().then(
      (h) => ({ running: true, tools: h.tools }),
      (e) => ({ running: false, error: e.message })
    ),
  ]);
  res.json({ github: gh, analysisService: analysis });
});

const githubRepos = handle(async (req, res) => res.json(await github.listRepos()));

const githubBranches = handle(async (req, res) => res.json(await github.listBranches(req.params.owner, req.params.repo)));

/** GET /api/github/lookup?ref=<owner/name or URL> — any public repository (or one the token can see). */
const githubLookup = handle(async (req, res) => {
  const ref = github.parseRepoRef(req.query.ref);
  let repo;
  try {
    repo = await github.getRepo(ref.owner, ref.name);
  } catch (e) {
    if (e.status === 404) throw httpError(404, `${ref.owner}/${ref.name} was not found. Check the spelling; private repositories of other accounts cannot be read.`);
    throw e;
  }
  const branches = await github.listBranches(repo.owner, repo.name);
  res.json({ repo, branches, requestedBranch: ref.branch && branches.some((b) => b.name === ref.branch) ? ref.branch : null });
});

/** POST /api/github/fork { owner, name } — fork into the token's account (needed to run tests on someone else's repo). */
const githubFork = handle(async (req, res) => {
  const { owner, name } = req.body || {};
  res.json(await github.forkRepo(owner, name));
});

// ─── project endpoints ─────────────────────────────────────────────────
/** PUT /api/projects/:projectId/repository  { owner, name, branch } */
const connectRepository = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const { owner, name } = req.body || {};
  const repo = await github.getRepo(owner, name);
  const branches = await github.listBranches(repo.owner, repo.name);
  const branch = String(req.body?.branch || repo.defaultBranch);
  if (!branches.some((b) => b.name === branch)) throw httpError(400, `Branch "${branch}" does not exist in ${repo.owner}/${repo.name}.`);

  project.repository = {
    owner: repo.owner,
    name: repo.name,
    branch,
    url: repo.url,
    private: repo.private,
    canPush: repo.canPush,
    parent: repo.parent,
    connectedAt: new Date(),
  };
  project.updatedAt = new Date();
  await project.save();
  res.json(repoView(project));
});

/** GET /api/projects/:projectId/development */
const getDevelopment = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const ctx = await versionsCtx(project._id);
  const [draftRaw, approved, history] = await Promise.all([
    getDraft(project._id),
    latest(DevelopmentSet, project._id),
    DevelopmentSet.find({ project: project._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .select("status version requirementsVersion designVersion repository commit generation.status summary.healthScore summary.openFindings createdAt updatedAt approvedAt"),
  ]);
  const draft = await reconcileInterrupted(draftRaw);
  res.json({
    repository: repoView(project),
    draft: detail(draft, ctx),
    approved: detail(approved, ctx),
    history: history.map(summary),
    inputs: {
      requirements: ctx.reqs ? { version: ctx.reqs.version } : null,
      design: ctx.design ? { version: ctx.design.version } : null,
    },
  });
});

/** GET /api/projects/:projectId/development/sets/:setId */
const getDevelopmentSet = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  if (!mongoose.isValidObjectId(req.params.setId)) throw httpError(404, "Version not found");
  const set = await DevelopmentSet.findOne({ _id: req.params.setId, project: project._id });
  if (!set) throw httpError(404, "Version not found");
  res.json(detail(set, await versionsCtx(project._id)));
});

/** POST /api/projects/:projectId/development/analyze — analyse the latest commit of the connected branch. */
const analyze = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  if (!project.repository?.name) throw httpError(409, "Connect a GitHub repository first.");
  const ctx = await versionsCtx(project._id);
  if (!ctx.reqs || !ctx.design) throw httpError(409, "Approve the requirements and the design first.");

  const existing = await reconcileInterrupted(await getDraft(project._id));
  if (existing?.generation.status === "running") throw httpError(409, "An analysis is already running. Wait for it to finish.");

  // Fail fast with a clear message if the Python service is down.
  await analysisClient.health();
  const { owner, name, branch } = project.repository;
  const commit = await github.getHeadCommit(owner, name, branch);

  if (existing) {
    existing.status = "discarded";
    await existing.save();
  }
  const base = await latest(DevelopmentSet, project._id);
  const draft = await DevelopmentSet.create({
    project: project._id,
    status: "draft",
    basedOnVersion: base?.version ?? null,
    baseFingerprint: base ? fingerprint(base) : "",
    requirementsVersion: ctx.reqs.version,
    requirementSet: ctx.reqs._id,
    designVersion: ctx.design.version,
    designSet: ctx.design._id,
    repository: { owner, name, branch, url: project.repository.url, private: project.repository.private },
    commit,
    generation: { status: "running", steps: initialSteps(), startedAt: new Date() },
  });
  project.updatedAt = new Date();
  await project.save();

  const id = String(draft._id);
  runningJobs.add(id);
  runDevelopmentAnalysis(id, { projectName: project.name, requirements: ctx.reqs.requirements, design: ctx.design.design })
    .catch((e) => console.error(`[development] job ${id} crashed:`, e.message))
    .finally(() => runningJobs.delete(id));

  res.status(202).json(detail(draft, ctx));
});

/** PATCH /api/projects/:projectId/development/draft/findings/:findingId  { state, note } — triage a finding. */
const updateFinding = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await getDraft(project._id);
  if (!draft) throw httpError(409, "There is no review draft. Approved reviews are read-only; run a new analysis.");
  if (draft.generation.status === "running") throw httpError(409, "Wait for the analysis to finish.");

  const findings = [...(draft.findings || [])];
  const index = findings.findIndex((f) => f.id === req.params.findingId);
  if (index < 0) throw httpError(404, "Finding not found");
  const state = req.body?.state;
  if (state !== undefined && !FINDING_STATES.includes(state)) throw httpError(400, `state must be one of ${FINDING_STATES.join(", ")}`);
  const note = req.body?.note === undefined ? findings[index].note : String(req.body.note).slice(0, 1000);
  if (state === "dismissed" && !String(note || "").trim()) throw httpError(400, "Give a reason when marking a finding as not an issue.");

  findings[index] = { ...findings[index], ...(state ? { state } : {}), note };
  draft.findings = findings;
  // Same code size as the analysis used (older analyses: the inventory's total lines).
  const codeLines = codeLinesOf(draft);
  draft.summary = {
    ...summarize(findings, draft.requirementMap || [], draft.designChecks || [], draft.summary, { codeLines }),
    text: draft.summary?.text,
    relevance: draft.summary?.relevance,
  };
  draft.markModified("findings");
  draft.markModified("summary");
  await draft.save();
  res.json(detail(draft, await versionsCtx(project._id)));
});

/** POST /api/projects/:projectId/development/approve */
const approve = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await reconcileInterrupted(await getDraft(project._id));
  if (!draft) throw httpError(409, "There is no review draft to approve.");
  if (draft.generation.status === "running") throw httpError(409, "Wait for the analysis to finish.");
  if (draft.generation.status === "failed") throw httpError(400, "The analysis failed. Run it again before approving.");
  const ctx = await versionsCtx(project._id);
  if (ctx.requirementsVersion > draft.requirementsVersion || ctx.designVersion > draft.designVersion) {
    throw httpError(409, "Requirements or design changed after this analysis. Run the analysis again first.");
  }
  if (draft.baseFingerprint && fingerprint(draft) === draft.baseFingerprint) {
    throw httpError(409, `No changes since review v${draft.basedOnVersion}: same commit and same decisions.`);
  }
  const prev = await latest(DevelopmentSet, project._id);
  draft.status = "approved";
  draft.version = (prev?.version || 0) + 1;
  draft.approvedAt = new Date();
  await draft.save();
  project.updatedAt = new Date();
  await project.save();
  res.json(detail(draft, ctx));
});

/** DELETE /api/projects/:projectId/development/draft */
const discard = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const draft = await getDraft(project._id);
  if (!draft) throw httpError(404, "There is no review draft to discard.");
  draft.status = "discarded";
  await draft.save();
  res.status(204).end();
});

module.exports = {
  githubStatus,
  githubRepos,
  githubBranches,
  githubLookup,
  githubFork,
  connectRepository,
  getDevelopment,
  getDevelopmentSet,
  analyze,
  updateFinding,
  approve,
  discard,
};
