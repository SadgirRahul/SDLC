/*
 * Dependency vulnerability audit with the ecosystems' own tools. Neither installs nor runs the
 * project's code:
 *   npm audit --package-lock-only   reads package-lock.json, asks the npm advisory database
 *   pip-audit --no-deps --disable-pip   checks pinned requirements.txt entries against PyPI advisories
 */
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");

const VENV_PYTHON = path.resolve(__dirname, "../../../../../.venv/Scripts/python.exe");
const TIMEOUT_MS = 120000;
const SEVERITIES = ["critical", "high", "moderate", "low"];

// Run npm through its JS entry point with the current Node, so no shell is needed (npm is a .cmd on Windows).
const NPM_CLI = path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");

const run = (cmd, args, cwd) => {
  let file = cmd;
  let argv = args;
  let shell = false;
  if (cmd === "npm") {
    if (fs.existsSync(NPM_CLI)) {
      file = process.execPath;
      argv = [NPM_CLI, ...args];
    } else {
      shell = process.platform === "win32"; // fixed arguments only, nothing user-supplied
    }
  }
  return new Promise((resolve) => {
    execFile(file, argv, { cwd, timeout: TIMEOUT_MS, maxBuffer: 20 * 1024 * 1024, shell, windowsHide: true }, (error, stdout, stderr) =>
      resolve({ error, stdout: String(stdout || ""), stderr: String(stderr || "") })
    );
  });
};

const firstAdvisory = (via = []) => via.find((v) => typeof v === "object") || {};

/** Normalise `npm audit --json` (lockfile v2/v3 report format). */
const parseNpmAudit = (json) =>
  Object.entries(json?.vulnerabilities || {}).map(([name, v]) => {
    const adv = firstAdvisory(v.via);
    const fix = v.fixAvailable;
    return {
      ecosystem: "npm",
      package: name,
      severity: SEVERITIES.includes(v.severity) ? v.severity : "low",
      direct: !!v.isDirect,
      range: v.range || "",
      title: adv.title || (Array.isArray(v.via) && typeof v.via[0] === "string" ? `Through ${v.via.join(", ")}` : "Vulnerability"),
      advisory: adv.url || "",
      cwe: Array.isArray(adv.cwe) ? adv.cwe.join(", ") : "",
      fix:
        fix === true
          ? "Run npm audit fix"
          : fix && typeof fix === "object"
            ? `Update ${fix.name} to ${fix.version}${fix.isSemVerMajor ? " (major version: check for breaking changes)" : ""}`
            : "No fix available yet",
    };
  });

const auditNpm = async (root) => {
  if (!fs.existsSync(path.join(root, "package.json"))) return null;
  if (!fs.existsSync(path.join(root, "package-lock.json"))) {
    return { tool: "npm audit", status: "skipped", detail: "No package-lock.json: npm audit needs a lockfile.", vulnerabilities: [] };
  }
  const { stdout, stderr, error } = await run("npm", ["audit", "--json", "--package-lock-only"], root);
  let json;
  try {
    json = JSON.parse(stdout);
  } catch {
    return { tool: "npm audit", status: "failed", detail: (stderr || error?.message || "npm audit failed").slice(-300), vulnerabilities: [] };
  }
  if (json.error) return { tool: "npm audit", status: "failed", detail: json.error.summary || "npm audit failed", vulnerabilities: [] };
  const vulnerabilities = parseNpmAudit(json);
  return { tool: "npm audit", status: "ok", detail: `${vulnerabilities.length} vulnerable package(s)`, vulnerabilities };
};

const auditPip = async (root) => {
  if (!fs.existsSync(path.join(root, "requirements.txt"))) return null;
  const py = fs.existsSync(VENV_PYTHON) ? VENV_PYTHON : "python";
  const { stdout, stderr, error } = await run(
    py,
    ["-m", "pip_audit", "-r", "requirements.txt", "--no-deps", "--disable-pip", "--format", "json", "--progress-spinner", "off"],
    root
  );
  let json;
  try {
    json = JSON.parse(stdout);
  } catch {
    const msg = stderr || error?.message || "";
    if (/No module named pip_audit/i.test(msg)) return { tool: "pip-audit", status: "unavailable", detail: "pip-audit is not installed.", vulnerabilities: [] };
    return { tool: "pip-audit", status: "failed", detail: msg.slice(-300) || "pip-audit failed", vulnerabilities: [] };
  }
  const vulnerabilities = (json.dependencies || []).flatMap((d) =>
    (d.vulns || []).map((v) => ({
      ecosystem: "pypi",
      package: d.name,
      severity: "high", // pip-audit reports no severity; treat known advisories as high until triaged
      direct: true,
      range: d.version,
      title: v.description ? v.description.split(". ")[0].slice(0, 160) : v.id,
      advisory: v.id ? `https://osv.dev/vulnerability/${v.id}` : "",
      cwe: "",
      fix: v.fix_versions?.length ? `Update to ${v.fix_versions[0]}` : "No fix available yet",
    }))
  );
  return { tool: "pip-audit", status: "ok", detail: `${vulnerabilities.length} vulnerability(ies)`, vulnerabilities };
};

const auditDependencies = async (root) => {
  const runs = (await Promise.all([auditNpm(root), auditPip(root)])).filter(Boolean);
  const vulnerabilities = runs.flatMap((r) => r.vulnerabilities);
  const counts = Object.fromEntries(SEVERITIES.map((s) => [s, vulnerabilities.filter((v) => v.severity === s).length]));
  return { runs: runs.map(({ vulnerabilities: _v, ...r }) => r), vulnerabilities, counts };
};

module.exports = { auditDependencies, parseNpmAudit };
