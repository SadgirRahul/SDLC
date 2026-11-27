const test = require("node:test");
const assert = require("node:assert/strict");
const {
  mergeFindings,
  normalizeRequirementMap,
  reviewBatches,
  codeMapDigest,
  summarize,
  humanize,
} = require("../src/services/development/developmentPipeline");
const schemas = require("../src/services/development/schemas");

const file = (path, lines, test = false) => ({
  path,
  language: "javascript",
  lines,
  rows: Array.from({ length: lines }, (_, i) => [i + 1, `line ${i + 1} of ${path}`]),
  size: lines * 20,
  test,
});
const files = [file("src/a.js", 30), file("src/b.js", 10), file("tests/a.test.js", 12, true)];

const tool = (over) => ({
  id: "semgrep:sql:src/a.js:9",
  tool: "semgrep",
  ruleId: "sql-built-by-string-concatenation",
  severity: "high",
  category: "security",
  file: "src/a.js",
  line: 9,
  endLine: 9,
  message: "SQL built by concatenation",
  cwe: "CWE-89",
  snippet: "",
  ...over,
});
const ai = (over) => ({
  file: "src/a.js",
  line: 9,
  endLine: 9,
  severity: "critical",
  category: "security",
  title: "SQL injection in search",
  explanation: "User input reaches the query",
  requirementIds: ["FR-6"],
  confirmsTool: null,
  suggestion: "Use replacements",
  fix: { before: "a + b", after: "?" },
  ...over,
});
const valid = new Set(["FR-1", "FR-6", "NFR-1"]);

test("AI finding on the same line and category merges into the tool finding", () => {
  const out = mergeFindings([tool()], [ai()], files, valid, []);
  assert.equal(out.length, 1);
  assert.equal(out[0].source, "both");
  assert.equal(out[0].severity, "critical", "takes the higher severity");
  assert.deepEqual(out[0].requirementIds, ["FR-6"]);
  assert.equal(out[0].fix.after, "?");
});

test("explicit confirmsTool merges even a few lines away", () => {
  const out = mergeFindings([tool()], [ai({ line: 13, confirmsTool: "sql-built-by-string-concatenation" })], files, valid, []);
  assert.equal(out.length, 1);
  assert.equal(out[0].source, "both");
});

test("unrelated AI finding is added; unknown files and invented requirement IDs are dropped", () => {
  const warnings = [];
  const out = mergeFindings(
    [tool()],
    [
      ai({ file: "src/b.js", line: 99, category: "bug", title: "Off by one", requirementIds: ["fr5", "FR-6"] }),
      ai({ file: "src/missing.js", title: "Ghost" }),
      ai({ file: "./src/B.js", line: 4, category: "security", title: "No auth", requirementIds: ["NFR 1"] }),
    ],
    files,
    valid,
    warnings
  );
  assert.equal(out.length, 3);
  const offByOne = out.find((f) => f.title === "Off by one");
  assert.equal(offByOne.line, 10, "line clamped to file length");
  assert.deepEqual(offByOne.requirementIds, ["FR-6"], "FR-5 is not an approved requirement");
  assert.equal(out.find((f) => f.title === "No auth").file, "src/b.js", "path resolved case-insensitively");
  assert.deepEqual(out.find((f) => f.title === "No auth").requirementIds, ["NFR-1"]);
  assert.ok(warnings[0].includes("1 AI finding"));
  assert.ok(out[0].severity === "high" || out[0].severity === "critical", "sorted by severity");
});

test("duplicate AI findings collapse to the most severe", () => {
  const out = mergeFindings(
    [],
    [ai({ file: "src/b.js", line: 3, severity: "low", category: "bug", title: "x" }), ai({ file: "src/b.js", line: 4, severity: "high", category: "bug", title: "y" })],
    files,
    valid,
    []
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].severity, "high");
});

test("requirement map covers every approved requirement and drops unknown files", () => {
  const map = normalizeRequirementMap(
    [{ id: "fr1", status: "implemented", files: ["src/a.js", "src/nope.js"], evidence: "register()", gaps: "" }],
    { functional_requirements: [{ id: "FR-1", priority: "High", description: "Register" }, { id: "FR-6", priority: "Low", description: "Search" }], non_functional_requirements: [] },
    files
  );
  assert.equal(map.length, 2);
  assert.deepEqual(map[0].files, ["src/a.js"]);
  assert.equal(map[1].status, "unknown");
});

test("review batches skip tests and put files with tool findings first", () => {
  const { batches } = reviewBatches(files, [tool({ file: "src/b.js" })], []);
  const order = batches.flat().map((f) => f.path);
  assert.deepEqual(order, ["src/b.js", "src/a.js"]);
});

test("code-map digest falls back to outlines when over budget", () => {
  const big = file("src/big.js", 4000);
  big.rows[100] = [101, "module.exports = { a };"];
  const digest = codeMapDigest([big]);
  assert.equal(digest[0].truncated, true);
  assert.ok(digest[0].rows.some(([n]) => n === 101), "key lines kept with original line numbers");
});

test("summary counts open findings and scores health", () => {
  const findings = [
    { severity: "critical", category: "security", source: "both", state: "open" },
    { severity: "low", category: "quality", source: "tool", state: "dismissed" },
  ];
  const s = summarize(findings, [{ status: "implemented" }, { status: "missing" }], [{ status: "deviates" }], { summary: "ok", relevance: 90 });
  assert.equal(s.openFindings, 1);
  assert.equal(s.healthScore, 85);
  assert.equal(s.implementationPercent, 50);
  assert.equal(s.designDeviations, 1);
});

test("schemas coerce sloppy review output", () => {
  const r = schemas.reviewStep.safeParse({
    findings: [{ file: "a.js", line: "12", severity: "BLOCKER", category: "Security", title: "x", fix: "no" }],
  });
  assert.ok(r.success);
  assert.equal(r.data.findings[0].line, 12);
  assert.equal(r.data.findings[0].severity, "medium");
  assert.equal(r.data.findings[0].category, "security");
  assert.equal(r.data.findings[0].fix, null);
  assert.equal(humanize("no-unused-vars"), "No unused vars");
});

const { extractRoutes, compareEndpoints } = require("../src/services/development/routeExtractor");
const src = (path, code) => ({ path, rows: code.split("\n").map((t, i) => [i + 1, t]) });

test("route extractor joins mounts, detects auth and compares with the design", () => {
  const files = [
    src("src/app.js", [
      'const users = require("./routes/users");',
      'const admin = require("./routes/admin");',
      'app.use("/api/users", users);',
      'app.use("/api/admin", requireAuth, admin);',
      'app.use("/api/items", require("./routes/items"));',
      'app.get("/health", (req, res) => res.send("ok"));',
    ].join("\n")),
    src("src/routes/users.js", [
      'router.post("/register", ctrl.register);',
      'router.get("/:id/orders", ctrl.orders);',
      "router.use(authenticate);",
      'router.put("/:id", ctrl.update);',
    ].join("\n")),
    src("src/routes/admin.js", 'router.delete("/users/:userId", ctrl.remove);'),
    src("src/routes/items.js", 'router.get("/", list);\nrouter.post("/", requireAuth, create);\naxios.get("http://x");'),
  ];
  const { routes } = extractRoutes(files);
  const byKey = Object.fromEntries(routes.map((r) => [`${r.method} ${r.path}`, r.auth]));
  assert.deepEqual(byKey, {
    "GET /health": false,
    "POST /api/users/register": false,
    "GET /api/users/:id/orders": false,
    "PUT /api/users/:id": true,
    "DELETE /api/admin/users/:userId": true,
    "GET /api/items": false,
    "POST /api/items": true,
  });

  const checks = compareEndpoints(
    [
      { method: "GET", path: "/api/users/{userId}/orders" },
      { method: "POST", path: "/api/orders" },
      { method: "GET", path: "/api/items/:id" },
    ],
    routes
  );
  const status = Object.fromEntries(checks.map((c) => [c.element, c.status]));
  assert.equal(status["GET /api/users/{userId}/orders"], "matches", "parameter names may differ");
  assert.equal(status["POST /api/orders"], "missing");
  assert.equal(status["POST /api/users/register"], "deviates", "implemented but not designed");
  assert.equal(status["GET /health"], undefined, "health checks are ignored");
});

const fsx = require("fs");
const osx = require("os");
const pathx = require("path");
const { checkTechnologies } = require("../src/services/development/techCheck");

test("technology check compares design libraries with declared dependencies", () => {
  const dir = fsx.mkdtempSync(pathx.join(osx.tmpdir(), "techcheck-"));
  try {
    fsx.writeFileSync(pathx.join(dir, "package.json"), JSON.stringify({ dependencies: { express: "4", ioredis: "5" }, devDependencies: { jest: "29" } }));
    const design = {
      techStack: { layers: [{ layer: "Backend", choices: [{ name: "Express.js" }, { name: "Passport.js" }] }, { layer: "Testing", choices: [{ name: "Jest" }] }] },
      database: { engine: "PostgreSQL" },
      architecture: { components: [{ technology: "Redis" }, { technology: "Docker" }] },
    };
    const status = Object.fromEntries(checkTechnologies(design, dir).map((c) => [c.element, c.status]));
    assert.equal(status["Express.js"], "matches");
    assert.equal(status["Passport.js"], "missing");
    assert.equal(status.Jest, "matches");
    assert.equal(status.PostgreSQL, "missing");
    assert.equal(status.Redis, "matches", "ioredis satisfies Redis");
    assert.equal(status.Docker, undefined, "infrastructure is not checked");
  } finally {
    fsx.rmSync(dir, { recursive: true, force: true });
  }
});

test("parseRepoRef accepts owner/name, github URLs, .git, SSH and /tree/<branch>", () => {
  const { parseRepoRef } = require("../src/services/github");
  assert.deepEqual(parseRepoRef("facebook/react"), { owner: "facebook", name: "react", branch: undefined });
  assert.deepEqual(parseRepoRef("https://github.com/expressjs/express.git"), { owner: "expressjs", name: "express", branch: undefined });
  assert.deepEqual(parseRepoRef("git@github.com:pallets/flask.git"), { owner: "pallets", name: "flask", branch: undefined });
  assert.equal(parseRepoRef("https://github.com/vercel/next.js/tree/canary").branch, "canary");
  assert.throws(() => parseRepoRef("not a repo"), /owner\/name/);
  assert.throws(() => parseRepoRef("https://gitlab.com/a/b"), /owner\/name/);
});
