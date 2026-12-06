const mongoose = require("mongoose");
const Project = require("../models/Project");
const RequirementSet = require("../models/RequirementSet");
const DevelopmentSet = require("../models/DevelopmentSet");
const TestingSet = require("../models/TestingSet");
const DeploymentSet = require("../models/DeploymentSet");
const Issue = require("../models/Issue");
const MaintenanceState = require("../models/MaintenanceState");
const github = require("../services/github");
const { enrich, insights } = require("../services/maintenance/rules");
const { fromGithubIssue, fromFindings, fromTestFailures } = require("../services/maintenance/importers");
const { triageIssues, recommendImprovements } = require("../services/maintenance/ai");
const { addToRequirementsDraft } = require("../services/maintenance/requirementsBridge");
const { requirementsFingerprint } = require("./projectController");

const TRIAGE_BATCH = 8;
const ISSUE_STATES = ["open", "in_progress", "resolved", "closed"];
const runningJobs = new Set(); // `${projectId}:triage` / `${projectId}:recommend`

const httpError = (status, message) => Object.assign(new Error(message), { status });
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) console.error(`[maintenance] ${req.method} ${req.originalUrl}:`, error.message);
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

const inputs = async (projectId) => {
  const [reqs, dev, test, deploy] = await Promise.all([
    latest(RequirementSet, projectId),
    latest(DevelopmentSet, projectId),
    latest(TestingSet, projectId),
    latest(DeploymentSet, projectId),
  ]);
  return { reqs, dev, test, deploy };
};

const getState = async (projectId) =>
  (await MaintenanceState.findOne({ project: projectId })) ||
  MaintenanceState.create({ project: projectId, jobs: { triage: { status: "idle" }, recommend: { status: "idle" } } });

/** Jobs that were running when the server stopped are reported as failed. */
const reconcile = async (state) => {
  let changed = false;
  for (const job of ["triage", "recommend"]) {
    if (state.jobs?.[job]?.status === "running" && !runningJobs.has(`${state.project}:${job}`)) {
      state.jobs[job].status = "failed";
      state.jobs[job].error = "Interrupted (server restarted). Start it again.";
      state.jobs[job].finishedAt = new Date();
      changed = true;
    }
  }
  if (changed) {
    state.markModified("jobs");
    await state.save();
  }
  return state;
};

const setJob = (projectId, job, fields) =>
  MaintenanceState.updateOne(
    { project: projectId },
    { $set: Object.fromEntries(Object.entries(fields).map(([k, v]) => [`jobs.${job}.${k}`, v])) }
  );

const view = async (project, ctx) => {
  const [issues, state] = await Promise.all([Issue.find({ project: project._id }).sort({ createdAt: -1 }), getState(project._id).then(reconcile)]);
  const requirements = ctx.reqs?.requirements;
  const enriched = enrich(issues, requirements);
  return {
    issues: enriched,
    insights: insights(enriched, requirements),
    jobs: state.jobs,
    recommendations: state.recommendations || [],
    recommendationsGeneratedAt: state.recommendationsGeneratedAt,
    repository: project.repository?.name ? { owner: project.repository.owner, name: project.repository.name, url: project.repository.url } : null,
    inputs: {
      requirements: ctx.reqs ? { version: ctx.reqs.version } : null,
      development: ctx.dev ? { version: ctx.dev.version, openFindings: (ctx.dev.findings || []).filter((f) => f.state === "open" && ["critical", "high"].includes(f.severity)).length } : null,
      testing: ctx.test ? { version: ctx.test.version, codeBugs: (ctx.test.analyses || []).filter((a) => a.verdict === "code-bug").length } : null,
      deployment: ctx.deploy ? { version: ctx.deploy.version, decision: ctx.deploy.readiness?.decision, score: ctx.deploy.readiness?.score } : null,
    },
  };
};

// ─── reading ───────────────────────────────────────────────────────────
const getMaintenance = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  res.json(await view(project, await inputs(project._id)));
});

// ─── issue sources ─────────────────────────────────────────────────────
/** Insert only items whose sourceRef isn't already tracked. */
const insertNew = async (projectId, items) => {
  if (!items.length) return 0;
  const existing = new Set(
    (await Issue.find({ project: projectId, sourceRef: { $in: items.map((i) => i.sourceRef) } }).select("sourceRef")).map((i) => i.sourceRef)
  );
  const fresh = items.filter((i) => !existing.has(i.sourceRef));
  if (fresh.length) await Issue.insertMany(fresh.map((i) => ({ ...i, project: projectId })));
  return fresh.length;
};

/**
 * Issues imported from earlier phases that the latest approved code review / tests no longer
 * report were fixed in the code: mark them resolved (with the reason) instead of leaving them open.
 */
const resolveFixed = async (projectId, ctx, items) => {
  const current = new Set(items.map((i) => i.sourceRef));
  let total = 0;
  const sources = [
    ["finding", ctx.dev, (d) => `No longer reported by code review v${d.version} (commit ${String(d.commit?.sha || "").slice(0, 7)}).`],
    ["test", ctx.test, (t) => `No longer failing in tests v${t.version} (commit ${String(t.commit?.sha || "").slice(0, 7)}).`],
  ];
  for (const [source, phase, why] of sources) {
    if (!phase) continue;
    const r = await Issue.updateMany(
      { project: projectId, source, state: { $in: ["open", "in_progress"] }, sourceRef: { $nin: [...current] } },
      { $set: { state: "resolved", resolution: why(phase) } }
    );
    total += r.modifiedCount || 0;
  }
  return total;
};

/** POST /maintenance/issues { title, body } — report an issue in the app. */
const createIssue = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const title = String(req.body?.title || "").trim();
  if (title.length < 5) throw httpError(400, "Give the issue a title of at least 5 characters.");
  await Issue.create({
    project: project._id,
    source: "manual",
    sourceRef: `manual:${Date.now()}`,
    title: title.slice(0, 300),
    body: String(req.body?.body || "").slice(0, 20000),
    reporter: String(req.body?.reporter || "").slice(0, 100),
  });
  res.status(201).json(await view(project, await inputs(project._id)));
});

/** POST /maintenance/import  { source: "github" | "phases" } */
const importIssues = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const ctx = await inputs(project._id);
  const source = req.body?.source;
  let imported = 0;
  let found = 0;
  let resolved = 0;
  if (source === "github") {
    if (!project.repository?.name) throw httpError(409, "Connect a GitHub repository in the Development phase first.");
    const issues = (await github.listOpenIssues(project.repository.owner, project.repository.name)).map(fromGithubIssue);
    found = issues.length;
    imported = await insertNew(project._id, issues);
  } else if (source === "phases") {
    const items = [...fromFindings(ctx.dev), ...fromTestFailures(ctx.test)];
    found = items.length;
    imported = await insertNew(project._id, items);
    resolved = await resolveFixed(project._id, ctx, items);
  } else {
    throw httpError(400, 'source must be "github" or "phases"');
  }
  res.json({ found, imported, resolved, ...(await view(project, ctx)) });
});

/** PATCH /maintenance/issues/:issueId { state } */
const updateIssue = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  if (!mongoose.isValidObjectId(req.params.issueId)) throw httpError(404, "Issue not found");
  const issue = await Issue.findOne({ _id: req.params.issueId, project: project._id });
  if (!issue) throw httpError(404, "Issue not found");
  if (req.body?.state !== undefined) {
    if (!ISSUE_STATES.includes(req.body.state)) throw httpError(400, `state must be one of ${ISSUE_STATES.join(", ")}`);
    issue.state = req.body.state;
  }
  await issue.save();
  res.json(await view(project, await inputs(project._id)));
});

/** DELETE /maintenance/issues/:issueId — only issues reported in the app can be deleted. */
const deleteIssue = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  if (!mongoose.isValidObjectId(req.params.issueId)) throw httpError(404, "Issue not found");
  const issue = await Issue.findOne({ _id: req.params.issueId, project: project._id });
  if (!issue) throw httpError(404, "Issue not found");
  if (issue.source !== "manual") throw httpError(400, "Imported issues can't be deleted. Close them instead.");
  await issue.deleteOne();
  res.json(await view(project, await inputs(project._id)));
});

// ─── AI jobs ───────────────────────────────────────────────────────────
const startJob = async (project, job, fn) => {
  const key = `${project._id}:${job}`;
  if (runningJobs.has(key)) throw httpError(409, "This job is already running.");
  await getState(project._id);
  await setJob(project._id, job, { status: "running", startedAt: new Date(), finishedAt: null, error: "", detail: "" });
  runningJobs.add(key);
  fn()
    .then((detail) => setJob(project._id, job, { status: "completed", finishedAt: new Date(), detail: detail || "" }))
    .catch((e) => {
      console.error(`[maintenance] ${job} failed:`, e.message);
      return setJob(project._id, job, { status: "failed", finishedAt: new Date(), error: e.message });
    })
    .finally(() => runningJobs.delete(key));
};

/** POST /maintenance/triage { all?: boolean } — AI triage of untriaged (or all open) issues. */
const triage = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const ctx = await inputs(project._id);
  if (!ctx.reqs) throw httpError(409, "Approved requirements are needed to triage issues.");
  const filter = { project: project._id, state: { $ne: "closed" } };
  if (!req.body?.all) filter["triage.status"] = { $ne: "done" };
  const pending = await Issue.find(filter).sort({ createdAt: 1 });
  if (!pending.length) throw httpError(400, "There are no issues waiting for triage.");

  await startJob(project, "triage", async () => {
    const files = (ctx.dev?.inventory?.files || []).map((f) => f.path);
    let done = 0;
    let failed = 0;
    for (let i = 0; i < pending.length; i += TRIAGE_BATCH) {
      const batch = pending.slice(i, i + TRIAGE_BATCH);
      const payload = batch.map((issue, n) => ({ key: `I${n + 1}`, title: issue.title, body: issue.body, labels: issue.labels, hints: issue.hints }));
      try {
        const results = await triageIssues(payload, { projectName: project.name, requirements: ctx.reqs.requirements, files, requirementMap: ctx.dev?.requirementMap });
        await Promise.all(
          batch.map((issue, n) => {
            const r = results[n];
            if (!r || r.missing) {
              failed += 1;
              return Issue.updateOne({ _id: issue._id }, { $set: { "triage.status": "failed", "triage.error": "The AI did not return this issue." } });
            }
            done += 1;
            const { key: _k, ...fields } = r;
            return Issue.updateOne(
              { _id: issue._id },
              { $set: Object.fromEntries([...Object.entries(fields).map(([k, v]) => [`triage.${k}`, v]), ["triage.status", "done"], ["triage.triagedAt", new Date()], ["triage.error", ""]]) }
            );
          })
        );
      } catch (e) {
        failed += batch.length;
        await Issue.updateMany({ _id: { $in: batch.map((b) => b._id) } }, { $set: { "triage.status": "failed", "triage.error": e.message } });
        if (done === 0 && i + TRIAGE_BATCH >= pending.length) throw e;
      }
    }
    return `${done} triaged${failed ? `, ${failed} failed` : ""}`;
  });
  res.status(202).json(await view(project, ctx));
});

/** POST /maintenance/recommend — AI improvement recommendations. */
const recommend = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const ctx = await inputs(project._id);
  if (!ctx.reqs) throw httpError(409, "Approved requirements are needed for recommendations.");
  await startJob(project, "recommend", async () => {
    const issues = enrich(await Issue.find({ project: project._id, state: { $ne: "closed" } }), ctx.reqs.requirements);
    const recommendations = await recommendImprovements({
      projectName: project.name,
      requirements: ctx.reqs.requirements,
      issues: issues.map((i, n) => ({ key: `I${n + 1}`, state: i.state, priority: i.priority, type: i.triage?.type, requirementIds: i.triage?.requirementIds, title: i.title, id: i.id })),
      development: ctx.dev,
      testing: ctx.test,
      deployment: ctx.deploy,
    });
    // Translate issue keys back to issue ids for the UI.
    const keyToId = new Map(issues.map((i, n) => [`I${n + 1}`, i.id]));
    const withIds = recommendations.map((r) => ({ ...r, relatedIssueIds: r.relatedIssueKeys.map((k) => keyToId.get(k)).filter(Boolean) }));
    await MaintenanceState.updateOne({ project: project._id }, { $set: { recommendations: withIds, recommendationsGeneratedAt: new Date() } });
    return `${withIds.length} recommendations`;
  });
  res.status(202).json(await view(project, ctx));
});

/** POST /maintenance/recommendations/:recId/send — add its proposed requirement to the requirements draft. */
const sendToRequirements = handle(async (req, res) => {
  const project = await loadProject(req.params.projectId);
  const state = await getState(project._id);
  const recs = state.recommendations || [];
  const index = recs.findIndex((r) => r.id === req.params.recId);
  if (index < 0) throw httpError(404, "Recommendation not found");
  const rec = recs[index];
  if (!rec.proposedRequirement) throw httpError(400, "This recommendation does not propose a requirement.");
  if (rec.sent) throw httpError(409, `Already added to requirements as ${rec.sent.requirementId}.`);
  const result = await addToRequirementsDraft(project._id, rec.proposedRequirement, requirementsFingerprint);
  recs[index] = { ...rec, sent: { ...result, at: new Date() } };
  state.recommendations = recs;
  state.markModified("recommendations");
  await state.save();
  project.updatedAt = new Date();
  await project.save();
  res.json({ added: result, ...(await view(project, await inputs(project._id))) });
});

module.exports = { getMaintenance, createIssue, importIssues, updateIssue, deleteIssue, triage, recommend, sendToRequirements };
