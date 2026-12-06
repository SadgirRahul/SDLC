const test = require("node:test");
const assert = require("node:assert/strict");
const { findDuplicates, score, enrich, insights } = require("../src/services/maintenance/rules");
const { fromGithubIssue, fromFindings, fromTestFailures } = require("../src/services/maintenance/importers");
const { appendRequirement, nextId } = require("../src/services/maintenance/requirementsBridge");
const { cleanIds } = require("../src/services/maintenance/ai");

const requirements = {
  functional_requirements: [
    { id: "FR-1", priority: "High", description: "Register" },
    { id: "FR-9", priority: "Medium", description: "Wishlist" },
  ],
  non_functional_requirements: [{ id: "NFR-1", priority: "High", description: "Security" }],
};
const issue = (id, over = {}) => ({
  _id: id,
  state: "open",
  title: `Issue ${id}`,
  body: "",
  createdAt: new Date(2026, 10, Number(String(id).replace(/\D/g, "")) || 1),
  triage: { status: "pending", requirementIds: [] },
  ...over,
});

test("priority rules: critical → P1, high on a High requirement → P1, high → P2, untriaged → P4", () => {
  const reqP = new Map([["FR-1", "High"], ["FR-9", "Medium"]]);
  assert.equal(score(issue("a", { triage: { status: "done", severity: "critical", requirementIds: [] } }), reqP).priority, "P1");
  assert.equal(score(issue("b", { triage: { status: "done", severity: "high", requirementIds: ["FR-1"] } }), reqP).priority, "P1");
  assert.equal(score(issue("c", { triage: { status: "done", severity: "high", requirementIds: ["FR-9"] } }), reqP).priority, "P2");
  assert.equal(score(issue("d", { triage: { status: "done", severity: "medium" } }), reqP).priority, "P3");
  assert.equal(score(issue("e", { triage: { status: "pending", severity: "critical" } }), reqP).priority, "P4", "not triaged yet");
});

test("impact combines severity, requirement priority and duplicates, capped at 10", () => {
  const reqP = new Map([["FR-1", "High"]]);
  const t = { status: "done", severity: "critical", effort: "small", requirementIds: ["FR-1"] };
  assert.equal(score(issue("a", { triage: t }), reqP, 0).impact, 8);
  assert.equal(score(issue("a", { triage: t }), reqP, 5).impact, 10);
  assert.equal(score(issue("a", { triage: { ...t, severity: "low", requirementIds: [] } }), reqP).impact, 1);
  assert.equal(score(issue("a", { triage: t }), reqP).effort, 1);
});

test("duplicate reports are grouped; closed issues are ignored", () => {
  const issues = [
    issue("1", { title: "Checkout total skips the first cart item", body: "order total is wrong" }),
    issue("2", { title: "Order total wrong: first cart item skipped at checkout", body: "" }),
    issue("3", { title: "Add dark mode to the product page", body: "" }),
    issue("4", { title: "Checkout total skips the first cart item", state: "closed" }),
  ];
  const dups = findDuplicates(issues);
  assert.equal(dups.get("1").groupId, dups.get("2").groupId);
  assert.ok(!dups.has("3"));
  assert.ok(!dups.has("4"));
});

test("enrich sorts by priority then impact; insights count by type, requirement and the matrix", () => {
  const issues = [
    issue("1", { triage: { status: "done", type: "bug", severity: "medium", effort: "small", requirementIds: ["FR-9"] } }),
    issue("2", { triage: { status: "done", type: "security", severity: "critical", effort: "large", requirementIds: ["NFR-1"] } }),
    issue("3", { state: "resolved", triage: { status: "done", type: "bug", severity: "high", effort: "small", requirementIds: ["FR-1"] } }),
    issue("4"),
  ];
  const e = enrich(issues, requirements);
  assert.deepEqual(e.map((i) => i.id), ["2", "3", "1", "4"]);
  const ins = insights(e, requirements);
  assert.equal(ins.byType.security, 1);
  assert.equal(ins.byType.untriaged, 1);
  assert.equal(ins.untriaged, 1);
  assert.deepEqual(ins.matrix.map((m) => m.id), ["2", "1"], "resolved and untriaged issues are not on the matrix");
  assert.deepEqual(
    ins.perRequirement.map((r) => [r.id, r.open, r.resolved]),
    [["FR-9", 1, 0], ["NFR-1", 1, 0], ["FR-1", 0, 1]]
  );
});

test("importers: GitHub issue, open critical/high findings and code-bug test failures", () => {
  const gh = fromGithubIssue({ number: 12, html_url: "https://github.com/o/r/issues/12", title: "Login fails", body: "steps", user: { login: "ana" }, labels: [{ name: "bug" }] });
  assert.equal(gh.sourceRef, "github#12");
  assert.deepEqual(gh.labels, ["bug"]);

  const f = fromFindings({
    version: 1,
    findings: [
      { id: "semgrep:x:a.js:9", state: "open", severity: "critical", title: "SQL injection", file: "a.js", line: 9, category: "security", requirementIds: ["FR-6"] },
      { id: "y", state: "open", severity: "low", title: "Unused var", file: "b.js", line: 1 },
      { id: "z", state: "fixed", severity: "high", title: "Fixed already", file: "c.js", line: 2 },
    ],
  });
  assert.equal(f.length, 1);
  assert.equal(f[0].sourceRef, "finding:semgrep:x:a.js:9");
  assert.match(f[0].title, /SQL injection \(a\.js:9\)/);
  assert.deepEqual(f[0].hints.requirementIds, ["FR-6"]);

  const t = fromTestFailures({
    version: 2,
    results: [{ id: "t1", title: "[FR-5] total", file: "tests/p.test.js", failureMessage: "Expected 65", requirementIds: ["FR-5"] }],
    analyses: [
      { testId: "t1", verdict: "code-bug", explanation: "Off by one", requirementIds: ["FR-4"] },
      { testId: "t2", verdict: "test-bug" },
    ],
  });
  assert.equal(t.length, 1);
  assert.equal(t[0].sourceRef, "test:t1");
  assert.deepEqual(t[0].hints.requirementIds.sort(), ["FR-4", "FR-5"]);
});

test("AI output: requirement IDs are normalised and invented ones dropped", () => {
  assert.deepEqual(cleanIds(["fr1", "FR-9", "FR-99", "NFR 1", "FR-1"], new Set(["FR-1", "FR-9", "NFR-1"])), ["FR-1", "FR-9", "NFR-1"]);
});

test("requirements bridge appends with the next free ID and never reuses one", () => {
  assert.equal(nextId([{ id: "FR-1" }, { id: "FR-10" }, { id: "FR-3" }], "FR"), "FR-11");
  const r = appendRequirement(requirements, { type: "non-functional", description: "The system shall hash passwords with bcrypt (12 rounds).", priority: "High", category: "Security" });
  assert.equal(r.id, "NFR-2");
  assert.equal(r.requirements.non_functional_requirements.length, 2);
  assert.equal(r.requirements.functional_requirements.length, 2, "other list untouched");
  assert.equal(requirements.non_functional_requirements.length, 1, "input not mutated");
  const f = appendRequirement(requirements, { type: "functional", description: "The system shall let users remove items from the wishlist." });
  assert.equal(f.id, "FR-10");
});

const { buildTraceability } = require("../src/controllers/traceabilityController");

test("traceability joins every phase per requirement and rates its health", () => {
  const t = buildTraceability({
    reqs: { version: 5, requirements: { functional_requirements: [{ id: "FR-1", priority: "High", description: "Register" }, { id: "FR-9", priority: "Medium", description: "Wishlist" }], non_functional_requirements: [{ id: "NFR-2", priority: "High", description: "Fast" }] } },
    design: { version: 1, coverage: { rows: [{ id: "FR-1", links: [{ section: "API", label: "POST /register", concrete: true }] }, { id: "FR-9", links: [{ section: "Architecture rationale", label: "x", concrete: false }] }, { id: "NFR-2", links: [{ section: "Component", label: "Cache", concrete: true }] }] } },
    dev: { version: 1, requirementMap: [{ id: "FR-1", status: "implemented", files: ["a.js"] }, { id: "FR-9", status: "missing", files: [] }, { id: "NFR-2", status: "implemented", files: [] }], findings: [{ state: "open", severity: "critical", title: "Plain password", requirementIds: ["FR-1"] }] },
    test: { version: 1, coverage: { rows: [{ id: "FR-1", status: "failing", passed: 1, failed: 2 }, { id: "NFR-2", status: "passing", passed: 2, failed: 0 }] } },
    deploy: { version: 1, readiness: { decision: "no-go", score: 51, blockers: [{ title: "High-priority requirement(s) fail their tests: FR-1", detail: "" }] } },
    issues: [{ state: "open", triage: { requirementIds: ["FR-1"] }, title: "Login broken" }],
  });
  const by = Object.fromEntries(t.rows.map((r) => [r.id, r]));
  assert.equal(by["FR-1"].design.status, "covered");
  assert.equal(by["FR-1"].findings.worst, "critical");
  assert.equal(by["FR-1"].tests.status, "failing");
  assert.equal(by["FR-1"].blocker, true);
  assert.equal(by["FR-1"].issues.open, 1);
  assert.equal(by["FR-1"].health, "bad");
  assert.equal(by["FR-9"].design.status, "uncovered", "rationale-only mention is not coverage");
  assert.equal(by["FR-9"].code.status, "missing");
  assert.equal(by["FR-9"].tests.status, "untested");
  assert.equal(by["NFR-2"].health, "good");
  assert.deepEqual(t.readiness, { decision: "no-go", score: 51 });
});
