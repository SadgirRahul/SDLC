/*
 * The two AI steps of Maintenance:
 *   triage      classify issues (type, severity, effort), link them to requirements and files,
 *               summarise and suggest a fix. Batched; invented IDs and files are dropped.
 *   recommend   improvement recommendations from issue patterns and earlier-phase gaps; some
 *               propose a new requirement that can be sent to the Requirements phase.
 */
const { z } = require("zod");
const { callJson } = require("../llm");

const text = (fallback = "") => z.string().trim().catch(fallback);
const ids = z.array(z.string().trim()).catch([]);
const oneOf = (values, fallback) =>
  z
    .string()
    .transform((s) => (values.includes(s.trim().toLowerCase()) ? s.trim().toLowerCase() : fallback))
    .catch(fallback);

const triageSchema = z.object({
  issues: z
    .array(
      z.object({
        key: z.string().trim().min(1),
        type: oneOf(["bug", "security", "performance", "feature", "question"], "bug"),
        severity: oneOf(["critical", "high", "medium", "low"], "medium"),
        effort: oneOf(["small", "medium", "large"], "medium"),
        summary: text(),
        requirementIds: ids,
        files: ids,
        suggestedFix: text(),
      })
    )
    .min(1),
});

const recommendSchema = z.object({
  recommendations: z
    .array(
      z.object({
        title: z.string().trim().min(1),
        rationale: text(),
        kind: oneOf(["fix", "improvement", "new-requirement"], "improvement"),
        impact: oneOf(["high", "medium", "low"], "medium"),
        relatedRequirementIds: ids,
        relatedIssueKeys: ids,
        proposedRequirement: z
          .object({
            type: oneOf(["functional", "non-functional"], "functional"),
            description: z.string().trim().min(10),
            priority: oneOf(["high", "medium", "low"], "medium"),
            category: text("General"),
          })
          .nullable()
          .catch(null),
      })
    )
    .min(1),
});

const normalizeReqId = (raw) => {
  const m = String(raw || "").toUpperCase().replace(/\s+/g, "").match(/^(NFR|FR)-?(\d+)$/);
  return m ? `${m[1]}-${Number(m[2])}` : null;
};
const cleanIds = (list, valid) => [...new Set((list || []).map(normalizeReqId).filter((id) => id && valid.has(id)))];

const reqLines = (requirements) =>
  [...(requirements?.functional_requirements || []), ...(requirements?.non_functional_requirements || [])].map(
    (r) => `${r.id} [${r.priority}] ${r.description}`
  );

const SYSTEM =
  "You are a senior software maintainer triaging and planning work for a university final-year project. Be specific and grounded in the information given. Reply with ONE JSON object only.";

/**
 * @param {object[]} issues   [{ key, title, body, labels, hints }]
 * @param {{ projectName, requirements, files: string[], requirementMap }} ctx
 */
const triageIssues = async (issues, ctx) => {
  const valid = new Set(reqLines(ctx.requirements).map((l) => l.split(" ")[0]));
  const fileSet = new Set(ctx.files || []);
  const out = await callJson({
    system: SYSTEM,
    user: `Project: ${ctx.projectName}

APPROVED REQUIREMENTS
${reqLines(ctx.requirements).join("\n")}

WHICH FILES IMPLEMENT WHICH REQUIREMENT (from the code review)
${(ctx.requirementMap || []).filter((r) => r.files?.length).map((r) => `${r.id}: ${r.files.join(", ")}`).join("\n") || "(not available)"}

REPOSITORY FILES
${(ctx.files || []).join(", ") || "(not available)"}

ISSUES TO TRIAGE
${issues
  .map(
    (i) => `--- key: ${i.key}
title: ${i.title}
labels: ${(i.labels || []).join(", ") || "-"}
${i.hints ? `known: ${JSON.stringify(i.hints)}\n` : ""}description: ${String(i.body || "").slice(0, 1500) || "-"}`
  )
  .join("\n\n")}

For EVERY issue (use its exact "key") give:
- "type": bug, security, performance, feature (a request for new behaviour) or question
- "severity": critical (data loss, security breach, system unusable), high (core feature broken), medium (feature partly broken, workaround exists), low (cosmetic, minor)
- "effort": small (< 2 hours), medium (about a day), large (several days)
- "summary": one sentence in plain words
- "requirementIds": the approved requirements this issue affects (only IDs from the list; [] if none)
- "files": the repository files most likely involved (only paths from the list; [] if unknown)
- "suggestedFix": the concrete change to make (1-2 sentences)

Return exactly: {"issues":[{"key":"","type":"bug","severity":"medium","effort":"small","summary":"","requirementIds":[],"files":[],"suggestedFix":""}]}`,
    schema: triageSchema,
    label: "maintenance-triage",
    maxTokens: 6000,
    temperature: 0,
  });
  const byKey = new Map(out.issues.map((t) => [t.key, t]));
  return issues.map((i) => {
    const t = byKey.get(i.key);
    if (!t) return { key: i.key, missing: true };
    return {
      key: i.key,
      type: t.type,
      severity: t.severity,
      effort: t.effort,
      summary: t.summary,
      requirementIds: cleanIds(t.requirementIds, valid),
      files: [...new Set(t.files.filter((f) => fileSet.has(f)))],
      suggestedFix: t.suggestedFix,
    };
  });
};

/**
 * @param {{ projectName, requirements, issues, development, testing, deployment }} ctx
 */
const recommendImprovements = async (ctx) => {
  const valid = new Set(reqLines(ctx.requirements).map((l) => l.split(" ")[0]));
  const issueKeys = new Set(ctx.issues.map((i) => i.key));
  const out = await callJson({
    system: SYSTEM,
    user: `Project: ${ctx.projectName}

APPROVED REQUIREMENTS
${reqLines(ctx.requirements).join("\n")}

ISSUES (key | state | priority | type | requirements | title)
${ctx.issues.map((i) => `${i.key} | ${i.state} | ${i.priority} | ${i.type || "untriaged"} | ${(i.requirementIds || []).join(",") || "-"} | ${i.title}`).join("\n") || "(none)"}

UNIMPLEMENTED OR PARTIAL REQUIREMENTS (code review)
${(ctx.development?.requirementMap || []).filter((r) => r.status !== "implemented").map((r) => `${r.id} ${r.status}: ${r.gaps || r.description}`).join("\n") || "(none)"}

REQUIREMENTS WITHOUT AUTOMATED TESTS (testing)
${(ctx.testing?.coverage?.rows || []).filter((r) => r.status === "untested").map((r) => r.id).join(", ") || "(none)"}

DEPLOYMENT ASSESSMENT: ${ctx.deployment?.readiness ? `${ctx.deployment.readiness.decision} ${ctx.deployment.readiness.score}/100` : "not available"}
Risks: ${(ctx.deployment?.readiness?.risks || []).map((r) => r.title).join("; ") || "-"}

Recommend 4-8 improvements for the next iteration, most valuable first. Look for patterns (several issues in one area, missing capabilities users ask for, quality gaps).
- "kind": fix (resolve existing problems), improvement (better quality without new behaviour), or new-requirement (the system needs a capability or constraint the requirements do not have yet).
- For new-requirement, and for improvements that should become a measurable requirement (e.g. a security or performance constraint), give "proposedRequirement" written like the approved ones ("The system shall ...", specific and testable). Otherwise null.
- "relatedRequirementIds": only IDs from the list. "relatedIssueKeys": only keys from the issue list.

Return exactly: {"recommendations":[{"title":"","rationale":"","kind":"improvement","impact":"high","relatedRequirementIds":[],"relatedIssueKeys":[],"proposedRequirement":{"type":"non-functional","description":"The system shall ...","priority":"high","category":""}}]}`,
    schema: recommendSchema,
    label: "maintenance-recommend",
    maxTokens: 5000,
    temperature: 0.2,
  });
  return out.recommendations.map((r, i) => ({
    id: `REC-${i + 1}`,
    title: r.title,
    rationale: r.rationale,
    kind: r.kind,
    impact: r.impact,
    relatedRequirementIds: cleanIds(r.relatedRequirementIds, valid),
    relatedIssueKeys: r.relatedIssueKeys.filter((k) => issueKeys.has(k)),
    proposedRequirement: r.proposedRequirement
      ? {
          ...r.proposedRequirement,
          priority: r.proposedRequirement.priority.charAt(0).toUpperCase() + r.proposedRequirement.priority.slice(1),
        }
      : null,
    sent: null, // { requirementId, draftId, at } once added to requirements
  }));
};

module.exports = { triageIssues, recommendImprovements, triageSchema, recommendSchema, cleanIds };
