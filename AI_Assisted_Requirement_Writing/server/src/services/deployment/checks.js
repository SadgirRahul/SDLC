/*
 * Deployment configuration checks (Phase 5). Pure code: reads the repository snapshot and the
 * earlier phases' results; nothing is executed. Also generates suggested deployment files.
 *
 * Each check: { id, category, title, status: pass|warn|fail|info, severity: high|medium|low,
 *               blocking, detail, files, fix }
 * A failed check with blocking: true makes the release a no-go.
 */
const fs = require("fs");
const path = require("path");

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "coverage", ".next", "venv", ".venv", "__pycache__"]);
const ENV_EXAMPLES = [".env.example", ".env.sample", ".env.template", "example.env", ".env.dist"];
const PLATFORM_WORKFLOW = "smart-sdlc-tests.yml";

const walk = (root) => {
  const out = [];
  const visit = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) visit(path.join(dir, e.name));
      } else out.push(path.relative(root, path.join(dir, e.name)).split(path.sep).join("/"));
    }
  };
  visit(root);
  return out;
};

const read = (root, p) => {
  try {
    return fs.readFileSync(path.join(root, p), "utf8");
  } catch {
    return "";
  }
};

/** Environment variables the source code reads, with where. */
const envVarsUsed = (root, files) => {
  const used = new Map();
  const add = (name, file, line) => {
    if (!/^[A-Z][A-Z0-9_]*$/.test(name)) return;
    if (!used.has(name)) used.set(name, []);
    used.get(name).push({ file, line });
  };
  for (const file of files.filter((f) => /\.(m|c)?[jt]sx?$|\.py$/.test(f) && !/(^|\/)(tests?|__tests__)\//.test(f))) {
    const lines = read(root, file).split(/\r?\n/);
    lines.forEach((text, i) => {
      for (const re of [
        /process\.env\.([A-Z][A-Z0-9_]*)/g,
        /process\.env\[\s*["'`]([A-Z][A-Z0-9_]*)["'`]\s*\]/g,
        /os\.environ\[\s*["']([A-Z][A-Z0-9_]*)["']\s*\]/g,
        /os\.environ\.get\(\s*["']([A-Z][A-Z0-9_]*)["']/g,
        /os\.getenv\(\s*["']([A-Z][A-Z0-9_]*)["']/g,
      ]) {
        let m;
        while ((m = re.exec(text))) add(m[1], file, i + 1);
      }
      const destructure = text.match(/(?:const|let|var)\s*\{([^}]+)\}\s*=\s*process\.env\b/);
      if (destructure) destructure[1].split(",").forEach((part) => add(part.split(":")[0].split("=")[0].trim(), file, i + 1));
    });
  }
  return used;
};

/** KEY=value pairs of an env example file. */
const parseEnvFile = (text) => {
  const vars = new Map();
  text.split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (m) vars.set(m[1], m[2].replace(/^["']|["']$/g, ""));
  });
  return vars;
};

const check = (c) => ({ status: "pass", severity: "low", blocking: false, detail: "", files: [], fix: "", ...c });

/**
 * @param {string} root snapshot folder
 * @param {{ routes?: {method, path}[], findings?: object[] }} context earlier-phase results
 */
const runChecks = (root, context = {}) => {
  const files = walk(root);
  const has = (p) => files.includes(p);
  const pkg = has("package.json") ? (() => { try { return JSON.parse(read(root, "package.json")); } catch { return null; } })() : null;
  const language = pkg ? "javascript" : files.some((f) => f.endsWith(".py")) ? "python" : "javascript";
  const checks = [];

  // ── Security ──────────────────────────────────────────────
  const committedEnv = files.filter((f) => /(^|\/)\.env(\.[a-z]+)?$/.test(f) && !ENV_EXAMPLES.some((e) => f.endsWith(e)) && !/\.env\.(example|sample|template|dist)$/.test(f));
  checks.push(
    committedEnv.length
      ? check({ id: "env-file-committed", category: "security", title: "Secrets file committed to the repository", status: "fail", severity: "high", blocking: true, detail: `${committedEnv.join(", ")} is in the repository. Anyone with access can read the secrets in it.`, files: committedEnv, fix: "Delete the file from the repository (git rm --cached), add it to .gitignore, and rotate every secret it contained." })
      : check({ id: "env-file-committed", category: "security", title: "No secrets file committed", detail: "No .env file is tracked in the repository." })
  );

  const secretFindings = (context.findings || []).filter(
    (f) => f.state === "open" && f.category === "security" && /secret|credential|hardcoded/i.test(`${f.ruleId} ${f.title}`)
  );
  checks.push(
    secretFindings.length
      ? check({ id: "hardcoded-secrets", category: "security", title: "Hardcoded secrets in source code", status: "fail", severity: "high", blocking: true, detail: `The code review found ${secretFindings.length} open hardcoded secret(s): ${secretFindings.map((f) => `${f.file}:${f.line}`).join(", ")}.`, files: [...new Set(secretFindings.map((f) => f.file))], fix: "Read secrets from environment variables (and list them in .env.example without real values). Rotate the exposed secrets." })
      : check({ id: "hardcoded-secrets", category: "security", title: "No hardcoded secrets open in the code review", detail: "The approved code review has no open hardcoded-secret findings." })
  );

  const gitignore = read(root, ".gitignore");
  const ignoresEnv = /(^|\n)\s*\/?\.env(\s|$|\*)/.test(gitignore) || /(^|\n)\s*\*\.env/.test(gitignore);
  const ignoresDeps = language === "python" ? /(venv|__pycache__)/.test(gitignore) : /node_modules/.test(gitignore);
  checks.push(
    !gitignore
      ? check({ id: "gitignore", category: "security", title: "No .gitignore", status: "warn", severity: "medium", detail: "Without a .gitignore, secrets (.env) and installed packages can be committed by accident.", fix: "Add a .gitignore that ignores .env and the dependency folder." })
      : !ignoresEnv || !ignoresDeps
        ? check({ id: "gitignore", category: "security", title: ".gitignore is incomplete", status: "warn", severity: "medium", detail: `.gitignore does not ignore ${[!ignoresEnv && ".env", !ignoresDeps && (language === "python" ? "the virtualenv" : "node_modules")].filter(Boolean).join(" or ")}.`, files: [".gitignore"], fix: "Add the missing entries to .gitignore." })
        : check({ id: "gitignore", category: "security", title: ".gitignore covers secrets and dependencies", files: [".gitignore"] })
  );

  // ── Configuration ─────────────────────────────────────────
  const used = envVarsUsed(root, files);
  const exampleFile = ENV_EXAMPLES.find(has);
  const example = exampleFile ? parseEnvFile(read(root, exampleFile)) : new Map();
  const missing = [...used.keys()].filter((v) => !example.has(v));
  const unused = [...example.keys()].filter((v) => !used.has(v));
  if (!used.size) {
    checks.push(check({ id: "env-example", category: "configuration", title: "No environment variables used", status: "info", detail: "The code reads no environment variables, so no .env.example is needed." }));
  } else if (!exampleFile) {
    checks.push(check({ id: "env-example", category: "configuration", title: "No .env.example documenting configuration", status: "warn", severity: "medium", detail: `The code reads ${used.size} environment variable(s) (${[...used.keys()].join(", ")}) but there is no .env.example telling operators what to set.`, fix: "Add .env.example (a suggested one is in Suggested files)." }));
  } else if (missing.length) {
    checks.push(check({ id: "env-example", category: "configuration", title: "Environment variables missing from .env.example", status: "warn", severity: "medium", detail: `Used in code but not documented in ${exampleFile}: ${missing.map((v) => `${v} (${used.get(v)[0].file}:${used.get(v)[0].line})`).join(", ")}.`, files: [exampleFile, ...new Set(missing.map((v) => used.get(v)[0].file))], fix: `Add ${missing.join(", ")} to ${exampleFile}.` }));
  } else {
    checks.push(check({ id: "env-example", category: "configuration", title: `${exampleFile} documents every variable the code reads`, detail: `${used.size} variable(s): ${[...used.keys()].join(", ")}.${unused.length ? ` Listed but unused: ${unused.join(", ")}.` : ""}`, files: [exampleFile] }));
  }

  if (language === "javascript") {
    const start = pkg?.scripts?.start;
    checks.push(
      start
        ? check({ id: "start-script", category: "configuration", title: "Start command defined", detail: `npm start → ${start}`, files: ["package.json"] })
        : check({ id: "start-script", category: "configuration", title: "No start command", status: "fail", severity: "high", blocking: true, detail: "package.json has no \"start\" script, so a host cannot start the application in a standard way.", files: ["package.json"], fix: "Add \"start\": \"node <entry file>\" to package.json scripts." })
    );
    const lock = ["package-lock.json", "yarn.lock", "pnpm-lock.yaml"].find(has);
    checks.push(
      lock
        ? check({ id: "lockfile", category: "configuration", title: "Dependency versions locked", detail: `${lock} pins exact versions, so production installs what was tested.`, files: [lock] })
        : check({ id: "lockfile", category: "configuration", title: "No lockfile", status: "warn", severity: "medium", detail: "Without a lockfile, production may install different dependency versions than were tested.", fix: "Commit package-lock.json (run npm install once)." })
    );
    checks.push(
      pkg?.engines?.node
        ? check({ id: "node-version", category: "configuration", title: "Node.js version declared", detail: `engines.node = ${pkg.engines.node}`, files: ["package.json"] })
        : check({ id: "node-version", category: "configuration", title: "Node.js version not declared", status: "warn", severity: "low", detail: "package.json has no engines.node, so hosts may pick an incompatible Node version.", files: ["package.json"], fix: "Add \"engines\": { \"node\": \">=20\" } to package.json." })
    );
    const readsPort = [...used.keys()].includes("PORT");
    checks.push(
      readsPort
        ? check({ id: "port", category: "configuration", title: "Port is configurable", detail: `The server reads PORT (${used.get("PORT")[0].file}:${used.get("PORT")[0].line}).`, files: [used.get("PORT")[0].file] })
        : check({ id: "port", category: "configuration", title: "Port is hardcoded", status: "warn", severity: "medium", detail: "The server does not read process.env.PORT; most hosting platforms assign the port at runtime.", fix: "Listen on process.env.PORT with a default." })
    );
  } else {
    const req = read(root, "requirements.txt");
    const unpinned = req.split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter((l) => l && !l.startsWith("-") && !/==/.test(l));
    checks.push(
      !req
        ? check({ id: "lockfile", category: "configuration", title: "No requirements.txt", status: "warn", severity: "medium", detail: "Dependencies are not declared in requirements.txt.", fix: "Add requirements.txt with pinned versions (pip freeze)." })
        : unpinned.length
          ? check({ id: "lockfile", category: "configuration", title: "Unpinned Python dependencies", status: "warn", severity: "medium", detail: `Not pinned to an exact version: ${unpinned.slice(0, 8).join(", ")}.`, files: ["requirements.txt"], fix: "Pin versions with ==." })
          : check({ id: "lockfile", category: "configuration", title: "Python dependencies pinned", files: ["requirements.txt"] })
    );
  }

  // ── Container ─────────────────────────────────────────────
  const dockerfile = files.find((f) => /(^|\/)Dockerfile$/i.test(f));
  if (!dockerfile) {
    checks.push(check({ id: "dockerfile", category: "container", title: "No Dockerfile", status: "warn", severity: "medium", detail: "The approved design deploys with containers, but the repository has no Dockerfile.", fix: "Add a Dockerfile (a suggested one is in Suggested files)." }));
  } else {
    const text = read(root, dockerfile);
    const froms = [...text.matchAll(/^\s*FROM\s+([^\s]+)/gim)].map((m) => m[1]);
    const unpinned = froms.filter((img) => !img.includes(":") || img.endsWith(":latest"));
    const nonRoot = /^\s*USER\s+(?!root\b)\S+/im.test(text);
    const problems = [unpinned.length && `base image not pinned (${unpinned.join(", ")})`, !nonRoot && "runs as root (no USER instruction)", !/HEALTHCHECK/i.test(text) && "no HEALTHCHECK"].filter(Boolean);
    checks.push(
      problems.length
        ? check({ id: "dockerfile", category: "container", title: "Dockerfile needs hardening", status: "warn", severity: "medium", detail: `${dockerfile}: ${problems.join("; ")}.`, files: [dockerfile], fix: "Pin the base image version, add a non-root USER and a HEALTHCHECK." })
        : check({ id: "dockerfile", category: "container", title: "Dockerfile follows good practice", detail: "Pinned base image, non-root user, health check.", files: [dockerfile] })
    );
    const dockerignore = read(root, ".dockerignore");
    checks.push(
      dockerignore && /\.env/.test(dockerignore) && (language === "python" || /node_modules/.test(dockerignore))
        ? check({ id: "dockerignore", category: "container", title: ".dockerignore excludes secrets and dependencies", files: [".dockerignore"] })
        : check({ id: "dockerignore", category: "container", title: ".dockerignore missing or incomplete", status: "warn", severity: "medium", detail: "Without it, .env and local dependencies can be copied into the image.", fix: "Add a .dockerignore (a suggested one is in Suggested files)." })
    );
  }

  // ── Reliability ───────────────────────────────────────────
  const health = (context.routes || []).find((r) => r.method === "GET" && /^\/(api\/)?(health|healthz|status|ping|ready|live)$/i.test(r.path));
  checks.push(
    health
      ? check({ id: "health-endpoint", category: "reliability", title: "Health check endpoint", detail: `GET ${health.path} (${health.file}:${health.line}) lets the host and load balancer check the app is up.`, files: [health.file] })
      : check({ id: "health-endpoint", category: "reliability", title: "No health check endpoint", status: "warn", severity: "medium", detail: "Hosts and load balancers need an endpoint such as GET /health to restart failed instances (relevant to uptime requirements).", fix: "Add GET /health returning 200 {status: \"ok\"}." })
  );

  // ── CI ────────────────────────────────────────────────────
  const workflows = files.filter((f) => /^\.github\/workflows\/.+\.ya?ml$/.test(f) && !f.endsWith(PLATFORM_WORKFLOW));
  const ciRunsTests = workflows.some((f) => /\b(npm (run )?test|npx jest|pytest|yarn test)\b/.test(read(root, f)));
  checks.push(
    !workflows.length
      ? check({ id: "ci", category: "ci", title: "No continuous integration", status: "warn", severity: "medium", detail: "No GitHub Actions workflow runs the tests on each push, so regressions can reach production unnoticed.", fix: "Add a CI workflow (a suggested one is in Suggested files)." })
      : ciRunsTests
        ? check({ id: "ci", category: "ci", title: "CI runs the tests", detail: workflows.join(", "), files: workflows })
        : check({ id: "ci", category: "ci", title: "CI does not run the tests", status: "warn", severity: "low", detail: `${workflows.join(", ")} exists but no test command was found in it.`, files: workflows, fix: "Add a test step to the workflow." })
  );

  // ── Documentation ─────────────────────────────────────────
  const readme = files.find((f) => /^readme(\.md|\.txt|\.rst)?$/i.test(f));
  checks.push(
    readme && /(npm (start|install|run)|pip install|python |docker )/i.test(read(root, readme))
      ? check({ id: "readme", category: "documentation", title: "README explains how to run it", files: [readme] })
      : check({ id: "readme", category: "documentation", title: readme ? "README has no run instructions" : "No README", status: "warn", severity: "low", detail: "Operators need setup and start instructions.", files: readme ? [readme] : [], fix: "Document install, configuration and start commands in README." })
  );

  return { checks, language, files, envVars: [...used.keys()], exampleFile, example, pkg, health };
};

// ─── suggested deployment files (templates, not pushed) ────────────────
const suggestedFiles = ({ language, envVars, example, exampleFile, pkg, health, files, checks }) => {
  const out = [];
  const needs = (id) => checks.find((c) => c.id === id && c.status !== "pass" && c.status !== "info");
  const port = example.get("PORT") || "3000";
  const healthPath = health?.path || "/health";

  if (needs("dockerfile") && !files.some((f) => /(^|\/)Dockerfile$/i.test(f))) {
    out.push({
      path: "Dockerfile",
      reason: "No Dockerfile in the repository",
      content:
        language === "python"
          ? `# Suggested by Smart SDLC: review before use\nFROM python:3.12-slim\nWORKDIR /app\nENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1\nCOPY requirements.txt .\nRUN pip install --no-cache-dir -r requirements.txt\nCOPY . .\nRUN useradd --create-home appuser\nUSER appuser\nEXPOSE ${port}\nHEALTHCHECK --interval=30s --timeout=3s CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:${port}${healthPath}')" || exit 1\nCMD ["python", "app.py"]\n`
          : `# Suggested by Smart SDLC: review before use\nFROM node:20-alpine\nWORKDIR /app\nENV NODE_ENV=production\nCOPY package*.json ./\nRUN npm ci --omit=dev\nCOPY . .\nUSER node\nEXPOSE ${port}\nHEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:${port}${healthPath} || exit 1\nCMD ["npm", "start"]\n`,
    });
  }
  if (needs("dockerignore") || (out.some((f) => f.path === "Dockerfile") && !files.includes(".dockerignore"))) {
    out.push({
      path: ".dockerignore",
      reason: "Keeps secrets and local files out of the image",
      content: `${language === "python" ? "venv\n.venv\n__pycache__\n*.pyc" : "node_modules\nnpm-debug.log"}\n.env\n.env.*\n!.env.example\n.git\ncoverage\ntests\n`,
    });
  }
  if (needs("env-example") && envVars.length) {
    out.push({
      path: exampleFile || ".env.example",
      reason: exampleFile ? "Adds the variables the code reads but the file does not document" : "Documents the configuration the code reads",
      content: `# Configuration read by the application. Copy to .env and fill in real values.\n${envVars.map((v) => `${v}=${example.has(v) ? example.get(v) : ""}`).join("\n")}\n`,
    });
  }
  if (needs("ci")) {
    out.push({
      path: ".github/workflows/ci.yml",
      reason: "Runs the tests on every push and pull request",
      content:
        language === "python"
          ? `name: CI\non:\n  push:\n    branches: [main]\n  pull_request:\npermissions:\n  contents: read\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-python@v5\n        with:\n          python-version: "3.12"\n      - run: pip install -r requirements.txt pytest\n      - run: pytest\n`
          : `name: CI\non:\n  push:\n    branches: [main]\n  pull_request:\npermissions:\n  contents: read\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n        with:\n          node-version: ${String(pkg?.engines?.node || "20").replace(/[^0-9.]/g, "").split(".")[0] || 20}\n          cache: npm\n      - run: npm ci\n      - run: npm test\n${pkg?.scripts?.lint ? "      - run: npm run lint\n" : ""}`,
    });
  }
  return out;
};

module.exports = { runChecks, suggestedFiles, envVarsUsed, parseEnvFile };
