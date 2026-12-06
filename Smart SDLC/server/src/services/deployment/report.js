/*
 * The one AI step of Phase 5: turn the computed facts into a readable report, a remediation plan,
 * a deployment checklist and a rollback plan. The decision and score are NOT the AI's: they are
 * passed in and must not be changed.
 */
const { z } = require("zod");

const text = (fallback = "") => z.string().trim().catch(fallback);
const oneOf = (values, fallback) =>
  z
    .string()
    .transform((s) => (values.includes(s.trim().toLowerCase()) ? s.trim().toLowerCase() : fallback))
    .catch(fallback);

const reportSchema = z.object({
  summary: z.string().trim().min(20),
  remediation: z
    .array(
      z.object({
        title: z.string().trim().min(1),
        why: text(),
        effort: oneOf(["small", "medium", "large"], "medium"),
        blocking: z.boolean().catch(false),
      })
    )
    .min(1),
  checklist: z
    .array(
      z.object({
        stage: oneOf(["before", "deploy", "after", "rollback"], "before"),
        item: z.string().trim().min(1),
        detail: text(),
      })
    )
    .min(4),
  rollbackPlan: text(),
  monitoring: z.array(z.string().trim()).catch([]),
});

const DECISION_LABEL = { go: "GO", "go-with-risks": "GO WITH RISKS", "no-go": "NO-GO" };

const reportPrompt = ({ projectName, readiness, checks, audit, development, testing, design }) => ({
  system:
    "You are a release manager writing the deployment readiness report for a university final-year project. " +
    "Write plainly and specifically. The decision and score were computed by fixed rules: state them exactly, never change them. Reply with ONE JSON object only.",
  user: `Project: ${projectName}

DECISION (computed, do not change): ${DECISION_LABEL[readiness.decision]} · readiness score ${readiness.score}/100 (go threshold ${readiness.threshold})
Category scores: code review ${readiness.categories.codeReview}, testing ${readiness.categories.testing}, security ${readiness.categories.security}, configuration ${readiness.categories.configuration}

BLOCKERS
${readiness.blockers.map((b) => `- [${b.source}] ${b.title}: ${b.detail}`).join("\n") || "- none"}

RISKS
${readiness.risks.map((r) => `- [${r.source}] ${r.title}`).join("\n") || "- none"}

OPEN CODE REVIEW FINDINGS (critical/high)
${(development?.findings || []).filter((f) => f.state === "open" && ["critical", "high"].includes(f.severity)).map((f) => `- ${f.severity}: ${f.title} (${f.file}:${f.line})`).join("\n") || "- none"}

TEST RESULTS: ${testing?.summary?.passed ?? 0}/${testing?.summary?.executed ?? 0} passed; ${testing?.summary?.codeBugs ?? 0} failures confirmed as code bugs.

FAILED / WARNING CHECKS
${checks.filter((c) => c.status === "fail" || c.status === "warn").map((c) => `- ${c.status}: ${c.title}. ${c.detail}`).join("\n") || "- none"}

DEPENDENCY VULNERABILITIES: ${JSON.stringify(audit.counts)}
${audit.vulnerabilities.slice(0, 10).map((v) => `- ${v.severity} ${v.package}: ${v.title} (${v.fix})`).join("\n")}

DESIGNED DEPLOYMENT
${design?.deployment ? design.deployment.nodes.map((n) => `- ${n.name} (${n.kind}): ${n.hosts.join(", ")}`).join("\n") : "- not specified"}
Tech stack: ${(design?.techStack?.layers || []).map((l) => `${l.layer}=${l.choices.map((c) => c.name).join("/")}`).join("; ") || "not specified"}

Write:
- "summary": 3-5 sentences for a reviewer: the decision, the main reasons, and what must happen before release.
- "remediation": ordered list of actions, blockers first. Each has a concrete "title", "why" (impact), "effort" (small/medium/large) and "blocking" (true if it fixes a blocker).
- "checklist": 10-18 concrete steps for this project's stack and designed deployment, each with "stage": before (pre-deployment checks), deploy, after (verification), rollback.
- "rollbackPlan": how to roll back this release safely (2-4 sentences).
- "monitoring": 3-6 things to watch after release, tied to the requirements (e.g. response time, error rate).

Return exactly:
{"summary":"","remediation":[{"title":"","why":"","effort":"small","blocking":true}],"checklist":[{"stage":"before","item":"","detail":""}],"rollbackPlan":"","monitoring":[""]}`,
});

module.exports = { reportSchema, reportPrompt, DECISION_LABEL };
