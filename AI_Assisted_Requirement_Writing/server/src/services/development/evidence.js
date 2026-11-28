const fs = require("fs");
const path = require("path");

/*
 * Deterministic evidence for the requirement map, so the AI judges from the right code:
 *
 *  - evidenceHints(): a keyword search of the code per requirement (rare words and quoted
 *    phrases from the requirement text, weighted by how few files contain them). The top
 *    matching lines go into the prompt as leads, and the matching files are shown in full.
 *  - readConfigFiles(): Dockerfiles, docker-compose and nginx/web-server configs, which the
 *    source inventory (JS/TS/Python only) leaves out but which implement NFRs such as TLS.
 */

const STOP = new Set(
  `the and for with that this from shall must should will into within than then their there these those when where which while
  about above after again against before below between both each further more most only other over same some such under until
  very also able allow allows provide provides ensure ensures display displays show shows using used based without user users
  system systems application app least including include includes include every any all per via its it's not no yes can may
  data time times second seconds minute minutes support supports supported standard clearly specific option options state
  initial single new one two three four five six seven eight nine ten`
    .split(/\s+/)
    .filter(Boolean)
);

const stem = (w) => {
  for (const suffix of ["ations", "ation", "ings", "ing", "ies", "ed", "es", "s"]) {
    if (w.endsWith(suffix) && w.length - suffix.length >= 4) return w.slice(0, -suffix.length);
  }
  return w;
};

/** Search terms for one requirement: stems of distinctive words, acronyms, quoted phrases. */
const requirementTerms = (req) => {
  const text = `${req.description || ""} ${req.category || ""} ${req.subcategory || ""}`;
  const phrases = [...text.matchAll(/['"‘“]([^'"’”]{3,90})['"’”]/g)]
    .map((m) => m[1].trim().toLowerCase())
    .filter((p) => p.length >= 4);
  const words = new Set();
  for (const raw of text.split(/[^A-Za-z0-9.+-]+/)) {
    const token = raw.replace(/^[.+-]+|[.+-]+$/g, "");
    if (!token || /^\d/.test(token)) continue;
    const lower = token.toLowerCase();
    if (STOP.has(lower)) continue;
    // Acronyms and short technical tokens (TLS, PNG, JWT, WCAG) are kept as they are.
    if (/^[A-Z0-9]{2,6}$/.test(token) && /[A-Z]/.test(token) && token.length >= 3) words.add(lower);
    else if (lower.length >= 4) words.add(stem(lower));
  }
  return { words: [...words], phrases };
};

/**
 * Targets that code alone cannot prove: they need a recorded measurement or an external check
 * (a percentile, an error/false-positive rate, a benchmark, an uptime, a penetration test).
 * Decided from the requirement text, so the answer never changes between analyses.
 */
const MEASURED_TARGET = [
  /\b\d{1,3}(\.\d+)?\s*%\s+(of|for)\b/i,
  /\bp(50|9\d)\b|\bpercentile\b/i,
  /\b(false[- ]positive|false[- ]negative|error|failure|crash|accuracy|precision|recall)\s+rates?\b/i,
  /\buptime\b|\bavailability of\b|\b\d{2}(\.\d+)?\s*%\s+availab/i,
  /\bbenchmark/i,
  /\bpenetration test|\bsecurity audit\b|\bthird[- ]party (audit|assessment|testing|review)\b/i,
  /\b(load|stress) test/i,
  /\bconcurrent users\b/i,
];
const needsMeasurement = (description = "") => MEASURED_TARGET.some((re) => re.test(String(description)));

const lowerText = (file) => file.rows.map(([, t]) => t).join("\n").toLowerCase();

/**
 * @param {Array<{path,rows,test}>} files
 * @param {{functional_requirements?: any[], non_functional_requirements?: any[]}} requirements
 * @returns {{ hints: Record<string, Array<{path:string, score:number, lines:Array<[number,string]>}>>, priority: Map<string, number> }}
 */
const evidenceHints = (files, requirements, { perRequirement = 3, linesPerFile = 3 } = {}) => {
  const all = [...(requirements.functional_requirements || []), ...(requirements.non_functional_requirements || [])];
  const candidates = files.filter((f) => !f.test);
  const texts = new Map(candidates.map((f) => [f.path, lowerText(f)]));
  const N = candidates.length || 1;

  const dfCache = new Map();
  const df = (term) => {
    if (!dfCache.has(term)) dfCache.set(term, candidates.filter((f) => texts.get(f.path).includes(term)).length);
    return dfCache.get(term);
  };
  const idf = (term) => Math.log((N + 1) / (df(term) + 0.5));

  const hints = {};
  const priority = new Map();
  for (const req of all) {
    const { words, phrases } = requirementTerms(req);
    // Terms found in most files ("image" in an image app) do not tell files apart.
    const useful = words.filter((w) => df(w) > 0 && df(w) / N <= 0.5);
    const scored = candidates
      .map((f) => {
        const text = texts.get(f.path);
        const matched = useful.filter((w) => text.includes(w));
        const phraseHits = phrases.filter((p) => text.includes(p));
        const score = matched.reduce((s, w) => s + idf(w), 0) + phraseHits.length * 4;
        return { f, matched, phraseHits, score };
      })
      .filter((x) => x.score >= 2.5 && (x.matched.length >= 2 || x.phraseHits.length))
      .sort((a, b) => b.score - a.score || a.f.path.localeCompare(b.f.path))
      .slice(0, perRequirement);

    hints[req.id] = scored.map(({ f, matched, phraseHits, score }, rank) => {
      priority.set(f.path, (priority.get(f.path) || 0) + (perRequirement - rank));
      const terms = [...phraseHits, ...matched.sort((a, b) => idf(b) - idf(a))];
      const lines = [];
      for (const term of terms) {
        const row = f.rows.find(([n, t]) => t.toLowerCase().includes(term) && !lines.some(([m]) => m === n));
        if (row) lines.push([row[0], row[1].trim().slice(0, 160)]);
        if (lines.length >= linesPerFile) break;
      }
      return { path: f.path, score: Math.round(score * 10) / 10, lines };
    });
  }
  return { hints, priority };
};

const formatHints = (hints) =>
  Object.entries(hints)
    .map(([id, list]) =>
      list.length
        ? `${id}:\n${list.map((h) => `  ${h.path}\n${h.lines.map(([n, t]) => `    L${n}: ${t}`).join("\n")}`).join("\n")}`
        : `${id}: (the search found no code mentioning this requirement's key terms)`
    )
    .join("\n");

// ─── configuration files ───────────────────────────────────────────────
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "venv", ".venv", "__pycache__", "coverage", ".next", "vendor"]);
const CONFIG_NAME = /^(dockerfile(\..+)?|docker-compose[\w.-]*\.ya?ml|compose\.ya?ml|nginx[\w.-]*\.conf|[\w.-]+\.conf|caddyfile|procfile|vercel\.json|netlify\.toml|render\.ya?ml|fly\.toml|app\.ya?ml)$/i;
// Folders that hold data (images, datasets, model weights), never configuration.
const DATA_DIR = /^(datasets?|data|images?|img|assets|static|media|uploads?|models?|weights|checkpoints|results|logs|fixtures)$/i;
const MAX_CONFIG_FILES = 10;
const MAX_CONFIG_BYTES = 20000;

/**
 * Deployment/infrastructure files, in the same shape as source files (language "config").
 * Breadth-first, so shallow config files are found before the walk reaches big data folders.
 */
const readConfigFiles = (root) => {
  const found = [];
  const queue = [[root, 0]];
  let visited = 0;
  while (queue.length && found.length < MAX_CONFIG_FILES && visited < 20000) {
    const [dir, depth] = queue.shift();
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    visited += entries.length;
    for (const e of entries) {
      const full = path.join(dir, e.name);
      const rel = path.relative(root, full).split(path.sep).join("/");
      if (e.isDirectory()) {
        if (depth < 4 && !SKIP_DIRS.has(e.name) && !DATA_DIR.test(e.name)) queue.push([full, depth + 1]);
        continue;
      }
      if (!(CONFIG_NAME.test(e.name) || /^\.github\/workflows\/[^/]+\.ya?ml$/i.test(rel))) continue;
      let text = "";
      try {
        if (fs.statSync(full).size > MAX_CONFIG_BYTES) continue;
        text = fs.readFileSync(full, "utf8");
      } catch {
        continue;
      }
      const rows = text.split(/\r?\n/).map((t, i) => [i + 1, t.length > 300 ? `${t.slice(0, 300)}…` : t]);
      found.push({ path: rel, language: "config", lines: rows.length, rows, size: text.length, test: false, config: true });
      if (found.length >= MAX_CONFIG_FILES) break;
    }
  }
  return found.sort((a, b) => a.path.localeCompare(b.path));
};

module.exports = { evidenceHints, formatHints, requirementTerms, readConfigFiles, needsMeasurement };
