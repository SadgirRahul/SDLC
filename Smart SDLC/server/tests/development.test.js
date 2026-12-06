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
  const digest = codeMapDigest([big], null, 20000);
  assert.equal(digest[0].truncated, true);
  assert.ok(digest[0].rows.some(([n]) => n === 101), "key lines kept with original line numbers");
});

test("code-map digest outlines every file before showing the most relevant ones in full", () => {
  const files = ["src/a.js", "src/b.js", "src/c.js", "src/d.js"].map((p) => file(p, 300));
  const priority = new Map([["src/c.js", 5]]);
  const digest = codeMapDigest(files, priority, 12000);
  assert.equal(digest.length, 4, "no file dropped");
  assert.equal(digest.find((f) => f.path === "src/c.js").truncated, false, "relevant file in full");
  assert.ok(digest.filter((f) => f.truncated).length >= 1);
});

test("evidence hints point each requirement at the files that mention its key terms", () => {
  const { evidenceHints, requirementTerms } = require("../src/services/development/evidence");
  const src = (p, lines) => ({ path: p, test: false, rows: lines.map((t, i) => [i + 1, t]) });
  const files = [
    src("client/useCamera.js", ["export function useCamera() {", "  return navigator.mediaDevices.getUserMedia({ video: true }); // capture"]),
    src("client/history.js", ["const MAX = 50; // the last 50 results, shown in the history panel", "export const saveHistory = (entries) => localStorage.setItem('history', entries);"]),
    src("server/app.js", ["app.post('/analyze', upload, analyze);"]),
  ];
  const reqs = {
    functional_requirements: [
      { id: "FR-2", description: "The system shall provide a camera capture option that accesses the device camera with user permission." },
      { id: "FR-7", description: "The system shall keep a local-only history of the last 50 analysed images in a history panel." },
      { id: "FR-9", description: "The system shall show 'Unsupported file format' for invalid uploads." },
    ],
  };
  assert.ok(requirementTerms(reqs.functional_requirements[2]).phrases.includes("unsupported file format"));
  const { hints, priority } = evidenceHints(files, reqs);
  assert.equal(hints["FR-2"][0].path, "client/useCamera.js");
  assert.equal(hints["FR-7"][0].path, "client/history.js");
  assert.deepEqual(hints["FR-9"], [], "no code mentions the message");
  assert.ok(priority.get("client/useCamera.js") > 0);
});

test("config files are found breadth-first, skipping data folders", () => {
  const fs = require("fs");
  const os = require("os");
  const path = require("path");
  const { readConfigFiles } = require("../src/services/development/evidence");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cfg-"));
  try {
    fs.mkdirSync(path.join(root, "Dataset", "train"), { recursive: true });
    fs.writeFileSync(path.join(root, "Dataset", "train", "fake.conf"), "x");
    fs.mkdirSync(path.join(root, "deploy"));
    fs.writeFileSync(path.join(root, "deploy", "nginx.conf"), "ssl_protocols TLSv1.3;");
    fs.writeFileSync(path.join(root, "docker-compose.yml"), "services: {}");
    fs.writeFileSync(path.join(root, "index.js"), "console.log(1)");
    const found = readConfigFiles(root).map((f) => f.path);
    assert.deepEqual(found, ["deploy/nginx.conf", "docker-compose.yml"]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("LLM chain: a pinned model goes first and a model out of daily quota goes last", () => {
  const { buildChain, quotaInfo, _exhausted } = require("../src/services/llm");
  const cfg = {
    geminiApiKey: "k",
    geminiModel: "flash",
    geminiFallbackModels: ["lite"],
    openrouterApiKey: "o",
    openrouterModel: "router",
    openrouterFallbackModels: [],
  };
  assert.deepEqual(buildChain(cfg, "lite").map((e) => e.model), ["lite", "flash", "router"]);
  _exhausted.set("gemini:flash", Date.now() + 60000);
  try {
    assert.deepEqual(buildChain(cfg).map((e) => e.model), ["lite", "router", "flash"]);
  } finally {
    _exhausted.clear();
  }
  const q = quotaInfo({
    error: {
      details: [
        { violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] },
        { retryDelay: "74177s" },
      ],
    },
  });
  assert.deepEqual(q, { perDay: true, retryDelayMs: 74177000 });
});

test("summary counts open findings and scores health", () => {
  const findings = [
    { severity: "critical", category: "security", source: "both", state: "open" },
    { severity: "low", category: "quality", source: "tool", state: "dismissed" },
  ];
  const s = summarize(findings, [{ status: "implemented" }, { status: "missing" }], [{ status: "deviates" }], { summary: "ok", relevance: 90 });
  assert.equal(s.openFindings, 1);
  assert.equal(s.healthScore, 40, "an open critical finding caps health at 40");
  assert.equal(s.health.cappedByCritical, true);
  assert.equal(s.implementationPercent, 50);
  assert.equal(s.designDeviations, 1);
});

test("code health scales with code size and never collapses to 0 for a normal project", () => {
  const { codeHealth } = require("../src/services/development/developmentPipeline");
  const many = (severity, n) => Array.from({ length: n }, () => ({ severity }));
  // 6 high, 33 medium, 78 low: weighted 135
  const findings = [...many("high", 6), ...many("medium", 33), ...many("low", 78)];
  const small = codeHealth(findings, 2000);
  const large = codeHealth(findings, 8000);
  assert.equal(small.weighted, 135);
  assert.ok(large.score > small.score, "the same findings weigh less in a bigger codebase");
  assert.equal(large.density, 16.9);
  assert.equal(large.score, 60);
  assert.equal(codeHealth([], 5000).score, 100);
  assert.equal(codeHealth(many("low", 10), 5000).score, 97, "style issues barely move it");
  assert.equal(codeHealth(many("high", 2), 300).density, 10, "tiny repos are treated as 1,000 lines");
  assert.ok(codeHealth(many("medium", 400), 5000).score > 0);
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

test("measurable targets need a recorded result before they count as implemented", () => {
  const { needsMeasurement } = require("../src/services/development/evidence");
  assert.equal(needsMeasurement("Results within 10 seconds for 95% of images"), true);
  assert.equal(needsMeasurement("A false positive rate below 5% on a benchmark of 10,000 images"), true);
  assert.equal(needsMeasurement("TLS 1.3, verified by annual third-party penetration testing"), true);
  assert.equal(needsMeasurement("Text resizing up to 200% without loss of functionality"), false);
  assert.equal(needsMeasurement("Reject corrupted files within 2 seconds"), false);

  const reqs = {
    functional_requirements: [],
    non_functional_requirements: [
      { id: "NFR-1", priority: "High", description: "Analysis within 10 seconds for 95% of images." },
      { id: "NFR-2", priority: "High", description: "Keyboard navigation for all controls." },
    ],
  };
  const ai = [
    { id: "NFR-1", status: "implemented", files: [], evidence: "timeout", gaps: "", resultRecorded: false },
    { id: "NFR-2", status: "implemented", files: [], evidence: "tabIndex", gaps: "", resultRecorded: false },
  ];
  const map = normalizeRequirementMap(ai, reqs, []);
  assert.equal(map[0].status, "partial");
  assert.match(map[0].gaps, /no recorded measurement/);
  assert.equal(map[1].status, "implemented", "no measurable target, so nothing to record");
  const recorded = normalizeRequirementMap([{ ...ai[0], resultRecorded: true }], reqs, []);
  assert.equal(recorded[0].status, "implemented");
});

test("authorisation middleware such as requireAdmin counts as authentication", () => {
  const { extractRoutes } = require("../src/services/development/routeExtractor");
  const f = (p, t) => ({ path: p, language: "javascript", rows: t.split("\n").map((x, i) => [i + 1, x]) });
  const { routes } = extractRoutes([
    f("app.js", "import r from './routes.js';\napp.use('/api', r);"),
    f("routes.js", "const router = express.Router();\nrouter.get('/logs', requireAdmin, h);\nrouter.post('/body', requireBody, h);\nexport default router;"),
  ]);
  assert.equal(routes.find((r) => r.path === "/api/logs").auth, true);
  assert.equal(routes.find((r) => r.path === "/api/body").auth, false, "validation middleware is not auth");
});
