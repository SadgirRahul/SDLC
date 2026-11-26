const { z } = require("zod");
const github = require("../github");
const { callJson } = require("../llm");
const schemas = require("./schemas");
const { validateTestFile, relativeImport } = require("./validate");
const { readContext, localImports } = require("./testingPipeline");

/*
 * Editing a test draft: fix a test file with the AI (or by hand) and edit the acceptance cases.
 * Edited code is checked the same way as generated code (syntax, imports, real routes, no mocking
 * of the code under test) against the reviewed commit, and must be re-run on GitHub before approval.
 */

const httpError = (status, message) => Object.assign(new Error(message), { status });
const MAX_FILE = 60000;

/** Download the reviewed commit and index it. The caller must call done() to delete the snapshot. */
const repoContext = async (doc) => {
  const dir = await github.downloadSnapshot(doc.repository.owner, doc.repository.name, doc.commit.sha);
  try {
    return { ctx: readContext(dir), done: () => github.removeSnapshot(dir) };
  } catch (e) {
    github.removeSnapshot(dir);
    throw e;
  }
};

const check = (file, ctx) => validateTestFile(file, ctx.allFiles, ctx.deps, ctx.framework, { routes: ctx.routes });

const normalizeReqId = (raw) => {
  const m = String(raw || "").toUpperCase().replace(/\s+/g, "").match(/^(NFR|FR)-?(\d+)$/);
  return m ? `${m[1]}-${Number(m[2])}` : null;
};

/**
 * Test names declared in a file (it / test / Python test functions), with the requirement IDs
 * tagged in each name ("[FR-2] rejects…"). Untagged tests inherit the file's requirements.
 */
const parseTests = (content, language, fileCovers = []) => {
  const names = [];
  if (language === "python") {
    for (const m of content.matchAll(/^\s*(?:async\s+)?def\s+(test_\w+)\s*\(/gm)) names.push(m[1]);
  } else {
    for (const m of content.matchAll(/\b(?:it|test)(?:\.(?:only|skip|each\([^)]*\)))?\s*\(\s*(['"`])((?:\\.|(?!\1).)*?)\1/g)) names.push(m[2]);
  }
  return names.map((name) => {
    const tagged = [...name.matchAll(/(?:NFR|FR)-?\s?\d+/gi)].map((t) => normalizeReqId(t[0])).filter(Boolean);
    return { name, covers: tagged.length ? [...new Set(tagged)] : fileCovers, caseIds: [] };
  });
};

/** Replace one file's content and refresh its checks and declared tests. */
const applyFileEdit = (file, content, ctx, language) => {
  const next = { ...file, content: content.replace(/\r\n/g, "\n") };
  const problems = check(next, ctx);
  return { ...next, valid: problems.length === 0, problems, tests: parseTests(next.content, language, file.covers || []) };
};

const fixPrompt = ({ file, failures, sources, imports, framework, instruction }) => ({
  system:
    "You are a senior QA engineer fixing an automated test file for a university final-year project. " +
    "Tests verify the APPROVED requirements, not whatever the code currently does: never weaken an assertion just to make a " +
    "real bug pass, and never mock the module under test. Reply with ONE JSON object only.",
  user: `Test runner: ${framework.language === "python" ? "pytest" : `Jest (${framework.moduleSystem === "esm" ? "ES modules" : "CommonJS"})`}

FILE ${file.path}
${file.content}

${failures.length ? `FAILURES FROM THE LAST GITHUB ACTIONS RUN IN THIS FILE:\n${failures
    .map(
      (f) =>
        `- ${f.title}\n  error: ${String(f.failureMessage || "").split("\n").slice(0, 6).join(" | ").slice(0, 600)}${
          f.analysis ? `\n  AI triage: ${f.analysis.verdict} — ${f.analysis.explanation}${f.analysis.fix ? ` Fix: ${f.analysis.fix}` : ""}` : ""
        }`
    )
    .join("\n")}` : "No failures were recorded for this file."}

SOURCE UNDER TEST (read-only):
${sources.map((s) => `--- ${s.path}\n${s.content}`).join("\n\n") || "(not available)"}

Valid relative import paths from ${file.path}:
${imports.map((i) => `  ${i.file}  ->  "${i.spec}"`).join("\n") || "  (none)"}

INSTRUCTION: ${instruction || "Fix the tests that fail because of a problem in the test itself (wrong setup, mocks, routes, imports or expectations that contradict the requirement). Leave tests that correctly expose a bug in the code unchanged."}

Return {"content":"<the full corrected file>","changes":["short description of each change"]}.
Keep every test that is not affected, keep the [FR-x]/[NFR-x] tags in test names, and do not add new dependencies.`,
});

/**
 * Ask the AI for a corrected version of one test file. Returns a preview (nothing saved):
 * { before, after, changes, problems, failures }.
 */
const proposeFix = async ({ doc, path: filePath, instruction }) => {
  const file = (doc.testFiles || []).find((f) => f.path === filePath);
  if (!file) throw httpError(404, `Test file ${filePath} not found.`);
  const analyses = new Map((doc.analyses || []).map((a) => [a.testId, a]));
  const failures = (doc.results || [])
    .filter((r) => r.file === filePath && (r.status === "failed" || r.status === "error"))
    .slice(0, 15)
    .map((r) => ({ ...r, analysis: analyses.get(r.id) || null }));

  const { ctx, done } = await repoContext(doc);
  try {
    const byPath = new Map(ctx.sources.map((s) => [s.path, s]));
    const targets = (file.targets || []).filter((p) => byPath.has(p));
    const related = [...new Set(targets.flatMap((t) => localImports(byPath.get(t), byPath)))].filter((p) => !targets.includes(p)).slice(0, 4);
    const sources = [...targets, ...related].map((p) => ({ path: p, content: byPath.get(p).content.slice(0, 7000) }));
    const importable = [...new Set([...targets, ...related, ctx.modelsModule, ctx.authModule].filter(Boolean))];
    const imports = importable.map((f) => ({ file: f, spec: relativeImport(file.path, f) }));

    const out = await callJson({
      ...fixPrompt({ file, failures, sources, imports, framework: ctx.framework, instruction }),
      schema: schemas.repairStep.extend({ changes: z.array(z.string()).catch([]) }),
      label: "test-fix",
      maxTokens: 7000,
      temperature: 0,
    });
    const after = out.content.replace(/\r\n/g, "\n");
    if (after.trim() === file.content.trim()) throw httpError(422, "The AI did not change the file. Try a more specific instruction.");
    const problems = check({ ...file, content: after }, ctx);
    return {
      path: file.path,
      before: file.content,
      after,
      changes: out.changes.filter(Boolean).slice(0, 12),
      problems,
      failures: failures.length,
    };
  } finally {
    done();
  }
};

/** Save new content for one test file (hand edit or accepted AI fix), checked against the reviewed commit. */
const saveFile = async ({ doc, path: filePath, content }) => {
  const index = (doc.testFiles || []).findIndex((f) => f.path === filePath);
  if (index < 0) throw httpError(404, `Test file ${filePath} not found.`);
  const text = String(content ?? "");
  if (text.trim().length < 20) throw httpError(400, "The test file cannot be empty.");
  if (text.length > MAX_FILE) throw httpError(400, "The test file is too long.");
  const { ctx, done } = await repoContext(doc);
  try {
    return applyFileEdit(doc.testFiles[index], text, ctx, doc.framework?.language || ctx.framework.language);
  } finally {
    done();
  }
};

// ─── acceptance cases ──────────────────────────────────────────────────
const caseSchema = schemas.acceptanceStep.shape.cases.element;

/** Validate edited cases: unique IDs, real requirement IDs, non-empty scenario. */
const cleanCases = (cases, validReqIds) => {
  if (!Array.isArray(cases)) throw httpError(400, "Send the full list of test cases.");
  const seen = new Set();
  return cases.map((raw, i) => {
    const parsed = caseSchema.safeParse(raw);
    if (!parsed.success) throw httpError(400, `Test case ${raw?.id || i + 1} is not valid: ${parsed.error.issues[0].path.join(".")} ${parsed.error.issues[0].message}`);
    const c = parsed.data;
    if (seen.has(c.id)) throw httpError(400, `Duplicate test case ID ${c.id}.`);
    seen.add(c.id);
    if (!c.given || !c.when || !c.then) throw httpError(400, `Test case ${c.id} needs Given, When and Then.`);
    return { ...c, requirementIds: [...new Set(c.requirementIds.map(normalizeReqId).filter((id) => id && validReqIds.has(id)))] };
  });
};

module.exports = { parseTests, applyFileEdit, fixPrompt, proposeFix, saveFile, cleanCases };
