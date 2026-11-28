const test = require("node:test");
const assert = require("node:assert/strict");
const wf = require("../src/services/testing/workflow");
const { validateTestFile, relativeImport } = require("../src/services/testing/validate");
const { safeTestPath, summarize, localImports } = require("../src/services/testing/testingPipeline");

test("workflow runs only on the platform branch and always uploads results", () => {
  const yml = wf.workflowYaml({ language: "javascript", hasJest: true, hasSupertest: false });
  assert.match(yml, /branches: \[smart-sdlc\/tests\]/);
  assert.ok(!/branches: \[.*main.*\]/.test(yml), "never triggers on main");
  assert.match(yml, /npx jest tests\/smart-sdlc --json --outputFile=smart-sdlc-results\.json/);
  assert.match(yml, /npm install --no-save supertest@7\.0\.0/, "installs missing supertest");
  assert.match(yml, /if: always\(\)/);
  assert.match(yml, /permissions:\n  contents: read/);
  const py = wf.workflowYaml({ language: "python" });
  assert.match(py, /pytest tests\/smart_sdlc --json-report/);
});

test("jest results parse into tests with requirement tags; broken suites become errors", () => {
  const tests = wf.parseJestResults({
    testResults: [
      {
        name: "/home/runner/work/shop/shop/tests/smart-sdlc/pricing.test.js",
        status: "failed",
        assertionResults: [
          { title: "[FR-5] total includes every item", fullName: "calculateTotal [FR-5] total includes every item", status: "failed", duration: 3, failureMessages: ["\u001b[31mExpected: 30\nReceived: 20\u001b[39m"], location: { line: 12 } },
          { title: "[FR-5, NFR-4] rounds to cents", fullName: "calculateTotal [FR-5, NFR-4] rounds to cents", status: "passed", duration: 1 },
        ],
      },
      { name: "/home/runner/work/shop/shop/tests/smart-sdlc/cart.test.js", status: "failed", message: "Cannot find module '../../src/nope'", assertionResults: [] },
    ],
  });
  assert.equal(tests.length, 3);
  assert.equal(tests[0].file, "tests/smart-sdlc/pricing.test.js");
  assert.equal(tests[0].status, "failed");
  assert.equal(tests[0].failureMessage, "Expected: 30\nReceived: 20", "ANSI colours removed");
  assert.deepEqual(tests[0].requirementIds, ["FR-5"]);
  assert.deepEqual(tests[1].requirementIds, ["FR-5", "NFR-4"]);
  assert.equal(tests[2].status, "error");
  assert.match(tests[2].failureMessage, /Cannot find module/);
});

test("validation rejects missing modules, unknown packages and syntax errors without running code", () => {
  const repo = new Set(["src/utils/pricing.js", "src/app.js", "package.json"]);
  const deps = new Set(["express"]);
  const fw = { language: "javascript", moduleSystem: "cjs" };
  const good = { path: "tests/smart-sdlc/a.test.js", content: 'const { calculateTotal } = require("../../src/utils/pricing");\nconst request = require("supertest");\nconst path = require("path");\ntest("x", () => expect(1).toBe(1));' };
  assert.deepEqual(validateTestFile(good, repo, deps, fw), []);

  const bad = {
    path: "tests/smart-sdlc/b.test.js",
    content: 'const x = require("../src/utils/pricing");\nconst y = require("lodash");\njest.mock("../../src/models");\ntest("x", () => {});',
  };
  const problems = validateTestFile(bad, repo, deps, fw);
  assert.ok(problems.some((p) => p.includes('"../src/utils/pricing"')));
  assert.ok(problems.some((p) => p.includes('"lodash"')));
  assert.ok(problems.some((p) => p.includes('"../../src/models"')), "jest.mock paths are checked too");

  const broken = { path: "tests/smart-sdlc/c.test.js", content: "test('x', () => { expect(1).toBe(1) ;" };
  assert.ok(validateTestFile(broken, repo, deps, fw).some((p) => p.startsWith("Syntax error")));
});

test("relative imports and safe test paths", () => {
  assert.equal(relativeImport("tests/smart-sdlc/x.test.js", "src/utils/pricing.js"), "../../src/utils/pricing");
  assert.equal(relativeImport("tests/smart-sdlc/x.test.js", "tests/smart-sdlc/helpers.js"), "./helpers");
  const used = new Set();
  assert.equal(safeTestPath("../../src/evil.js", "tests/smart-sdlc", "javascript", used), "tests/smart-sdlc/evil.test.js");
  assert.equal(safeTestPath("evil.test.js", "tests/smart-sdlc", "javascript", used), "tests/smart-sdlc/evil-2.test.js");
  assert.equal(safeTestPath("cart.py", "tests/smart_sdlc", "python", new Set()), "tests/smart_sdlc/test_cart.py");
});

test("local imports are resolved to repository files", () => {
  const byPath = new Map([
    ["src/services/cartService.js", {}],
    ["src/models/index.js", {}],
  ]);
  const imports = localImports({ path: "src/controllers/cart.js", content: 'const s = require("../services/cartService");\nconst m = require("../models");\nconst e = require("express");' }, byPath);
  assert.deepEqual(imports.sort(), ["src/models/index.js", "src/services/cartService.js"]);
});

test("coverage marks requirements passing, failing, manual or untested", () => {
  const doc = {
    testCases: [
      { id: "TC-1", requirementIds: ["FR-1"], automatable: true },
      { id: "TC-2", requirementIds: ["NFR-1"], automatable: false },
    ],
    testFiles: [{ path: "tests/smart-sdlc/a.test.js", tests: [{ name: "untagged test", covers: ["FR-2"] }] }],
  };
  const results = [
    { id: "a::1", file: "tests/smart-sdlc/a.test.js", title: "[FR-1] ok", status: "passed", requirementIds: ["FR-1"] },
    { id: "a::2", file: "tests/smart-sdlc/a.test.js", title: "untagged test", status: "failed", requirementIds: [] },
  ];
  const requirements = {
    functional_requirements: [{ id: "FR-1" }, { id: "FR-2" }, { id: "FR-3" }],
    non_functional_requirements: [{ id: "NFR-1" }],
  };
  const s = summarize(doc, results, [{ verdict: "code-bug" }], requirements);
  const status = Object.fromEntries(s.coverage.rows.map((r) => [r.id, r.status]));
  assert.deepEqual(status, { "FR-1": "passing", "FR-2": "failing", "FR-3": "untested", "NFR-1": "manual" });
  assert.equal(s.summary.passRate, 50);
  assert.equal(s.summary.codeBugs, 1);
  assert.equal(s.summary.requirementCoverage, 50);
});

const { matchesRoute } = require("../src/services/testing/validate");

test("rule: a test must not mock the code it tests", () => {
  const repo = new Set(["src/utils/pricing.js", "src/services/cartService.js", "src/controllers/cart.js"]);
  const fw = { language: "javascript", moduleSystem: "cjs" };
  const selfMock = {
    path: "tests/smart-sdlc/p.test.js",
    targets: ["src/utils/pricing.js"],
    content: 'const { calculateTotal } = require("../../src/utils/pricing");\njest.mock("../../src/utils/pricing", () => ({ calculateTotal: jest.fn() }));\ntest("x", () => {});',
  };
  assert.ok(validateTestFile(selfMock, repo, new Set(), fw).some((p) => p.includes("code under test")));
  const mocksDependency = {
    path: "tests/smart-sdlc/c.test.js",
    targets: ["src/controllers/cart.js"],
    content: 'jest.mock("../../src/services/cartService");\nconst c = require("../../src/controllers/cart");\ntest("x", () => {});',
  };
  assert.deepEqual(validateTestFile(mocksDependency, repo, new Set(), fw), [], "mocking a dependency is fine");
});

test("rule: supertest calls must hit real routes (params match any segment)", () => {
  const routes = [
    { method: "POST", path: "/api/cart/add" },
    { method: "GET", path: "/api/orders/:id" },
  ];
  assert.ok(matchesRoute("POST", "/api/cart/add", routes));
  assert.ok(matchesRoute("GET", "/api/orders/42?x=1", routes));
  assert.ok(!matchesRoute("POST", "/cart/add", routes));
  assert.ok(!matchesRoute("GET", "/api/cart/add", routes), "method must match");
  const repo = new Set(["src/app.js"]);
  const file = {
    path: "tests/smart-sdlc/api.test.js",
    content: 'const request = require("supertest");\nconst app = require("../../src/app");\ntest("x", async () => { await request(app).post("/cart/add"); await request(app).get("/api/orders/7"); });',
  };
  const problems = validateTestFile(file, repo, new Set(), { language: "javascript" }, { routes });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /POST \/cart\/add/);
  assert.match(problems[0], /Real routes: POST \/api\/cart\/add/);
});

const { pickFailuresToExplain } = require("../src/services/testing/testingPipeline");

test("failure explanation picks round-robin across files", () => {
  const f = (file, n) => Array.from({ length: n }, (_, i) => ({ id: `${file}:${i}`, file }));
  const picked = pickFailuresToExplain([...f("a", 10), ...f("b", 10), ...f("c", 2)], 7);
  assert.equal(picked.length, 7);
  assert.deepEqual(picked.map((p) => p.file), ["a", "b", "c", "a", "b", "c", "a"]);
});

// ─── editing ───────────────────────────────────────────────────────────
const editing = require("../src/services/testing/editing");

test("parseTests reads Jest and pytest names and their requirement tags", () => {
  const js = 'describe("cart", () => {\n  it("[FR-4] adds a product", () => {});\n  test(`[fr-5][NFR-2] places order`, async () => {});\n  it("untagged works", () => {});\n});';
  const tests = editing.parseTests(js, "javascript", ["FR-9"]);
  assert.deepEqual(tests.map((t) => t.name), ["[FR-4] adds a product", "[fr-5][NFR-2] places order", "untagged works"]);
  assert.deepEqual(tests[1].covers, ["FR-5", "NFR-2"]);
  assert.deepEqual(tests[2].covers, ["FR-9"], "untagged tests inherit the file's requirements");
  const py = "def test_login_ok():\n    pass\n\nasync def test_fr_2_bad_password():\n    pass\n";
  assert.deepEqual(editing.parseTests(py, "python").map((t) => t.name), ["test_login_ok", "test_fr_2_bad_password"]);
});

test("applyFileEdit re-checks an edited file against the repository", () => {
  const ctx = {
    allFiles: new Set(["src/utils/pricing.js"]),
    deps: new Set(["supertest"]),
    framework: { language: "javascript", moduleSystem: "cjs" },
    routes: [],
  };
  const file = { path: "tests/smart-sdlc/a.test.js", content: "", covers: ["FR-1"], valid: true, problems: [] };
  const good = editing.applyFileEdit(file, 'const p = require("../../src/utils/pricing");\ntest("[FR-1] totals", () => expect(1).toBe(1));\r\n', ctx, "javascript");
  assert.equal(good.valid, true);
  assert.equal(good.tests[0].name, "[FR-1] totals");
  assert.ok(!good.content.includes("\r"));
  const bad = editing.applyFileEdit(file, 'const p = require("../../src/nope");\ntest("x", () => {});', ctx, "javascript");
  assert.equal(bad.valid, false);
  assert.match(bad.problems[0], /does not exist/);
});

test("cleanCases validates edited acceptance cases", () => {
  const valid = new Set(["FR-1", "NFR-2"]);
  const base = { id: "TC-1", requirementIds: ["fr1", "FR-99"], title: "Register", type: "functional", priority: "high", given: "g", when: "w", then: "t", automatable: true };
  const out = editing.cleanCases([base], valid);
  assert.deepEqual(out[0].requirementIds, ["FR-1"]);
  assert.throws(() => editing.cleanCases([base, { ...base }], valid), /Duplicate test case ID/);
  assert.throws(() => editing.cleanCases([{ ...base, then: "" }], valid), /needs Given, When and Then/);
  assert.throws(() => editing.cleanCases("nope", valid), /full list/);
});

test("the AI fix prompt carries failures, triage and the instruction", () => {
  const p = editing.fixPrompt({
    file: { path: "tests/smart-sdlc/a.test.js", content: "test('x',()=>{})" },
    failures: [{ title: "[FR-2] login", failureMessage: "Expected 200, received 404", analysis: { verdict: "test-bug", explanation: "wrong route", fix: "use /api/auth/login" } }],
    sources: [{ path: "src/auth.js", content: "module.exports = {}" }],
    imports: [{ file: "src/auth.js", spec: "../../src/auth" }],
    framework: { language: "javascript", moduleSystem: "cjs" },
    instruction: "Use the real login route",
  });
  assert.match(p.user, /Expected 200, received 404/);
  assert.match(p.user, /test-bug — wrong route/);
  assert.match(p.user, /Use the real login route/);
  assert.match(p.system, /never weaken an assertion/);
});

test("a 'code-bug' whose output or explanation shows an import/environment failure becomes 'environment'", () => {
  const { correctVerdict } = require("../src/services/testing/testingPipeline");
  const a = (explanation) => ({ testId: "t", verdict: "code-bug", explanation });
  assert.equal(correctVerdict(a("stdout was empty, likely PYTHONPATH not set so Python failed to import src.predict"), { failureMessage: 'Received string: ""' }).verdict, "environment");
  assert.equal(correctVerdict(a("crashed"), { failureMessage: "ModuleNotFoundError: No module named 'torch'" }).verdict, "environment");
  assert.equal(correctVerdict(a("The function returns 'REAL' instead of 'Likely Real'"), { failureMessage: "Expected: Likely Real" }).verdict, "code-bug");
  assert.equal(correctVerdict({ ...a("x"), verdict: "test-bug" }, {}).verdict, "test-bug");
});
