const mongoose = require("mongoose");
const Project = require("../models/Project");
const RequirementSet = require("../models/RequirementSet");
const DesignSet = require("../models/DesignSet");
const DevelopmentSet = require("../models/DevelopmentSet");
const TestingSet = require("../models/TestingSet");
const DeploymentSet = require("../models/DeploymentSet");
const Issue = require("../models/Issue");

/*
 * End-to-end traceability: for every approved requirement, what each phase says about it.
 *   design   concrete design elements that cover it (Phase 2 coverage)
 *   code     implemented / partial / missing + files (Phase 3 requirement map)
 *   findings open code review findings linked to it (Phase 3)
 *   tests    passing / failing / manual / untested (Phase 4 coverage)
 *   blocker  named in a deployment blocker (Phase 5)
 *   issues   open / total maintenance issues linked by triage (Phase 6)
 * Pure joins of stored results; no AI.
 */

const latest = (Model, projectId, select) => Model.findOne({ project: projectId, status: "approved" }).sort({ version: -1 }).select(select);

const buildTraceability = ({ reqs, design, dev, test, deploy, issues }) => {
  const all = [
    ...(reqs?.requirements?.functional_requirements || []).map((r) => ({ ...r, type: "Functional" })),
    ...(reqs?.requirements?.non_functional_requirements || []).map((r) => ({ ...r, type: "Non-Functional" })),
  ];
  const designRows = new Map((design?.coverage?.rows || []).map((r) => [r.id, r]));
  const codeRows = new Map((dev?.requirementMap || []).map((r) => [r.id, r]));
  const testRows = new Map((test?.coverage?.rows || []).map((r) => [r.id, r]));
  const blockerText = (deploy?.readiness?.blockers || []).map((b) => `${b.title} ${b.detail}`).join(" ");
  const openFindings = (dev?.findings || []).filter((f) => f.state === "open");

  const rows = all.map((r) => {
    const d = designRows.get(r.id);
    const concrete = (d?.links || []).filter((l) => l.concrete !== false);
    const c = codeRows.get(r.id);
    const t = testRows.get(r.id);
    const linkedIssues = issues.filter((i) => (i.triage?.requirementIds || []).includes(r.id));
    const findings = openFindings.filter((f) => (f.requirementIds || []).includes(r.id));
    return {
      id: r.id,
      type: r.type,
      priority: r.priority,
      description: r.description,
      design: design
        ? {
            status: concrete.length ? "covered" : "uncovered",
            count: concrete.length,
            elements: concrete.slice(0, 12).map((l) => `${l.section}: ${l.label}`),
          }
        : null,
      code: dev ? { status: c?.status || "unknown", files: c?.files || [], gaps: c?.gaps || "" } : null,
      findings: dev ? { open: findings.length, worst: ["critical", "high", "medium", "low"].find((s) => findings.some((f) => f.severity === s)) || null, titles: findings.slice(0, 6).map((f) => f.title) } : null,
      tests: test ? { status: t?.status || "untested", passed: t?.passed || 0, failed: t?.failed || 0, cases: t?.cases || [] } : null,
      blocker: deploy ? new RegExp(`\\b${r.id}\\b`).test(blockerText) : null,
      issues: { open: linkedIssues.filter((i) => ["open", "in_progress"].includes(i.state)).length, total: linkedIssues.length, titles: linkedIssues.slice(0, 6).map((i) => i.title) },
    };
  });

  // Health of each requirement across the lifecycle, for colouring and sorting.
  rows.forEach((row) => {
    const bad = [
      row.design?.status === "uncovered",
      row.code && row.code.status === "missing",
      row.tests?.status === "failing",
      row.blocker,
      row.findings?.worst === "critical",
    ].filter(Boolean).length;
    const warn = [row.code?.status === "partial", row.tests?.status === "untested", row.issues.open > 0, row.findings?.open > 0].filter(Boolean).length;
    row.health = bad ? "bad" : warn ? "warn" : "good";
  });

  return {
    versions: {
      requirements: reqs?.version ?? null,
      design: design?.version ?? null,
      development: dev?.version ?? null,
      testing: test?.version ?? null,
      deployment: deploy?.version ?? null,
    },
    readiness: deploy?.readiness ? { decision: deploy.readiness.decision, score: deploy.readiness.score } : null,
    rows,
  };
};

/** GET /api/projects/:projectId/traceability */
const getTraceability = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.projectId)) return res.status(404).json({ error: "Project not found" });
    const project = await Project.findById(req.params.projectId);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const id = project._id;
    const [reqs, design, dev, test, deploy, issues] = await Promise.all([
      latest(RequirementSet, id, "version requirements.functional_requirements requirements.non_functional_requirements"),
      latest(DesignSet, id, "version coverage"),
      latest(DevelopmentSet, id, "version requirementMap findings"),
      latest(TestingSet, id, "version coverage"),
      latest(DeploymentSet, id, "version readiness"),
      Issue.find({ project: id }).select("state triage.requirementIds title"),
    ]);
    if (!reqs) return res.status(409).json({ error: "Approve the requirements first." });
    res.json(buildTraceability({ reqs, design, dev, test, deploy, issues }));
  } catch (e) {
    console.error("[traceability]", e.message);
    res.status(500).json({ error: e.message });
  }
};

module.exports = { getTraceability, buildTraceability };
