/*
 * Issue sources for Maintenance, turned into Issue documents (not saved here).
 *   GitHub Issues          open issues of the connected repository (pull requests excluded)
 *   Earlier phases         open critical/high code review findings, and failing tests that the
 *                          testing phase confirmed as code bugs
 * `sourceRef` identifies each item in its source so re-importing never duplicates it.
 */

const fromGithubIssue = (gi) => ({
  source: "github",
  sourceRef: `github#${gi.number}`,
  number: gi.number,
  url: gi.html_url,
  title: String(gi.title || "").slice(0, 300),
  body: String(gi.body || "").slice(0, 20000),
  reporter: gi.user?.login || "",
  labels: (gi.labels || []).map((l) => (typeof l === "string" ? l : l.name)).filter(Boolean),
  state: "open",
});

const SEVERITY_FROM_FINDING = { critical: "critical", high: "high" };

/** Open critical/high findings of the approved code review. */
const fromFindings = (development) =>
  (development?.findings || [])
    .filter((f) => f.state === "open" && SEVERITY_FROM_FINDING[f.severity])
    .map((f) => ({
      source: "finding",
      sourceRef: `finding:${f.id}`,
      title: `${f.title} (${f.file}${f.line ? `:${f.line}` : ""})`.slice(0, 300),
      body: [f.explanation || f.message, f.suggestion ? `Suggested fix: ${f.suggestion}` : ""].filter(Boolean).join("\n\n"),
      reporter: `Code review v${development.version}`,
      labels: [f.category, f.severity].filter(Boolean),
      hints: { file: f.file, line: f.line, severity: f.severity, category: f.category, requirementIds: f.requirementIds || [] },
    }));

/** Failing tests that the testing phase attributed to a bug in the code. */
const fromTestFailures = (testing) => {
  const results = new Map((testing?.results || []).map((t) => [t.id, t]));
  return (testing?.analyses || [])
    .filter((a) => a.verdict === "code-bug")
    .map((a) => {
      const t = results.get(a.testId) || {};
      return {
        source: "test",
        sourceRef: `test:${a.testId}`,
        title: `Failing test: ${t.title || a.testId}`.slice(0, 300),
        body: [a.explanation, a.fix ? `Fix: ${a.fix}` : "", t.failureMessage ? `Failure:\n${String(t.failureMessage).slice(0, 1500)}` : ""].filter(Boolean).join("\n\n"),
        reporter: `Tests v${testing.version}`,
        labels: ["test-failure"],
        hints: { file: t.file, requirementIds: [...new Set([...(a.requirementIds || []), ...(t.requirementIds || [])])] },
      };
    });
};

module.exports = { fromGithubIssue, fromFindings, fromTestFailures };
