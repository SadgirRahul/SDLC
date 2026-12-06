/*
 * Maintenance rules (no AI): duplicates, priority, impact score and chart data.
 *
 * Impact (1-10)  = severity points (critical 6, high 4, medium 2, low 1)
 *                + linked requirement priority (High +2, Medium +1)
 *                + 1 per duplicate report (max +2), capped at 10.
 * Priority       P1: critical, or high on a High-priority requirement
 *                P2: high · P3: medium · P4: low or untriaged
 * Effort         from triage: small 1, medium 2, large 3 (x-axis of the impact/effort chart)
 */
const { cosineSimilarity } = require("../duplicateService");

const SEVERITY_POINTS = { critical: 6, high: 4, medium: 2, low: 1 };
const EFFORT_POINTS = { small: 1, medium: 2, large: 3 };
const DUPLICATE_THRESHOLD = 0.6;

const issueText = (i) => `${i.title} ${String(i.body || "").slice(0, 600)}`;

/**
 * Groups of likely-duplicate open issues (cosine similarity on title + description).
 * @returns {Map<string, {groupId: string, ids: string[], similarity: number}>} by issue id
 */
const findDuplicates = (issues) => {
  const active = issues.filter((i) => i.state !== "closed");
  const byId = new Map();
  let group = 0;
  for (let a = 0; a < active.length; a++) {
    const ia = active[a];
    if (byId.has(String(ia._id))) continue;
    const members = [String(ia._id)];
    let best = 0;
    for (let b = a + 1; b < active.length; b++) {
      const ib = active[b];
      if (byId.has(String(ib._id))) continue;
      const sim = cosineSimilarity(issueText(ia), issueText(ib));
      if (sim >= DUPLICATE_THRESHOLD) {
        members.push(String(ib._id));
        best = Math.max(best, sim);
      }
    }
    if (members.length > 1) {
      group += 1;
      const entry = { groupId: `D${group}`, ids: members, similarity: Math.round(best * 100) / 100 };
      members.forEach((id) => byId.set(id, entry));
    }
  }
  return byId;
};

/** Priority, impact and effort for one issue. */
const score = (issue, requirementPriority = new Map(), duplicateCount = 0) => {
  const t = issue.triage || {};
  const reqPriorities = (t.requirementIds || []).map((id) => requirementPriority.get(id)).filter(Boolean);
  const topReq = reqPriorities.includes("High") ? "High" : reqPriorities.includes("Medium") ? "Medium" : reqPriorities.length ? "Low" : null;
  const impact = Math.min(
    10,
    (SEVERITY_POINTS[t.severity] || 1) + (topReq === "High" ? 2 : topReq === "Medium" ? 1 : 0) + Math.min(2, duplicateCount)
  );
  let priority = "P4";
  if (t.status === "done") {
    if (t.severity === "critical" || (t.severity === "high" && topReq === "High")) priority = "P1";
    else if (t.severity === "high") priority = "P2";
    else if (t.severity === "medium") priority = "P3";
  }
  return { priority, impact, effort: EFFORT_POINTS[t.effort] || null, topRequirementPriority: topReq };
};

/** Issues enriched with duplicate group, priority and impact, sorted for the board. */
const enrich = (issues, requirements) => {
  const reqPriority = new Map(
    [...(requirements?.functional_requirements || []), ...(requirements?.non_functional_requirements || [])].map((r) => [r.id, r.priority])
  );
  const dups = findDuplicates(issues);
  const order = { P1: 0, P2: 1, P3: 2, P4: 3 };
  return issues
    .map((i) => {
      const obj = typeof i.toObject === "function" ? i.toObject() : i;
      const dup = dups.get(String(obj._id)) || null;
      return { ...obj, id: String(obj._id), duplicate: dup, ...score(obj, reqPriority, dup ? dup.ids.length - 1 : 0) };
    })
    .sort((a, b) => order[a.priority] - order[b.priority] || b.impact - a.impact || new Date(b.createdAt) - new Date(a.createdAt));
};

/** Numbers for the Insights charts. */
const insights = (enriched, requirements) => {
  const active = enriched.filter((i) => i.state !== "closed");
  const count = (list, key) => list.reduce((m, i) => ((m[key(i)] = (m[key(i)] || 0) + 1), m), {});
  const allReqs = [...(requirements?.functional_requirements || []), ...(requirements?.non_functional_requirements || [])];
  const perRequirement = allReqs
    .map((r) => ({
      id: r.id,
      description: r.description,
      priority: r.priority,
      open: active.filter((i) => i.state !== "resolved" && (i.triage?.requirementIds || []).includes(r.id)).length,
      resolved: active.filter((i) => i.state === "resolved" && (i.triage?.requirementIds || []).includes(r.id)).length,
    }))
    .filter((r) => r.open + r.resolved > 0)
    .sort((a, b) => b.open - a.open || b.resolved - a.resolved);
  return {
    total: enriched.length,
    byState: count(enriched, (i) => i.state),
    byType: count(active, (i) => i.triage?.type || "untriaged"),
    byPriority: count(
      active.filter((i) => i.state !== "resolved"),
      (i) => i.priority
    ),
    bySource: count(enriched, (i) => i.source),
    perRequirement,
    matrix: active
      .filter((i) => i.state !== "resolved" && i.effort)
      .map((i) => ({ id: i.id, title: i.title, impact: i.impact, effort: i.effort, priority: i.priority, type: i.triage.type })),
    duplicateGroups: new Set(enriched.filter((i) => i.duplicate).map((i) => i.duplicate.groupId)).size,
    untriaged: enriched.filter((i) => i.triage?.status !== "done").length,
  };
};

module.exports = { findDuplicates, score, enrich, insights, SEVERITY_POINTS, EFFORT_POINTS };
