/*
 * Release readiness: score and go / no-go decision from fixed, explainable rules (no AI).
 *
 *   Category          Weight   Based on
 *   Code review        30 %    code health of the approved code review (open findings weighted by
 *                              severity, per 1,000 lines of code; same number as in Development)
 *   Testing            25 %    pass rate (60 %) and share of requirements with automated tests (40 %)
 *   Security           30 %    dependency vulnerabilities + failed security checks
 *   Configuration      15 %    configuration / container / reliability / CI / documentation checks
 *
 * Decision: any blocker → NO-GO; otherwise GO only if score ≥ 80 AND there are no open high-severity
 * findings or high-severity vulnerabilities; else GO WITH RISKS.
 */

const WEIGHTS = { codeReview: 0.3, testing: 0.25, security: 0.3, configuration: 0.15 };
const { codeHealth, codeLinesOf } = require("../development/health");

const VULN_PENALTY = { critical: 20, high: 10, moderate: 3, low: 1 };
const GO_THRESHOLD = 80;
const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));

/**
 * @param {{ checks, audit, development, testing, requirements }} input
 *   development: approved DevelopmentSet (findings, requirementMap)
 *   testing:     approved TestingSet (summary, coverage, analyses, results)
 */
const assessReadiness = ({ checks, audit, development, testing, requirements }) => {
  const open = (development?.findings || []).filter((f) => f.state === "open");
  const count = (sev) => open.filter((f) => f.severity === sev).length;
  const priority = new Map(
    [...(requirements?.functional_requirements || []), ...(requirements?.non_functional_requirements || [])].map((r) => [r.id, r.priority])
  );

  // ── category scores ───────────────────────────────────────
  const codeReview = clamp(codeHealth(open, codeLinesOf(development)).score);
  const ts = testing?.summary || {};
  const cov = testing?.coverage || {};
  const testCoverage = cov.total ? (cov.tested / cov.total) * 100 : 0;
  const testingScore = clamp(0.6 * (ts.passRate || 0) + 0.4 * testCoverage);
  const v = audit?.counts || {};
  const securityChecks = checks.filter((c) => c.category === "security");
  const security = clamp(
    100 -
      Object.entries(VULN_PENALTY).reduce((s, [sev, p]) => s + (v[sev] || 0) * p, 0) -
      securityChecks.filter((c) => c.status === "fail").length * 25 -
      securityChecks.filter((c) => c.status === "warn").length * 5
  );
  const configChecks = checks.filter((c) => c.category !== "security");
  const configuration = clamp(
    100 - configChecks.filter((c) => c.status === "fail").length * 20 - configChecks.filter((c) => c.status === "warn").length * 7
  );
  const categories = { codeReview, testing: testingScore, security, configuration };
  const score = clamp(Object.entries(WEIGHTS).reduce((s, [k, w]) => s + categories[k] * w, 0));

  // ── blockers (any one → NO-GO) ────────────────────────────
  const blockers = [];
  if (count("critical")) {
    blockers.push({
      source: "Code review",
      title: `${count("critical")} critical finding(s) still open`,
      detail: open.filter((f) => f.severity === "critical").map((f) => `${f.title} (${f.file}:${f.line})`).join("; "),
    });
  }
  checks.filter((c) => c.status === "fail" && c.blocking).forEach((c) => blockers.push({ source: "Configuration check", title: c.title, detail: c.detail }));
  if (v.critical) {
    blockers.push({
      source: "Dependency audit",
      title: `${v.critical} critical dependency vulnerability(ies)`,
      detail: audit.vulnerabilities.filter((x) => x.severity === "critical").map((x) => `${x.package}: ${x.title}`).join("; "),
    });
  }
  // High-priority requirements with tests that fail because of a code bug.
  const codeBugTests = new Set((testing?.analyses || []).filter((a) => a.verdict === "code-bug").map((a) => a.testId));
  const failingHigh = (cov.rows || []).filter(
    (r) => r.status === "failing" && priority.get(r.id) === "High" && r.tests.some((t) => codeBugTests.has(t))
  );
  if (failingHigh.length) {
    blockers.push({
      source: "Testing",
      title: `High-priority requirement(s) fail their tests: ${failingHigh.map((r) => r.id).join(", ")}`,
      detail: failingHigh.map((r) => `${r.id}: ${r.failed} failing test(s) confirmed as code bugs`).join("; "),
    });
  }
  // High-priority functional requirements with no implementation at all.
  const missingHigh = (development?.requirementMap || []).filter((r) => r.status === "missing" && r.priority === "High" && r.type === "Functional");
  if (missingHigh.length) {
    blockers.push({
      source: "Code review",
      title: `High-priority requirement(s) not implemented: ${missingHigh.map((r) => r.id).join(", ")}`,
      detail: missingHigh.map((r) => `${r.id}: ${r.description}`).join("; "),
    });
  }

  // ── risks (shown, do not block) ───────────────────────────
  const risks = [];
  if (count("high")) risks.push({ source: "Code review", title: `${count("high")} high-severity finding(s) open` });
  if (v.high) risks.push({ source: "Dependency audit", title: `${v.high} high-severity dependency vulnerability(ies)` });
  if (v.moderate) risks.push({ source: "Dependency audit", title: `${v.moderate} moderate dependency vulnerability(ies)` });
  checks.filter((c) => c.status === "fail" && !c.blocking).forEach((c) => risks.push({ source: "Configuration check", title: c.title }));
  checks.filter((c) => c.status === "warn" && c.severity !== "low").forEach((c) => risks.push({ source: "Configuration check", title: c.title }));
  const untested = (cov.rows || []).filter((r) => r.status === "untested");
  if (untested.length) risks.push({ source: "Testing", title: `${untested.length} requirement(s) have no automated test: ${untested.map((r) => r.id).join(", ")}` });
  const missingOther = (development?.requirementMap || []).filter((r) => r.status === "missing" && !missingHigh.includes(r));
  if (missingOther.length) risks.push({ source: "Code review", title: `Not implemented: ${missingOther.map((r) => r.id).join(", ")}` });

  const seriousOpen = count("high") > 0 || (v.high || 0) > 0;
  const decision = blockers.length ? "no-go" : score >= GO_THRESHOLD && !seriousOpen ? "go" : "go-with-risks";
  return { score, decision, categories, weights: WEIGHTS, threshold: GO_THRESHOLD, blockers, risks };
};

module.exports = { assessReadiness, WEIGHTS, GO_THRESHOLD };
