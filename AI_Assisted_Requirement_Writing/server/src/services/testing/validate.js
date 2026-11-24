/*
 * Static checks on AI-generated test files before anything is pushed.
 * Nothing here executes the tests: JavaScript is only parsed (`node --check`), Python only
 * parsed with `ast.parse`. Imports are checked against the repository's files and dependencies.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
const { builtinModules } = require("module");

const NODE_BUILTINS = new Set([...builtinModules, ...builtinModules.map((m) => `node:${m}`)]);
const JS_EXTS = ["", ".js", ".cjs", ".mjs", ".json", ".ts", "/index.js", "/index.ts"];
const VENV_PYTHON = path.resolve(__dirname, "../../../../../.venv/Scripts/python.exe");

const packageRoot = (spec) => (spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]);

/** Parse-only syntax check. Returns an error message or "". */
const syntaxError = (content, language, moduleSystem) => {
  const dir = path.join(os.tmpdir(), "smart-sdlc-validate");
  fs.mkdirSync(dir, { recursive: true });
  const ext = language === "python" ? ".py" : moduleSystem === "esm" ? ".mjs" : ".cjs";
  const file = path.join(dir, `${crypto.randomBytes(6).toString("hex")}${ext}`);
  fs.writeFileSync(file, content, "utf8");
  try {
    if (language === "python") {
      const py = fs.existsSync(VENV_PYTHON) ? VENV_PYTHON : "python";
      execFileSync(py, ["-c", "import ast,sys; ast.parse(open(sys.argv[1], encoding='utf-8').read())", file], { stdio: "pipe", timeout: 15000 });
    } else {
      execFileSync(process.execPath, ["--check", file], { stdio: "pipe", timeout: 15000 });
    }
    return "";
  } catch (e) {
    const out = String(e.stderr || e.message || "Syntax error");
    return out
      .split("\n")
      .filter((l) => l.trim() && !l.includes(file))
      .slice(0, 4)
      .join(" ")
      .slice(0, 400);
  } finally {
    fs.rmSync(file, { force: true });
  }
};

/** Module specifiers used by a JS test file (require, import, jest.mock). */
const jsSpecifiers = (content) => {
  const specs = new Set();
  const patterns = [
    /\brequire\(\s*["'`]([^"'`]+)["'`]\s*\)/g,
    /\bimport\s+(?:[^"'`]+\s+from\s+)?["'`]([^"'`]+)["'`]/g,
    /\bjest\.(?:mock|requireActual|doMock|unmock)\(\s*["'`]([^"'`]+)["'`]/g,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(content))) specs.add(m[1]);
  }
  return [...specs];
};

/** Resolve a relative specifier from a test file to a repository file, or null. */
const resolveSpec = (fromFile, spec, repoFiles) => {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec));
  const ext = JS_EXTS.find((e) => repoFiles.has(`${base}${e}`));
  return ext === undefined ? null : `${base}${ext}`;
};

/** Does `METHOD url` match one of the app's routes? Route params (":id") match any segment. */
const matchesRoute = (method, url, routes) => {
  const clean = String(url).split("?")[0].replace(/\/+$/, "") || "/";
  return routes.some((r) => {
    if (r.method !== method) return false;
    const pattern = `^${r.path.replace(/\/+$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\/:[^/]+/g, "/[^/]+") || "/"}$`;
    return new RegExp(pattern, "i").test(clean);
  });
};

/**
 * @param {{path: string, content: string, targets?: string[]}} file   generated test file (repo-relative path)
 * @param {Set<string>} repoFiles                    every file path in the repository snapshot
 * @param {Set<string>} deps                         declared dependency names
 * @param {{language: string, moduleSystem?: string}} framework
 * @param {{ routes?: {method: string, path: string}[] }} [options]  app routes read from the source
 * @returns {string[]} problems (empty when the file looks runnable and meaningful)
 */
const validateTestFile = (file, repoFiles, deps, framework, options = {}) => {
  const problems = [];
  const syntax = syntaxError(file.content, framework.language, framework.moduleSystem);
  if (syntax) problems.push(`Syntax error: ${syntax}`);
  if (framework.language === "python") return problems;

  const allowed = new Set([...deps, "jest", "@jest/globals", "supertest"]);
  for (const spec of jsSpecifiers(file.content)) {
    if (spec.startsWith(".")) {
      if (!resolveSpec(file.path, spec, repoFiles)) {
        const base = path.posix.normalize(path.posix.join(path.posix.dirname(file.path), spec));
        problems.push(`Imports "${spec}", which does not exist in the repository (resolved to ${base}).`);
      }
    } else if (!NODE_BUILTINS.has(spec) && !allowed.has(packageRoot(spec))) {
      problems.push(`Imports package "${spec}", which is not a dependency of the project.`);
    }
  }

  // Rule: never mock the code under test. Such tests check the mock and can never fail on a real bug.
  const targets = new Set(file.targets || []);
  const mockRe = /\bjest\.(?:mock|doMock)\(\s*["'`]([^"'`]+)["'`]/g;
  let m;
  while ((m = mockRe.exec(file.content))) {
    const resolved = m[1].startsWith(".") ? resolveSpec(file.path, m[1], repoFiles) : null;
    if (resolved && targets.has(resolved)) {
      problems.push(
        `Mocks "${m[1]}", which is the code under test (${resolved}). The test would check the mock, not the real code. Remove this jest.mock and call the real functions.`
      );
    }
  }

  // Rule: every HTTP call made through supertest must hit a route that exists.
  const routes = options.routes || [];
  if (routes.length) {
    const callRe = /\brequest\(\s*[\w$.]+\s*\)\s*\.(get|post|put|patch|delete)\(\s*["'`]([^"'`]+)["'`]/gi;
    const missing = new Set();
    while ((m = callRe.exec(file.content))) {
      const method = m[1].toUpperCase();
      if (!m[2].includes("${") && !matchesRoute(method, m[2], routes)) missing.add(`${method} ${m[2]}`);
    }
    if (missing.size) {
      problems.push(
        `Calls ${[...missing].join(", ")}, which is not a route of the app. Real routes: ${routes.map((r) => `${r.method} ${r.path}`).join(", ")}.`
      );
    }
  }

  if (!/\b(test|it)\s*\(/.test(file.content)) problems.push("Contains no test() or it() calls.");
  return problems;
};

/** Relative import path from a test file to a source file, without extension ("../../src/utils/pricing"). */
const relativeImport = (fromFile, toFile) => {
  let rel = path.posix.relative(path.posix.dirname(fromFile), toFile).replace(/\.(c|m)?[jt]s$/, "");
  if (!rel.startsWith(".")) rel = `./${rel}`;
  return rel;
};

module.exports = { validateTestFile, relativeImport, jsSpecifiers, syntaxError, matchesRoute };
