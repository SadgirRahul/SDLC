/*
 * Change impact preview for a requirements draft.
 *
 * Before a draft is approved: which requirements changed since the latest approved
 * version, and what every later phase holds that is linked to them (design elements,
 * code files, open findings, test cases and automated tests, deployment blockers,
 * open maintenance issues). Pure joins of stored results, no AI, so it is instant
 * and gives the same answer every time.
 */

// User-owned fields of a requirement; the same ones the draft fingerprint uses.
const FIELDS = ["description", "priority", "category", "subcategory"];

const listAll = (requirements = {}) => [
  ...(requirements.functional_requirements || []).map((r) => ({ ...r, type: "Functional" })),
  ...(requirements.non_functional_requirements || []).map((r) => ({ ...r, type: "Non-Functional" })),
];

const text = (value) => String(value ?? "").trim();
const byId = (a, b) => a.id.localeCompare(b.id, undefined, { numeric: true });
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isOpenIssue = (issue) => ["open", "in_progress"].includes(issue.state);

const brief = (r) => ({ id: r.id, type: r.type, priority: text(r.priority), description: text(r.description) });

/** Requirement-level diff by ID: added, removed, and changed with the fields that changed. */
const diffRequirements = (before = {}, after = {}) => {
  const old = new Map(listAll(before).map((r) => [r.id, r]));
  const now = new Map(listAll(after).map((r) => [r.id, r]));
  const added = [...now.values()].filter((r) => !old.has(r.id)).map(brief).sort(byId);
  const removed = [...old.values()].filter((r) => !now.has(r.id)).map(brief).sort(byId);
  const changed = [];
  for (const [id, r] of now) {
    const o = old.get(id);
    if (!o) continue;
    const fields = FIELDS.filter((k) => text(o[k]) !== text(r[k]));
    if (fields.length) changed.push({ ...brief(r), fields, before: Object.fromEntries(fields.map((k) => [k, text(o[k])])) });
  }
  return { added, removed, changed: changed.sort(byId) };
};

/**
 * What each later phase does when this draft is approved.
 *   design / development: marked out of date straight away (they read the requirements)
 *   testing / deployment: go out of date once the phase before them is redone
 */
const phaseEffects = ({ approved, design, dev, test, deploy, openIssues }) => {
  const v = approved?.version || 0;
  const effects = [];
  if (design) {
    const already = design.requirementsVersion < v;
    effects.push({ key: "design", version: design.version, effect: already ? "already-stale" : "stale" });
  }
  if (dev) {
    const already = dev.requirementsVersion < v || (design && design.version > dev.designVersion);
    effects.push({ key: "development", version: dev.version, effect: already ? "already-stale" : "stale" });
  }
  if (test) effects.push({ key: "testing", version: test.version, effect: "after", after: "development" });
  if (deploy) effects.push({ key: "deployment", version: deploy.version, effect: "after", after: "testing" });
  if (openIssues) effects.push({ key: "maintenance", version: null, effect: "issues", count: openIssues });
  return effects;
};

/**
 * @param {object} p
 * @param {object} p.approved latest approved RequirementSet ({ version, requirements })
 * @param {object} p.draft    current draft RequirementSet ({ requirements, basedOnVersion })
 * @param {object} [p.design] latest approved DesignSet ({ version, requirementsVersion, coverage })
 * @param {object} [p.dev]    latest approved DevelopmentSet ({ version, requirementsVersion, designVersion, requirementMap, findings })
 * @param {object} [p.test]   latest approved TestingSet ({ version, coverage, testCases, results })
 * @param {object} [p.deploy] latest approved DeploymentSet ({ version, readiness })
 * @param {Array}  [p.issues] maintenance issues ({ _id, state, title, triage.requirementIds })
 */
const computeImpact = ({ approved, draft, design = null, dev = null, test = null, deploy = null, issues = [] }) => {
  const changes = diffRequirements(approved?.requirements, draft?.requirements);

  const designRows = new Map((design?.coverage?.rows || []).map((r) => [r.id, r]));
  const codeRows = new Map((dev?.requirementMap || []).map((r) => [r.id, r]));
  const testRows = new Map((test?.coverage?.rows || []).map((r) => [r.id, r]));
  const caseTitle = new Map((test?.testCases || []).map((c) => [c.id, text(c.title)]));
  const resultById = new Map((test?.results || []).map((t) => [t.id, t]));
  const openFindings = (dev?.findings || []).filter((f) => f.state === "open");
  const blockers = deploy?.readiness?.blockers || [];
  const openIssues = issues.filter(isOpenIssue);

  const linksFor = (id) => {
    const elements = [...new Set((designRows.get(id)?.links || []).filter((l) => l.concrete !== false).map((l) => `${l.section}: ${l.label}`))];
    const code = codeRows.get(id);
    const t = testRows.get(id);
    const mentions = new RegExp(`\\b${escapeRe(id)}\\b`);
    return {
      design: design ? { elements } : null,
      code: dev ? { status: code?.status || "unknown", files: code?.files || [] } : null,
      findings: dev
        ? openFindings
            .filter((f) => (f.requirementIds || []).includes(id))
            .map((f) => ({ id: f.id, title: text(f.title), severity: f.severity, file: f.file || "" }))
        : null,
      tests: test
        ? {
            cases: (t?.cases || []).map((cid) => ({ id: cid, title: caseTitle.get(cid) || "" })),
            automated: t?.tests || [],
            passed: t?.passed || 0,
            failed: t?.failed || 0,
          }
        : null,
      blockers: deploy ? blockers.filter((b) => mentions.test(`${b.title} ${b.detail}`)).map((b) => text(b.title)) : null,
      issues: openIssues
        .filter((i) => (i.triage?.requirementIds || []).includes(id))
        .map((i) => ({ id: String(i._id), title: text(i.title) })),
    };
  };

  const rows = [
    ...changes.changed.map((r) => ({ ...r, change: "changed", ...linksFor(r.id) })),
    ...changes.removed.map((r) => ({ ...r, change: "removed", ...linksFor(r.id) })),
  ].sort(byId);

  // Totals count each linked thing once, even when it is linked to several changed requirements.
  const unique = (pick) => new Set(rows.flatMap((r) => pick(r) || []));
  const testIds = unique((r) => r.tests?.automated);
  const totals = {
    requirements: rows.length,
    added: changes.added.length,
    designElements: unique((r) => r.design?.elements).size,
    files: unique((r) => r.code?.files).size,
    findings: unique((r) => r.findings?.map((f) => f.id)).size,
    cases: unique((r) => r.tests?.cases.map((c) => c.id)).size,
    tests: testIds.size,
    failingTests: [...testIds].filter((id) => ["failed", "error"].includes(resultById.get(id)?.status)).length,
    blockers: unique((r) => r.blockers).size,
    issues: unique((r) => r.issues.map((i) => i.id)).size,
  };

  return {
    basedOnVersion: approved?.version ?? null,
    nextVersion: (approved?.version || 0) + 1,
    changes,
    rows,
    totals,
    phases: phaseEffects({ approved, design, dev, test, deploy, openIssues: totals.issues }),
  };
};

module.exports = { computeImpact, diffRequirements };
