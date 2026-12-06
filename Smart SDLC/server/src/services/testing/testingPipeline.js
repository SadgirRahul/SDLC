const fs = require("fs");
const path = require("path");
const AdmZip = require("adm-zip");
const TestingSet = require("../../models/TestingSet");
const github = require("../github");
const { callJson } = require("../llm");
const schemas = require("./schemas");
const prompts = require("./prompts");
const reqCount = (r) => (r?.functional_requirements?.length || 0) + (r?.non_functional_requirements?.length || 0);
const wf = require("./workflow");
const { validateTestFile, relativeImport } = require("./validate");
const { extractRoutes } = require("../development/routeExtractor");

/*
 * Phase 4 pipeline, in two jobs the user starts separately:
 *
 *   generate  snapshot → acceptance cases (AI) → test code (AI) → validate (+1 AI repair)
 *             Nothing leaves the platform.
 *   run       push tests + workflow to smart-sdlc/tests → wait for GitHub Actions →
 *             download results → AI failure triage → coverage per requirement
 */

const GENERATE_STEPS = [
  { key: "snapshot", label: "Download the reviewed commit" },
  { key: "cases", label: "Write acceptance test cases" },
  { key: "tests", label: "Write executable tests" },
  { key: "validate", label: "Check tests (syntax and imports, not executed)" },
];
const RUN_STEPS = [
  { key: "push", label: `Push tests to branch ${wf.BRANCH}` },
  { key: "ci", label: "Run tests on GitHub Actions" },
  { key: "results", label: "Download test results" },
  { key: "analyze", label: "Explain failures" },
  { key: "summary", label: "Coverage per requirement" },
];
const steps = (defs) => defs.map((s) => ({ key: s.key, label: s.label, status: "pending", error: "", detail: "", durationMs: 0 }));

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "coverage", ".next", "venv", ".venv", "__pycache__", ".github"]);
const SOURCE_EXT = /\.(m|c)?[jt]sx?$|\.py$/;
const isTest = (p) => /(^|\/)(tests?|__tests__|spec)\//i.test(p) || /\.(test|spec)\.[jt]sx?$/i.test(p) || /(^|\/)test_[^/]*\.py$/i.test(p);
const MAX_TARGETS = 8;
const TARGETS_PER_BATCH = 2;
// One batch at a time: parallel calls with large token budgets reserve more provider credit.
const GEN_CONCURRENCY = 1;
const CI_FIND_TIMEOUT_MS = 3 * 60 * 1000;
const CI_RUN_TIMEOUT_MS = 15 * 60 * 1000;
const POLL_MS = 8000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ─── repository context ────────────────────────────────────────────────
const walk = (root) => {
  const all = [];
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) visit(path.join(dir, entry.name));
      } else {
        all.push(path.relative(root, path.join(dir, entry.name)).split(path.sep).join("/"));
      }
    }
  };
  visit(root);
  return all;
};

const readContext = (root) => {
  const allFiles = walk(root);
  const read = (p) => {
    try {
      return fs.readFileSync(path.join(root, p), "utf8");
    } catch {
      return "";
    }
  };
  const sources = allFiles.filter((p) => SOURCE_EXT.test(p)).map((p) => ({ path: p, content: read(p), test: isTest(p) }));

  let pkg = null;
  if (allFiles.includes("package.json")) {
    try {
      pkg = JSON.parse(read("package.json"));
    } catch {
      pkg = null;
    }
  }
  const deps = new Set(Object.keys({ ...(pkg?.dependencies || {}), ...(pkg?.devDependencies || {}) }).map((d) => d.toLowerCase()));
  if (allFiles.includes("requirements.txt")) {
    read("requirements.txt")
      .split(/\r?\n/)
      .map((l) => l.replace(/#.*/, "").trim().split(/[=<>!~;[\s]/)[0].toLowerCase())
      .filter(Boolean)
      .forEach((d) => deps.add(d));
  }
  const js = sources.filter((s) => /\.(m|c)?[jt]sx?$/.test(s.path)).length;
  const py = sources.filter((s) => s.path.endsWith(".py")).length;
  const language = pkg || js >= py ? "javascript" : "python";
  const framework = {
    language,
    runner: language === "python" ? "pytest" : "jest",
    moduleSystem: language === "javascript" && pkg?.type === "module" ? "esm" : "cjs",
    hasJest: deps.has("jest"),
    hasSupertest: deps.has("supertest"),
  };
  const exampleTest = sources
    .filter((s) => s.test && s.content.length < 3000 && (language === "python" ? s.path.endsWith(".py") : !s.path.endsWith(".py")))
    .sort((a, b) => a.content.length - b.content.length)[0];

  // App routes (read from the source) and the modules tests usually need to mock.
  const routes =
    language === "javascript"
      ? extractRoutes(sources.filter((s) => !s.test).map((s) => ({ path: s.path, rows: s.content.split(/\r?\n/).map((t, i) => [i + 1, t]) }))).routes
      : [];
  const nonTest = sources.filter((s) => !s.test);
  const modelsModule = nonTest.find((s) => /(^|\/)models\/index\.(m|c)?[jt]s$|(^|\/)models\.(m|c)?[jt]s$/.test(s.path))?.path || null;
  const authModule = nonTest.find((s) => /(^|\/)middlewares?\/[^/]*auth[^/]*\.(m|c)?[jt]s$/i.test(s.path))?.path || null;
  return { allFiles: new Set(allFiles), sources, deps, framework, exampleTest, routes, modelsModule, authModule };
};

/** Local files a source file imports (first level). */
const localImports = (file, byPath) => {
  const out = new Set();
  const re = /\brequire\(\s*["'`](\.[^"'`]+)["'`]\s*\)|\bfrom\s+["'`](\.[^"'`]+)["'`]/g;
  let m;
  while ((m = re.exec(file.content))) {
    const spec = m[1] || m[2];
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(file.path), spec));
    for (const ext of ["", ".js", ".ts", ".mjs", ".cjs", "/index.js"]) {
      if (byPath.has(base + ext)) {
        out.add(base + ext);
        break;
      }
    }
  }
  return [...out];
};

/** Rank source files to test: files linked to requirements and review findings first. */
const pickTargets = (ctx, development) => {
  const score = new Map();
  (development.requirementMap || []).forEach((r) => r.files.forEach((f) => score.set(f, (score.get(f) || 0) + 1)));
  (development.findings || [])
    .filter((f) => f.state === "open" && ["critical", "high", "medium"].includes(f.severity))
    .forEach((f) => score.set(f.file, (score.get(f.file) || 0) + 3));
  const candidates = ctx.sources.filter(
    (s) =>
      !s.test &&
      s.content.trim().length > 40 &&
      !/(^|\/)(server|index|main)\.(m|c)?[jt]s$/.test(s.path) && // entry points that start servers
      !/(^|\/)(config|db)\.(m|c)?[jt]s$|(^|\/)config\//.test(s.path) &&
      !/(^|\/)(routes?)\//.test(s.path) // routes are exercised through controllers / the app
  );
  return candidates
    .map((s) => ({ ...s, score: score.get(s.path) || 0 }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
    .slice(0, MAX_TARGETS);
};

const pool = async (items, limit, worker) => {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await worker(items[i], i);
      }
    })
  );
  return results;
};

const normalizeReqId = (raw) => {
  const m = String(raw || "").toUpperCase().replace(/\s+/g, "").match(/^(NFR|FR)-?(\d+)$/);
  return m ? `${m[1]}-${Number(m[2])}` : null;
};
const cleanIds = (list, valid) => [...new Set((list || []).map(normalizeReqId).filter((id) => id && valid.has(id)))];

/** Force generated files into the test folder with a safe, unique name. */
const safeTestPath = (raw, testDir, language, used) => {
  let name = path.posix.basename(String(raw || "generated").replace(/\\/g, "/")).replace(/[^A-Za-z0-9._-]/g, "_");
  if (language === "python") {
    name = name.replace(/\.py$/, "");
    if (!name.startsWith("test_")) name = `test_${name}`;
    name = `${name}.py`;
  } else {
    name = name.replace(/\.(test|spec)?\.?(m|c)?[jt]sx?$/, "");
    name = `${name || "generated"}.test.js`;
  }
  let candidate = `${testDir}/${name}`;
  let n = 2;
  while (used.has(candidate)) candidate = `${testDir}/${name.replace(/(\.test\.js|\.py)$/, `-${n++}$1`)}`;
  used.add(candidate);
  return candidate;
};

// ─── job plumbing ──────────────────────────────────────────────────────
const makeRunner = (id, field, stepList) => {
  let chain = Promise.resolve();
  const persist = (extra = {}) => {
    chain = chain.then(() =>
      TestingSet.updateOne({ _id: id }, { $set: { [`${field}.steps`]: stepList, ...extra } }).catch((e) =>
        console.error(`[testing] persist failed:`, e.message)
      )
    );
    return chain;
  };
  const run = async (key, fn) => {
    const s = stepList.find((x) => x.key === key);
    Object.assign(s, { status: "running", error: "" });
    await persist();
    const started = Date.now();
    try {
      const detail = await fn();
      Object.assign(s, { status: "done", detail: detail || "", durationMs: Date.now() - started });
      return true;
    } catch (e) {
      console.error(`[testing] ${field}.${key} failed:`, e.message);
      Object.assign(s, { status: "failed", error: e.message, durationMs: Date.now() - started });
      return false;
    } finally {
      await persist();
    }
  };
  const skip = (key, why) => Object.assign(stepList.find((x) => x.key === key), { status: "skipped", error: why });
  const finish = async (extra = {}) => {
    await chain;
    const failed = stepList.filter((s) => s.status === "failed" || s.status === "skipped").length;
    const status = failed === 0 ? "completed" : failed === stepList.length ? "failed" : "partial";
    await TestingSet.updateOne({ _id: id }, { $set: { [`${field}.steps`]: stepList, [`${field}.status`]: status, [`${field}.finishedAt`]: new Date(), ...extra } });
    return status;
  };
  return { persist, run, skip, finish };
};

// ─── generate job ──────────────────────────────────────────────────────
/**
 * @param {string} id TestingSet id
 * @param {{ projectName, requirements, design, development }} input
 */
const runGeneration = async (id, input) => {
  const doc = await TestingSet.findById(id);
  if (!doc) return;
  const stepList = steps(GENERATE_STEPS);
  const { persist, run, skip, finish } = makeRunner(id, "generation", stepList);
  const warnings = [];
  const validIds = new Set([
    ...(input.requirements.functional_requirements || []).map((r) => r.id),
    ...(input.requirements.non_functional_requirements || []).map((r) => r.id),
  ]);

  let dir = null;
  let ctx = null;
  let cases = [];
  let generated = [];
  let testFiles = [];

  try {
    const ok = await run("snapshot", async () => {
      dir = await github.downloadSnapshot(doc.repository.owner, doc.repository.name, doc.commit.sha);
      ctx = readContext(dir);
      await persist({ framework: ctx.framework });
      return `${ctx.sources.length} source files · ${ctx.framework.runner}`;
    });

    if (ok) {
      await run("cases", async () => {
        const out = await callJson({
          ...prompts.acceptancePrompt({
            projectName: input.projectName,
            requirements: input.requirements,
            endpoints: input.design?.api?.endpoints,
            requirementMap: input.development.requirementMap,
          }),
          schema: schemas.acceptanceStep,
          label: "test-cases",
          // At least one case per requirement: grows with the requirement list.
          maxTokens: Math.min(16000, 3000 + 200 * reqCount(input.requirements)),
          temperature: 0,
        });
        cases = out.cases.map((c, i) => ({ ...c, id: `TC-${i + 1}`, requirementIds: cleanIds(c.requirementIds, validIds) }));
        await persist({ testCases: cases });
        return `${cases.length} cases (${cases.filter((c) => c.automatable).length} automatable)`;
      });

      await run("tests", async () => {
        const targets = pickTargets(ctx, input.development);
        if (!targets.length) throw new Error("No source files linked to requirements were found to test.");
        const byPath = new Map(ctx.sources.map((s) => [s.path, s]));
        const testDir = wf.TEST_DIR[ctx.framework.language];
        const probe = `${testDir}/x.test.js`;
        const appFile = ctx.sources.find((s) => /(^|\/)app\.(m|c)?[jt]s$/.test(s.path) && !s.test);

        const batches = [];
        for (let i = 0; i < targets.length; i += TARGETS_PER_BATCH) batches.push(targets.slice(i, i + TARGETS_PER_BATCH));

        const reqForFiles = (files) =>
          new Set((input.development.requirementMap || []).filter((r) => r.files.some((f) => files.includes(f))).map((r) => r.id));

        const results = await pool(batches, GEN_CONCURRENCY, async (batch, i) => {
          const targetPaths = batch.map((t) => t.path);
          const relatedPaths = [...new Set(batch.flatMap((t) => localImports(t, byPath)))].filter((p) => !targetPaths.includes(p)).slice(0, 6);
          const importFiles = [
            ...new Set([...targetPaths, ...relatedPaths, ...[appFile?.path, ctx.modelsModule, ctx.authModule].filter(Boolean)]),
          ];
          const reqs = reqForFiles(targetPaths);
          const batchCases = cases.filter((c) => c.automatable && c.requirementIds.some((r) => reqs.has(r))).slice(0, 15);
          try {
            const out = await callJson({
              ...prompts.testFilesPrompt({
                projectName: input.projectName,
                framework: ctx.framework,
                testDir,
                targets: batch.map((t) => ({ path: t.path, content: t.content })),
                related: relatedPaths.map((p) => ({ path: p, content: byPath.get(p).content.slice(0, 6000) })),
                imports: importFiles.map((f) => ({ file: f, spec: relativeImport(probe, f) })),
                cases: batchCases,
                findings: (input.development.findings || []).filter((f) => f.state === "open" && targetPaths.includes(f.file)),
                requirements: input.requirements,
                exampleTest: ctx.exampleTest,
                deps: [...ctx.deps],
                routes: ctx.routes,
                mocks: {
                  models: ctx.modelsModule ? relativeImport(probe, ctx.modelsModule) : null,
                  auth: ctx.authModule ? relativeImport(probe, ctx.authModule) : null,
                  authSource: ctx.authModule ? byPath.get(ctx.authModule)?.content.slice(0, 2000) : null,
                  app: appFile ? relativeImport(probe, appFile.path) : null,
                },
              }),
              schema: schemas.testFilesStep,
              label: `tests-${i + 1}`,
              maxTokens: 6000,
              temperature: 0,
            });
            return out.files.map((f) => ({ ...f, imports: importFiles }));
          } catch (e) {
            warnings.push(`Could not generate tests for ${targetPaths.join(", ")}: ${e.message}`);
            return [];
          }
        });
        const used = new Set();
        generated = results.flat().map((f) => ({
          path: safeTestPath(f.path, testDir, ctx.framework.language, used),
          content: f.content.replace(/\r\n/g, "\n"),
          targets: f.targets.filter((t) => byPath.has(t)),
          covers: cleanIds(f.covers, validIds),
          tests: f.tests.map((t) => ({ ...t, covers: cleanIds(t.covers, validIds) })),
          imports: f.imports,
        }));
        if (!generated.length) throw new Error("The AI did not return any test files.");
        return `${generated.length} file(s), ${generated.reduce((s, f) => s + f.tests.length, 0)} tests`;
      });

      if (generated.length) {
        await run("validate", async () => {
          let repaired = 0;
          for (const file of generated) {
            const probe = file.path;
            const imports = file.imports.map((f) => ({ file: f, spec: relativeImport(probe, f) }));
            let problems = validateTestFile(file, ctx.allFiles, ctx.deps, ctx.framework, { routes: ctx.routes });
            if (problems.length) {
              try {
                const fix = await callJson({
                  ...prompts.repairPrompt({ file, problems, imports, framework: ctx.framework }),
                  schema: schemas.repairStep,
                  label: "test-repair",
                  maxTokens: 6000,
                  temperature: 0,
                });
                const candidate = { ...file, content: fix.content.replace(/\r\n/g, "\n") };
                const after = validateTestFile(candidate, ctx.allFiles, ctx.deps, ctx.framework, { routes: ctx.routes });
                if (after.length < problems.length) {
                  file.content = candidate.content;
                  problems = after;
                  repaired += 1;
                }
              } catch (e) {
                problems.push(`Repair failed: ${e.message}`);
              }
            }
            const { imports: _drop, ...rest } = file;
            testFiles.push({ ...rest, valid: problems.length === 0, problems });
          }
          const invalid = testFiles.filter((f) => !f.valid);
          invalid.forEach((f) => warnings.push(`${f.path} will not be run: ${f.problems[0]}`));
          await persist({ testFiles });
          if (!testFiles.some((f) => f.valid)) throw new Error("No generated test file passed the checks.");
          return `${testFiles.length - invalid.length} valid, ${invalid.length} rejected${repaired ? `, ${repaired} repaired` : ""}`;
        });
      } else {
        skip("validate", "No test files were generated.");
      }
    } else {
      ["cases", "tests", "validate"].forEach((k) => skip(k, "Repository download failed."));
    }
  } finally {
    if (dir) github.removeSnapshot(dir);
  }
  const status = await finish({ warnings });
  console.log(`[testing] generation ${id}: ${status}`);
};

// ─── run job ───────────────────────────────────────────────────────────
/**
 * Choose which failures to send for AI explanation when there are too many: take them
 * round-robin across test files, so every file's failures are represented.
 */
const pickFailuresToExplain = (failures, limit) => {
  const byFile = new Map();
  failures.forEach((f) => {
    if (!byFile.has(f.file)) byFile.set(f.file, []);
    byFile.get(f.file).push(f);
  });
  const queues = [...byFile.values()];
  const picked = [];
  while (picked.length < limit && queues.some((q) => q.length)) {
    for (const q of queues) {
      if (q.length && picked.length < limit) picked.push(q.shift());
    }
  }
  return picked;
};
const summarize = (doc, results, analyses, requirements) => {
  const all = [
    ...(requirements.functional_requirements || []).map((r) => ({ ...r, type: "Functional" })),
    ...(requirements.non_functional_requirements || []).map((r) => ({ ...r, type: "Non-Functional" })),
  ];
  // Requirement IDs for each executed test: from its [FR-x] tag, else from the file's declared tests.
  const declared = new Map();
  (doc.testFiles || []).forEach((f) => f.tests.forEach((t) => declared.set(`${f.path}::${t.name}`, t.covers)));
  const testsWithIds = results.map((t) => ({
    ...t,
    requirementIds: t.requirementIds.length ? t.requirementIds : declared.get(`${t.file}::${t.title}`) || [],
  }));

  const rows = all.map((req) => {
    const cases = (doc.testCases || []).filter((c) => c.requirementIds.includes(req.id));
    const tests = testsWithIds.filter((t) => t.requirementIds.includes(req.id));
    const passed = tests.filter((t) => t.status === "passed").length;
    const failed = tests.filter((t) => t.status === "failed" || t.status === "error").length;
    let status = "untested";
    if (tests.length) status = failed ? "failing" : "passing";
    else if (cases.length && cases.every((c) => !c.automatable)) status = "manual";
    return {
      id: req.id,
      type: req.type,
      priority: req.priority,
      description: req.description,
      cases: cases.map((c) => c.id),
      tests: tests.map((t) => t.id),
      passed,
      failed,
      status,
    };
  });

  const count = (s) => testsWithIds.filter((t) => t.status === s).length;
  const executed = testsWithIds.length;
  const passed = count("passed");
  return {
    results: testsWithIds,
    coverage: {
      rows,
      tested: rows.filter((r) => r.status === "passing" || r.status === "failing").length,
      passing: rows.filter((r) => r.status === "passing").length,
      failing: rows.filter((r) => r.status === "failing").length,
      manual: rows.filter((r) => r.status === "manual").length,
      untested: rows.filter((r) => r.status === "untested").length,
      total: rows.length,
    },
    summary: {
      executed,
      passed,
      failed: count("failed"),
      errors: count("error"),
      skipped: count("skipped"),
      passRate: executed ? Math.round((passed / executed) * 100) : 0,
      codeBugs: analyses.filter((a) => a.verdict === "code-bug").length,
      testBugs: analyses.filter((a) => a.verdict === "test-bug").length,
      environment: analyses.filter((a) => a.verdict === "environment").length,
      requirementCoverage: rows.length ? Math.round((rows.filter((r) => r.status === "passing" || r.status === "failing").length / rows.length) * 100) : 0,
    },
  };
};

// Signs that a test could not run its code at all (missing package, failed import, no
// interpreter), which is a CI-runner problem, not a bug in the application.
const ENV_IN_OUTPUT = /ModuleNotFoundError|No module named|ImportError|Cannot find module|command not found|spawn\s+\S+\s+ENOENT|python3?: not found/i;
const ENV_IN_EXPLANATION = /\b(PYTHONPATH|import errors?|failed to import|could not import|ModuleNotFound|not installed|missing (module|modules|dependenc\w*|packages?|librar\w*))\b/i;

/**
 * The AI sometimes labels a failure "code-bug" while its own explanation says the test could not
 * import or start the code. Such failures are environment problems: they must not count as bugs
 * (or block a release). Fixed rule, applied after the AI.
 */
const correctVerdict = (analysis, failure) => {
  if (analysis.verdict !== "code-bug") return analysis;
  const output = `${failure?.failureMessage || ""}`;
  if (ENV_IN_OUTPUT.test(output) || ENV_IN_EXPLANATION.test(analysis.explanation || "")) {
    return {
      ...analysis,
      verdict: "environment",
      explanation: `${analysis.explanation} (Classified as an environment problem: the test could not load or start the code on the CI runner.)`,
    };
  }
  return analysis;
};

const runOnGithub = async (id, input) => {
  const doc = await TestingSet.findById(id);
  if (!doc) return;
  const stepList = steps(RUN_STEPS);
  const { persist, run, skip, finish } = makeRunner(id, "run", stepList);
  const warnings = (doc.warnings || []).filter((w) => !w.startsWith("[run]"));
  const { owner, name } = doc.repository;
  let commitSha = "";
  let workflowRun = null;
  let results = [];
  let analyses = [];

  const pushed = await run("push", async () => {
    const files = [
      ...doc.testFiles.filter((f) => f.valid).map((f) => ({ path: f.path, content: f.content })),
      { path: wf.WORKFLOW_PATH, content: wf.workflowYaml(doc.framework) },
    ];
    const commit = await github.commitFilesToBranch(
      owner,
      name,
      wf.BRANCH,
      doc.commit.sha,
      files,
      `Smart SDLC: generated tests for ${doc.commit.sha.slice(0, 7)} (requirements v${doc.requirementsVersion}, design v${doc.designVersion})`
    );
    commitSha = commit.sha;
    await persist({ "run.branch": wf.BRANCH, "run.commitSha": commit.sha, "run.commitUrl": commit.url });
    return `${files.length - 1} test file(s) + workflow → ${commit.sha.slice(0, 7)}`;
  });

  if (pushed) {
    const ran = await run("ci", async () => {
      const findDeadline = Date.now() + CI_FIND_TIMEOUT_MS;
      while (!workflowRun && Date.now() < findDeadline) {
        await sleep(POLL_MS / 2);
        workflowRun = await github.findWorkflowRun(owner, name, commitSha);
      }
      if (!workflowRun) throw new Error("GitHub did not start the workflow. Check that Actions are enabled for the repository.");
      await persist({ "run.workflowRunId": workflowRun.id, "run.workflowUrl": workflowRun.html_url });
      const runDeadline = Date.now() + CI_RUN_TIMEOUT_MS;
      while (workflowRun.status !== "completed" && Date.now() < runDeadline) {
        await sleep(POLL_MS);
        workflowRun = await github.getWorkflowRun(owner, name, workflowRun.id);
        const s = stepList.find((x) => x.key === "ci");
        s.detail = `GitHub run #${workflowRun.run_number}: ${workflowRun.status}`;
        await persist();
      }
      if (workflowRun.status !== "completed") throw new Error("The GitHub Actions run did not finish within 15 minutes.");
      await persist({ "run.conclusion": workflowRun.conclusion });
      return `Run #${workflowRun.run_number} ${workflowRun.conclusion}`;
    });

    if (ran) {
      const got = await run("results", async () => {
        const zip = await github.downloadRunArtifact(owner, name, workflowRun.id, wf.ARTIFACT);
        if (!zip) {
          const log = await github.getRunLogTail(owner, name, workflowRun.id).catch(() => "");
          throw new Error(`No results file was uploaded. Last log lines: ${log.slice(-600) || "(unavailable)"}`);
        }
        const entry = new AdmZip(zip).getEntries().find((e) => e.entryName.endsWith(wf.RESULTS_FILE));
        if (!entry) throw new Error("The results artifact does not contain the results file.");
        results = wf.parseResults(doc.framework.language, JSON.parse(entry.getData().toString("utf8")));
        await persist({ results });
        const failed = results.filter((t) => t.status === "failed" || t.status === "error").length;
        return `${results.length} tests: ${results.length - failed} passed or skipped, ${failed} failed`;
      });

      if (got) {
        const failures = pickFailuresToExplain(results.filter((t) => t.status === "failed" || t.status === "error"), 20);
        if (!failures.length) {
          skip("analyze", "No failures to explain.");
          stepList.find((x) => x.key === "analyze").status = "done";
          stepList.find((x) => x.key === "analyze").detail = "All tests passed";
          stepList.find((x) => x.key === "analyze").error = "";
        } else {
          await run("analyze", async () => {
            let dir = null;
            try {
              dir = await github.downloadSnapshot(owner, name, doc.commit.sha);
              const testByPath = new Map(doc.testFiles.map((f) => [f.path, f]));
              const targetPaths = [...new Set(failures.flatMap((f) => testByPath.get(f.file)?.targets || []))].slice(0, 6);
              const sources = targetPaths
                .map((p) => {
                  try {
                    return { path: p, content: fs.readFileSync(path.join(dir, p), "utf8").slice(0, 8000) };
                  } catch {
                    return null;
                  }
                })
                .filter(Boolean);
              const out = await callJson({
                ...prompts.failurePrompt({
                  projectName: input.projectName,
                  failures: failures.map((f) => ({ ...f, testCode: (testByPath.get(f.file)?.content || "").slice(0, 5000) })),
                  sources,
                  findings: (input.development.findings || []).map((f) => ({ id: f.id, file: f.file, line: f.line, title: f.title })),
                }),
                schema: schemas.failureStep,
                label: "failure-analysis",
                maxTokens: 6000,
                temperature: 0,
              });
              const failureIds = new Set(failures.map((f) => f.id));
              const findingIds = new Set((input.development.findings || []).map((f) => f.id));
              const validIds = new Set([
                ...(input.requirements.functional_requirements || []).map((r) => r.id),
                ...(input.requirements.non_functional_requirements || []).map((r) => r.id),
              ]);
              const failureById = new Map(failures.map((f) => [f.id, f]));
              analyses = out.analyses
                .filter((a) => failureIds.has(a.testId))
                .map((a) => ({
                  ...correctVerdict(a, failureById.get(a.testId)),
                  relatedFindingId: a.relatedFindingId && findingIds.has(a.relatedFindingId) ? a.relatedFindingId : null,
                  requirementIds: cleanIds(a.requirementIds, validIds),
                }));
              await persist({ analyses });
              return `${analyses.filter((a) => a.verdict === "code-bug").length} code bug(s), ${analyses.filter((a) => a.verdict === "test-bug").length} test problem(s)`;
            } finally {
              if (dir) github.removeSnapshot(dir);
            }
          });
        }
      } else {
        skip("analyze", "No results.");
      }
    } else {
      skip("results", "The GitHub run did not complete.");
      skip("analyze", "The GitHub run did not complete.");
    }
  } else {
    ["ci", "results", "analyze"].forEach((k) => skip(k, "Push failed."));
  }

  await run("summary", async () => {
    const fresh = await TestingSet.findById(id);
    const s = summarize(fresh, results, analyses, input.requirements);
    await persist({ results: s.results, coverage: s.coverage, summary: s.summary });
    return `${s.summary.passed}/${s.summary.executed} passed · ${s.coverage.tested}/${s.coverage.total} requirements tested`;
  });

  const status = await finish({ warnings });
  console.log(`[testing] run ${id}: ${status}`);
};

module.exports = {
  correctVerdict,
  GENERATE_STEPS,
  RUN_STEPS,
  steps,
  runGeneration,
  runOnGithub,
  // exported for tests
  summarize,
  pickFailuresToExplain,
  pickTargets,
  safeTestPath,
  localImports,
  readContext,
};
