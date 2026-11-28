const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { runChecks, suggestedFiles, parseEnvFile } = require("../src/services/deployment/checks");
const { parseNpmAudit } = require("../src/services/deployment/audit");
const { assessReadiness } = require("../src/services/deployment/readiness");

const repo = (files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deploycheck-"));
  for (const [p, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
    fs.writeFileSync(path.join(dir, p), content);
  }
  return dir;
};
const byId = (checks) => Object.fromEntries(checks.map((c) => [c.id, c]));

test("checks flag a committed .env, undocumented variables, missing start script and Docker files", () => {
  const dir = repo({
    "package.json": JSON.stringify({ name: "x", dependencies: { express: "4" } }),
    ".env": "SECRET=real",
    ".env.example": "PORT=4000\nUNUSED=1\n",
    "src/server.js": "const { DB_URL } = process.env;\napp.listen(process.env.PORT);\nconst k = process.env['API_KEY'];",
    "tests/a.test.js": "process.env.ONLY_IN_TESTS",
  });
  try {
    const ctx = runChecks(dir, { routes: [{ method: "GET", path: "/health", file: "src/app.js", line: 3 }], findings: [] });
    const c = byId(ctx.checks);
    assert.equal(c["env-file-committed"].status, "fail");
    assert.equal(c["env-file-committed"].blocking, true);
    assert.equal(c["env-example"].status, "warn");
    assert.match(c["env-example"].detail, /DB_URL/);
    assert.match(c["env-example"].detail, /API_KEY/);
    assert.ok(!/ONLY_IN_TESTS/.test(c["env-example"].detail), "test files are ignored");
    assert.equal(c["start-script"].status, "fail");
    assert.equal(c.lockfile.status, "warn");
    assert.equal(c.dockerfile.status, "warn");
    assert.equal(c["health-endpoint"].status, "pass");
    assert.equal(c.gitignore.status, "warn");
    assert.equal(c.port.status, "pass");

    const files = suggestedFiles(ctx);
    const docker = files.find((f) => f.path === "Dockerfile");
    assert.ok(docker, "Dockerfile suggested");
    assert.match(docker.content, /EXPOSE 4000/, "port taken from .env.example");
    assert.match(docker.content, /\/health/);
    assert.match(docker.content, /USER node/);
    assert.ok(files.some((f) => f.path === ".dockerignore"));
    const env = files.find((f) => f.path === ".env.example");
    assert.match(env.content, /PORT=4000/, "keeps existing values");
    assert.match(env.content, /DB_URL=\n/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("hardcoded secrets from the code review become a blocking check", () => {
  const dir = repo({ "package.json": JSON.stringify({ scripts: { start: "node a.js" } }), "a.js": "" });
  try {
    const c = byId(
      runChecks(dir, { findings: [{ state: "open", category: "security", ruleId: "hardcoded-secret-in-object", title: "Hardcoded secret", file: "src/config.js", line: 7 }] }).checks
    );
    assert.equal(c["hardcoded-secrets"].status, "fail");
    assert.equal(c["hardcoded-secrets"].blocking, true);
    assert.match(c["hardcoded-secrets"].detail, /src\/config\.js:7/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Dockerfile hardening and CI detection", () => {
  const dir = repo({
    "package.json": JSON.stringify({ scripts: { start: "node a.js", test: "jest" } }),
    Dockerfile: "FROM node:latest\nCOPY . .\nCMD node a.js",
    ".github/workflows/ci.yml": "steps:\n  - run: npm test",
    ".github/workflows/smart-sdlc-tests.yml": "platform workflow",
  });
  try {
    const c = byId(runChecks(dir, {}).checks);
    assert.equal(c.dockerfile.status, "warn");
    assert.match(c.dockerfile.detail, /not pinned/);
    assert.match(c.dockerfile.detail, /root/);
    assert.equal(c.dockerignore.status, "warn");
    assert.equal(c.ci.status, "pass");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("env file parsing", () => {
  const vars = parseEnvFile('# c\nPORT=4000\nexport NAME="shop"\n\nBAD LINE');
  assert.deepEqual([...vars], [["PORT", "4000"], ["NAME", "shop"]]);
});

test("npm audit report is normalised", () => {
  const out = parseNpmAudit({
    vulnerabilities: {
      express: { severity: "high", isDirect: true, range: "<4.20.0", via: [{ title: "Open redirect", url: "https://github.com/advisories/x", cwe: ["CWE-601"] }], fixAvailable: true },
      uuid: { severity: "moderate", isDirect: false, range: "<11", via: ["sequelize"], fixAvailable: { name: "sequelize", version: "3.30.0", isSemVerMajor: true } },
    },
  });
  assert.equal(out[0].title, "Open redirect");
  assert.equal(out[0].fix, "Run npm audit fix");
  assert.equal(out[1].title, "Through sequelize");
  assert.match(out[1].fix, /major version/);
});

const baseInput = (over = {}) => ({
  checks: [{ id: "a", category: "configuration", status: "pass" }],
  audit: { counts: { critical: 0, high: 0, moderate: 0, low: 0 }, vulnerabilities: [] },
  development: { findings: [], requirementMap: [] },
  testing: { summary: { passRate: 100 }, coverage: { total: 2, tested: 2, rows: [] }, analyses: [] },
  requirements: { functional_requirements: [{ id: "FR-1", priority: "High" }], non_functional_requirements: [] },
  ...over,
});

test("readiness: clean project is GO", () => {
  const r = assessReadiness(baseInput());
  assert.equal(r.decision, "go");
  assert.equal(r.score, 100);
  assert.equal(r.blockers.length, 0);
});

test("readiness: critical finding, blocking check, critical vuln or failing high-priority requirement → NO-GO", () => {
  assert.equal(assessReadiness(baseInput({ development: { findings: [{ state: "open", severity: "critical", title: "SQLi", file: "a", line: 1 }], requirementMap: [] } })).decision, "no-go");
  assert.equal(assessReadiness(baseInput({ development: { findings: [{ state: "dismissed", severity: "critical" }], requirementMap: [] } })).decision, "go", "dismissed findings don't count");
  assert.equal(assessReadiness(baseInput({ checks: [{ id: "x", category: "security", status: "fail", blocking: true, title: "env", detail: "" }] })).decision, "no-go");
  assert.equal(
    assessReadiness(baseInput({ audit: { counts: { critical: 1 }, vulnerabilities: [{ severity: "critical", package: "p", title: "t" }] } })).decision,
    "no-go"
  );
  const failing = assessReadiness(
    baseInput({
      testing: {
        summary: { passRate: 50 },
        coverage: { total: 1, tested: 1, rows: [{ id: "FR-1", status: "failing", failed: 1, tests: ["t1"] }] },
        analyses: [{ testId: "t1", verdict: "code-bug" }],
      },
    })
  );
  assert.equal(failing.decision, "no-go");
  assert.match(failing.blockers[0].title, /FR-1/);
  const testBugOnly = assessReadiness(
    baseInput({
      testing: { summary: { passRate: 50 }, coverage: { total: 1, tested: 1, rows: [{ id: "FR-1", status: "failing", failed: 1, tests: ["t1"] }] }, analyses: [{ testId: "t1", verdict: "test-bug" }] },
    })
  );
  assert.notEqual(testBugOnly.decision, "no-go", "failures blamed on the test itself do not block");
});

test("readiness: no blockers but low score → GO WITH RISKS", () => {
  const r = assessReadiness(
    baseInput({
      development: { findings: Array.from({ length: 6 }, () => ({ state: "open", severity: "high" })), requirementMap: [] },
      audit: { counts: { high: 2 }, vulnerabilities: [] },
    })
  );
  assert.equal(r.blockers.length, 0);
  assert.equal(r.decision, "go-with-risks");
  assert.ok(r.risks.some((x) => /high-severity finding/.test(x.title)));
});

// ─── manual decisions ──────────────────────────────────────────────────
const ov = require("../src/services/deployment/overrides");

test("overrides: resolved checks count as a pass, not-applicable ones are left out", () => {
  const checks = [
    { id: "a", status: "fail", blocking: true, category: "configuration", title: "No start command" },
    { id: "b", status: "warn", category: "configuration", title: "No .env.example" },
    { id: "c", status: "pass", category: "security", title: "No secrets" },
  ];
  const eff = ov.effectiveChecks(checks, { a: { status: "resolved", reason: "Started by the host's Procfile" }, b: { status: "not-applicable", reason: "No env vars on this host" } });
  assert.equal(eff.length, 2);
  assert.equal(eff[0].status, "pass");
  assert.equal(eff[0].blocking, false);
  assert.equal(eff[0].originalStatus, "fail");
  assert.ok(!eff.some((c) => c.id === "b"));
});

test("overrides: only failed/warning checks, with a real reason", () => {
  const checks = [
    { id: "a", status: "fail" },
    { id: "c", status: "pass" },
  ];
  assert.throws(() => ov.applyOverride(checks, {}, "a", { status: "resolved", reason: "ok" }), /at least 10/);
  assert.throws(() => ov.applyOverride(checks, {}, "c", { status: "resolved", reason: "long enough reason" }), /Only failed checks/);
  assert.throws(() => ov.applyOverride(checks, {}, "zz", { status: "resolved", reason: "long enough reason" }), /not found/);
  assert.throws(() => ov.applyOverride(checks, {}, "a", { status: "maybe", reason: "long enough reason" }), /must be one of/);
  const set = ov.applyOverride(checks, {}, "a", { status: "resolved", reason: "Fixed in the deploy config" });
  assert.equal(set.a.originalStatus, "fail");
  assert.deepEqual(ov.applyOverride(checks, set, "a", { status: null }), {});
});

test("overrides lift a configuration blocker and change the decision through the same rules", () => {
  const { assessReadiness } = require("../src/services/deployment/readiness");
  const checks = [{ id: "start-script", status: "fail", blocking: true, category: "configuration", title: "No start command", detail: "" }];
  const base = { audit: { counts: {}, vulnerabilities: [] }, development: { findings: [], requirementMap: [] }, testing: { summary: { passRate: 100 }, coverage: { total: 1, tested: 1, rows: [] }, analyses: [] }, requirements: {} };
  const before = assessReadiness({ ...base, checks });
  assert.equal(before.decision, "no-go");
  const after = assessReadiness({ ...base, checks: ov.effectiveChecks(checks, { "start-script": { status: "resolved", reason: "Procfile starts the app" } }) });
  assert.equal(after.blockers.length, 0);
  assert.notEqual(after.decision, "no-go");
});

test("checklist progress: tick, note and clear", () => {
  const list = [{ stage: "before", item: "Back up the database" }];
  const p1 = ov.applyChecklist(list, {}, 0, { done: true, note: "Snapshot taken" });
  assert.equal(p1[0].done, true);
  assert.equal(p1[0].note, "Snapshot taken");
  assert.deepEqual(ov.applyChecklist(list, p1, 0, { done: false }), {});
  assert.throws(() => ov.applyChecklist(list, {}, 3, { done: true }), /not found/);
});

test("readiness code-review score is the size-scaled code health, same as Development", () => {
  const { assessReadiness } = require("../src/services/deployment/readiness");
  const findings = [
    ...Array.from({ length: 6 }, () => ({ severity: "high", state: "open" })),
    ...Array.from({ length: 33 }, () => ({ severity: "medium", state: "open" })),
    ...Array.from({ length: 78 }, () => ({ severity: "low", state: "open" })),
  ];
  const r = assessReadiness({
    checks: [],
    audit: { counts: {}, vulnerabilities: [] },
    development: { findings, requirementMap: [], summary: { health: { codeLines: 5484 } } },
    testing: null,
    requirements: null,
  });
  assert.equal(r.categories.codeReview, 47);
});
