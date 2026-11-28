const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const DevelopmentSet = require("../../models/DevelopmentSet");
const github = require("../github");
const analysisClient = require("../analysisClient");
const { callJson } = require("../llm");
const schemas = require("./schemas");
const prompts = require("./prompts");
const { extractRoutes, compareEndpoints } = require("./routeExtractor");
const { checkTechnologies } = require("./techCheck");
const { evidenceHints, readConfigFiles, needsMeasurement } = require("./evidence");
const { getConfig } = require("../aiService");

/*
 * Phase 3 pipeline: repository + approved requirements + approved design → code review.
 *
 *   fetch     download the commit snapshot from GitHub (temporary folder)
 *   static    Python analysis service: Semgrep, ESLint, Pylint, Bandit, Radon
 *   codeMap   AI: requirement → files, design conformance
 *   review    AI: file-by-file review (batched), confirming or adding to tool findings
 *   summary   merge, dedupe, validate, score (code, no AI)
 * The snapshot is always deleted at the end.
 */

const STEPS = [
  { key: "fetch", label: "Download repository from GitHub" },
  { key: "static", label: "Static analysis (Semgrep, ESLint, Pylint, Bandit, Radon)" },
  { key: "codeMap", label: "Map requirements and design to code" },
  { key: "review", label: "AI code review" },
  { key: "summary", label: "Merge findings and score" },
];

const initialSteps = () => STEPS.map((s) => ({ key: s.key, label: s.label, status: "pending", error: "", detail: "", durationMs: 0 }));

const SEVERITY_RANK = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
const CODEMAP_BUDGET = 150000; // characters of source sent to the code-map step (~40k tokens)
// Small batches: with the whole repository in one call the model only skims and repeats tool findings.
const BATCH_BUDGET = 9000; // characters of source per review call
const MAX_BATCHES = 12;
const REVIEW_CONCURRENCY = 4;
// Bump when the code-map / review prompts change, so stored results are not reused across versions.
const CODEMAP_VERSION = 2;
const REVIEW_VERSION = 2;

// ─── source digest ─────────────────────────────────────────────────────
const KEY_LINE = /(require\(|^\s*import\s|export\s|module\.exports|router\.|app\.(get|post|put|patch|delete|use)|function\s|class\s|^\s*def\s|=>\s*\{|async\s)/;
const isTest = (p) => /(^|\/)(tests?|__tests__|spec)\//i.test(p) || /\.(test|spec)\.[jt]sx?$/i.test(p) || /(^|\/)test_.*\.py$/i.test(p);

const readSource = (root, inventory) =>
  (inventory?.files || [])
    .map((f) => {
      let text = "";
      try {
        text = fs.readFileSync(path.join(root, f.path), "utf8");
      } catch {
        return null;
      }
      const rows = text.split(/\r?\n/).map((t, i) => [i + 1, t.length > 300 ? `${t.slice(0, 300)}…` : t]);
      return { path: f.path, language: f.language, lines: rows.length, rows, size: text.length, test: isTest(f.path) };
    })
    .filter(Boolean);

const rowsSize = (rows) => rows.reduce((s, [, t]) => s + t.length + 7, 0);
const outline = (file) => {
  const rows = file.rows.filter(([n, t]) => n <= 12 || KEY_LINE.test(t));
  return { ...file, rows, truncated: true };
};

/**
 * Fit the whole repository into the code-map budget: full files first, outlines for the rest.
 * `priority` (path -> weight) puts the files that match the requirements first, so the files that
 * decide a requirement are seen in full rather than as outlines.
 */
const codeMapDigest = (files, priority = null, budget = CODEMAP_BUDGET) => {
  const weight = (f) => (priority ? priority.get(f.path) || 0 : 0);
  const ordered = [...files].sort((a, b) => Number(a.test) - Number(b.test) || weight(b) - weight(a) || a.size - b.size);
  // 1. Every file as an outline (dropping the least relevant if even outlines do not fit),
  // 2. then upgrade files to full text, most relevant (then smallest) first, while the budget allows.
  const items = ordered.map((f) => {
    const o = outline(f);
    return { f, o, outlineSize: rowsSize(o.rows), fullSize: rowsSize(f.rows), full: false };
  });
  let used = items.reduce((s, it) => s + it.outlineSize, 0);
  while (used > budget && items.length) used -= items.pop().outlineSize;
  for (const it of items) {
    const extra = it.fullSize - it.outlineSize;
    if (used + extra <= budget) {
      it.full = true;
      used += extra;
    }
  }
  return items
    .map((it) => (it.full ? { ...it.f, truncated: false } : it.o))
    .sort((a, b) => a.path.localeCompare(b.path));
};

/** Group non-test files into review batches, most suspicious files first. */
const reviewBatches = (files, toolFindings, requirementMap) => {
  const hits = new Map();
  toolFindings.forEach((f) => hits.set(f.file, (hits.get(f.file) || 0) + 3));
  (requirementMap || []).forEach((r) => r.files.forEach((p) => hits.set(p, (hits.get(p) || 0) + 1)));
  const candidates = files
    .filter((f) => !f.test && f.lines > 3)
    .sort((a, b) => (hits.get(b.path) || 0) - (hits.get(a.path) || 0) || b.size - a.size);

  const batches = [];
  let current = [];
  let used = 0;
  for (const f of candidates) {
    let file = { ...f, truncated: false };
    let size = rowsSize(file.rows);
    if (size > BATCH_BUDGET) {
      file = { ...file, rows: file.rows.slice(0, 500), truncated: true };
      size = rowsSize(file.rows);
    }
    if (used + size > BATCH_BUDGET && current.length) {
      batches.push(current);
      current = [];
      used = 0;
    }
    current.push(file);
    used += size;
    if (batches.length >= MAX_BATCHES) break;
  }
  if (current.length && batches.length < MAX_BATCHES) batches.push(current);
  const reviewed = new Set(batches.flat().map((f) => f.path));
  return { batches, skipped: candidates.filter((f) => !reviewed.has(f.path)).map((f) => f.path) };
};

const pool = async (items, limit, worker) => {
  const results = new Array(items.length);
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await worker(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
};

// ─── normalisation ─────────────────────────────────────────────────────
const normalizeReqId = (raw) => {
  const m = String(raw || "").toUpperCase().replace(/\s+/g, "").match(/^(NFR|FR)-?(\d+)$/);
  return m ? `${m[1]}-${Number(m[2])}` : null;
};

const humanize = (rule = "") => {
  const s = String(rule).replace(/[-_]+/g, " ").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "Finding";
};

const snippetFrom = (file, line, context = 2) => {
  if (!file || !line) return "";
  return file.rows
    .filter(([n]) => n >= line - context && n <= line + context)
    .map(([n, t]) => `${String(n).padStart(4)} | ${t}`)
    .join("\n");
};

const resolvePath = (raw, byPath) => {
  const p = String(raw || "").replace(/\\/g, "/").replace(/^\.?\//, "");
  if (byPath.has(p)) return p;
  const lower = p.toLowerCase();
  for (const key of byPath.keys()) {
    if (key.toLowerCase() === lower || key.toLowerCase().endsWith(`/${lower}`)) return key;
  }
  return null;
};

// Linters have terse rule ids ("no-unused-vars"); their message is the better title.
const toolTitle = (f) =>
  ["eslint", "pylint"].includes(f.tool) && f.message && f.message.length <= 90 ? f.message : humanize(f.ruleId);

const fromTool = (f) => ({
  id: f.id,
  source: "tool",
  tool: f.tool,
  ruleId: f.ruleId,
  severity: f.severity,
  category: f.category,
  file: f.file,
  line: f.line,
  endLine: f.endLine,
  title: toolTitle(f),
  message: f.message,
  explanation: "",
  suggestion: "",
  fix: null,
  cwe: f.cwe || "",
  snippet: f.snippet || "",
  requirementIds: f.requirementIds || [],
  state: "open",
  note: "",
});

/** Merge AI findings into tool findings (confirmations) or add them as new findings. */
const mergeFindings = (toolFindings, aiFindings, files, validIds, warnings) => {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const merged = toolFindings.map(fromTool);
  let dropped = 0;

  const accepted = [];
  for (const a of aiFindings) {
    const file = resolvePath(a.file, byPath);
    if (!file) {
      dropped += 1;
      continue;
    }
    const maxLine = byPath.get(file).lines;
    const line = Math.min(Math.max(a.line || 0, 0), maxLine);
    const endLine = Math.min(Math.max(a.endLine || line, line), maxLine);
    const reqIds = [...new Set(a.requirementIds.map(normalizeReqId).filter((id) => id && validIds.has(id)))];
    accepted.push({ ...a, file, line, endLine, requirementIds: reqIds });
  }
  if (dropped) warnings.push(`${dropped} AI finding(s) referred to files that are not in the repository and were dropped.`);

  for (const a of accepted) {
    // Same problem as a tool finding: explicit confirmation; or the same line (the AI often files
    // a lint issue under a different category); or a nearby line in the same category.
    const match = merged.find(
      (m) =>
        m.source !== "ai" &&
        m.file === a.file &&
        ((a.confirmsTool && m.ruleId === a.confirmsTool && Math.abs(m.line - a.line) <= 5) ||
          Math.abs(m.line - a.line) <= 1 ||
          (Math.abs(m.line - a.line) <= 2 && m.category === a.category))
    );
    if (match) {
      Object.assign(match, {
        source: "both",
        title: a.title || match.title,
        explanation: a.explanation,
        suggestion: a.suggestion,
        fix: a.fix && a.fix.before && a.fix.after ? a.fix : match.fix,
        requirementIds: [...new Set([...match.requirementIds, ...a.requirementIds])],
        severity: SEVERITY_RANK[a.severity] < SEVERITY_RANK[match.severity] ? a.severity : match.severity,
      });
      continue;
    }
    // Same problem reported twice by the AI (overlapping batches or wording): keep the stronger one.
    const dup = merged.find((m) => m.source === "ai" && m.file === a.file && Math.abs(m.line - a.line) <= 2 && m.category === a.category);
    if (dup) {
      if (SEVERITY_RANK[a.severity] < SEVERITY_RANK[dup.severity]) dup.severity = a.severity;
      continue;
    }
    const hash = crypto.createHash("sha1").update(`${a.file}:${a.line}:${a.title}`).digest("hex").slice(0, 10);
    merged.push({
      id: `ai:${hash}`,
      source: "ai",
      tool: "ai-review",
      ruleId: a.category,
      severity: a.severity,
      category: a.category,
      file: a.file,
      line: a.line,
      endLine: a.endLine,
      title: a.title,
      message: a.title,
      explanation: a.explanation,
      suggestion: a.suggestion,
      fix: a.fix && a.fix.before && a.fix.after ? a.fix : null,
      cwe: "",
      snippet: snippetFrom(byPath.get(a.file), a.line),
      requirementIds: a.requirementIds,
      state: "open",
      note: "",
    });
  }

  return merged.sort(
    (x, y) => SEVERITY_RANK[x.severity] - SEVERITY_RANK[y.severity] || x.file.localeCompare(y.file) || x.line - y.line
  );
};

/** Requirement map with every approved requirement present and only real files referenced. */
const normalizeRequirementMap = (aiMap, requirements, files) => {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const all = [
    ...(requirements.functional_requirements || []).map((r) => ({ ...r, type: "Functional" })),
    ...(requirements.non_functional_requirements || []).map((r) => ({ ...r, type: "Non-Functional" })),
  ];
  const byId = new Map();
  (aiMap || []).forEach((r) => {
    const id = normalizeReqId(r.id);
    if (id) byId.set(id, r);
  });
  return all.map((req) => {
    const r = byId.get(req.id);
    let status = r ? r.status : "unknown";
    let gaps = r ? r.gaps : "";
    // A measurable target (rate, percentile, benchmark) is only met when a result is recorded.
    if (r && needsMeasurement(req.description) && !r.resultRecorded && status === "implemented") {
      status = "partial";
      const note = "The code has the mechanism, but no recorded measurement in the repository shows the target is met.";
      gaps = gaps ? `${gaps} ${note}` : note;
    }
    return {
      id: req.id,
      type: req.type,
      priority: req.priority,
      description: req.description,
      status,
      files: r ? [...new Set(r.files.map((p) => resolvePath(p, byPath)).filter(Boolean))] : [],
      evidence: r ? r.evidence : "Not assessed by the review.",
      gaps,
    };
  });
};

/**
 * Deterministic security finding: the design marks an endpoint as requiring authentication,
 * the route exists in the code, and no auth middleware protects it.
 */
const routeAuthFindings = (design, routes, files) => {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const { normalizePath } = require("./routeExtractor");
  const implemented = new Map((routes || []).map((r) => [`${r.method} ${normalizePath(r.path)}`, r]));
  return (design?.api?.endpoints || [])
    .filter((e) => e.auth)
    .map((e) => ({ e, r: implemented.get(`${String(e.method).toUpperCase()} ${normalizePath(e.path)}`) }))
    .filter(({ r }) => r && !r.auth)
    .map(({ e, r }) => ({
      id: `route-check:missing-auth:${r.file}:${r.line}`,
      tool: "route-check",
      ruleId: "route-missing-authentication",
      severity: "high",
      category: "security",
      file: r.file,
      line: r.line,
      endLine: r.line,
      message: `${r.method} ${r.path} has no authentication middleware, but the approved design requires authentication for this endpoint. Anyone can call it.`,
      cwe: "CWE-306: Missing Authentication for Critical Function",
      snippet: snippetFrom(byPath.get(r.file), r.line),
      requirementIds: e.covers || [],
    }));
};

// ─── code health ───────────────────────────────────────────────────────
/*
 * Code health 0-100 from the open findings, scaled by the size of the code:
 *   weighted = sum of severity weights (critical 10, high 5, medium 2, low 0.5)
 *   density  = weighted findings per 1,000 lines of non-test code (at least 1,000 lines assumed)
 *   health   = 100 x e^(-density / 33)   -> about 86 at density 5, 60 at 17, 40 at 30, 22 at 50
 * Any open critical finding caps health at 40, so it can never look healthy.
 * (The old "100 minus a fixed penalty per finding" hit 0 for almost every real project.)
 */
const HEALTH_WEIGHT = { critical: 10, high: 5, medium: 2, low: 0.5, info: 0 };
const HEALTH_SCALE = 33;
const CRITICAL_CAP = 40;
const round1 = (n) => Math.round(n * 10) / 10;

const codeHealth = (open, codeLines) => {
  const weighted = open.reduce((s, f) => s + (HEALTH_WEIGHT[f.severity] || 0), 0);
  const density = weighted / Math.max(1, (codeLines || 0) / 1000);
  let score = Math.round(100 * Math.exp(-density / HEALTH_SCALE));
  const cappedByCritical = open.some((f) => f.severity === "critical") && score > CRITICAL_CAP;
  if (cappedByCritical) score = CRITICAL_CAP;
  return { score, weighted: round1(weighted), codeLines: codeLines || 0, density: round1(density), cappedByCritical };
};

/** @param {{ codeLines?: number }} [opts] non-test lines of code, for the health density */
const summarize = (findings, requirementMap, designChecks, codeMap, opts = {}) => {
  const open = findings.filter((f) => f.state === "open");
  const bySeverity = Object.fromEntries(Object.keys(SEVERITY_RANK).map((s) => [s, open.filter((f) => f.severity === s).length]));
  const byCategory = {};
  open.forEach((f) => (byCategory[f.category] = (byCategory[f.category] || 0) + 1));
  const bySource = {
    tool: findings.filter((f) => f.source === "tool").length,
    ai: findings.filter((f) => f.source === "ai").length,
    both: findings.filter((f) => f.source === "both").length,
  };
  const req = {
    implemented: requirementMap.filter((r) => r.status === "implemented").length,
    partial: requirementMap.filter((r) => r.status === "partial").length,
    missing: requirementMap.filter((r) => r.status === "missing").length,
    unknown: requirementMap.filter((r) => r.status === "unknown").length,
    total: requirementMap.length,
  };
  const health = codeHealth(open, opts.codeLines);
  return {
    text: codeMap?.summary || "",
    relevance: codeMap?.relevance ?? null,
    totalFindings: findings.length,
    openFindings: open.length,
    bySeverity,
    byCategory,
    bySource,
    requirements: req,
    implementationPercent: req.total ? Math.round(((req.implemented + req.partial * 0.5) / req.total) * 100) : 0,
    designDeviations: designChecks.filter((d) => d.status !== "matches").length,
    healthScore: health.score,
    health,
  };
};

// ─── reuse for unchanged input ─────────────────────────────────────────
/**
 * Earlier analyses of the same commit against the same requirements and design versions.
 * Their AI outputs are reused, so analysing unchanged code twice gives the same result.
 */
const priorAnalyses = (doc) =>
  DevelopmentSet.find({
    project: doc.project,
    _id: { $ne: doc._id },
    "commit.sha": doc.commit.sha,
    requirementsVersion: doc.requirementsVersion,
    designVersion: doc.designVersion,
  })
    .sort({ createdAt: -1 })
    .limit(10)
    .select({ codeMap: 1, aiReview: 1, createdAt: 1 })
    .lean();

const when = (d) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// ─── runner ────────────────────────────────────────────────────────────
/**
 * @param {string} id DevelopmentSet id (draft, generation.status = running)
 * @param {{ projectName: string, requirements: object, design: object }} input
 */
const runDevelopmentAnalysis = async (id, input) => {
  const doc = await DevelopmentSet.findById(id);
  if (!doc) return;
  const steps = doc.generation.steps.map((s) => (s.toObject ? s.toObject() : s));
  const state = { warnings: [] };
  const step = (key) => steps.find((s) => s.key === key);

  let writeChain = Promise.resolve();
  const persist = (extra = {}) => {
    writeChain = writeChain.then(() =>
      DevelopmentSet.updateOne({ _id: id }, { $set: { "generation.steps": steps, ...extra } }).catch((e) =>
        console.error("[development] persist failed:", e.message)
      )
    );
    return writeChain;
  };

  const run = async (key, fn) => {
    const s = step(key);
    Object.assign(s, { status: "running", error: "" });
    await persist();
    const started = Date.now();
    try {
      const detail = await fn();
      Object.assign(s, { status: "done", detail: detail || "", durationMs: Date.now() - started });
      return true;
    } catch (e) {
      console.error(`[development] step ${key} failed:`, e.message);
      Object.assign(s, { status: "failed", error: e.message, durationMs: Date.now() - started });
      return false;
    } finally {
      await persist();
    }
  };
  const skip = (key, why) => Object.assign(step(key), { status: "skipped", error: why });

  const validIds = new Set([
    ...(input.requirements.functional_requirements || []).map((r) => r.id),
    ...(input.requirements.non_functional_requirements || []).map((r) => r.id),
  ]);

  let dir = null;
  let files = [];
  let analysis = null;
  let codeMap = null;
  let aiFindings = [];
  let routes = [];
  let mapFiles = []; // source + deployment config files, for the requirement map
  const cfg = getConfig();
  const analysisModel = cfg.geminiApiKey ? cfg.geminiAnalysisModel : undefined;
  const priors = await priorAnalyses(doc).catch(() => []);

  try {
    const fetched = await run("fetch", async () => {
      dir = await github.downloadSnapshot(doc.repository.owner, doc.repository.name, doc.commit.sha);
      return `Commit ${doc.commit.sha.slice(0, 7)}`;
    });

    if (fetched) {
      const analysed = await run("static", async () => {
        analysis = await analysisClient.analyze(dir);
        files = readSource(dir, analysis.inventory);
        const failedTools = analysis.toolRuns.filter((t) => t.status !== "ok");
        failedTools.forEach((t) => state.warnings.push(`${t.tool} did not run: ${t.error}`));
        analysis.toolRuns.filter((t) => t.note).forEach((t) => state.warnings.push(`${t.tool}: ${t.note}`));
        await persist({ inventory: analysis.inventory, toolRuns: analysis.toolRuns });
        return `${analysis.inventory.totalFiles} files, ${analysis.findings.length} tool findings`;
      });

      if (analysed && files.length) {
        routes = extractRoutes(files).routes;
        await persist({ routes });
      }
      if (analysed && files.length === 0) {
        state.warnings.push("No JavaScript, TypeScript or Python source files were found in this repository.");
      }

      if (analysed && files.length) {
        await run("codeMap", async () => {
          mapFiles = [...files, ...(dir ? readConfigFiles(dir) : [])];
          const reusable = priors.find(
            (p) => p.codeMap?.version === CODEMAP_VERSION && p.codeMap.complete && p.codeMap.pinned === (analysisModel || null) && p.codeMap.result
          );
          if (reusable) {
            codeMap = reusable.codeMap.result;
            await persist({ codeMap: { ...reusable.codeMap, reusedFrom: String(reusable._id) } });
            return `Same commit, requirements and design as the analysis of ${when(reusable.createdAt)}: its requirement map was reused (relevance ${Math.round(codeMap.relevance)}%)`;
          }
          const { hints, priority } = evidenceHints(mapFiles, input.requirements);
          const digest = codeMapDigest(mapFiles, priority);
          if (digest.some((f) => f.truncated) || digest.length < mapFiles.length) {
            state.warnings.push(
              `Repository is large: the requirement map saw ${digest.filter((f) => !f.truncated).length} full files (those matching the requirements first) and outlines of the rest.`
            );
          }
          const meta = {};
          codeMap = await callJson({
            ...prompts.codeMapPrompt({
              projectName: input.projectName,
              requirements: input.requirements,
              design: input.design,
              files: digest,
              fileList: mapFiles.map((f) => f.path),
              routes,
              hints,
            }),
            schema: schemas.codeMapStep,
            label: "codeMap",
            maxTokens: 6000,
            temperature: 0,
            model: analysisModel,
            meta,
          });
          if (analysisModel && meta.model && !String(meta.model).includes(analysisModel)) {
            state.warnings.push(
              `The requirement map was produced by ${meta.model} because ${analysisModel} was unavailable, so its scores may differ from other runs.`
            );
          }
          await persist({
            codeMap: { version: CODEMAP_VERSION, pinned: analysisModel || null, model: meta.model || "", complete: true, result: codeMap, reusedFrom: null },
          });
          return `relevance ${Math.round(codeMap.relevance)}% (${meta.model || "AI"})`;
        });

        await run("review", async () => {
          const reusable = priors.find(
            (p) => p.aiReview?.version === REVIEW_VERSION && p.aiReview.complete && p.aiReview.pinned === (analysisModel || null)
          );
          if (reusable) {
            aiFindings = reusable.aiReview.findings || [];
            await persist({ aiReview: { ...reusable.aiReview, reusedFrom: String(reusable._id) } });
            return `Same commit, requirements and design as the analysis of ${when(reusable.createdAt)}: its ${aiFindings.length} AI findings were reused`;
          }
          const reqMapForRanking = codeMap ? normalizeRequirementMap(codeMap.requirements, input.requirements, mapFiles) : [];
          const models = new Set();
          const { batches, skipped } = reviewBatches(files, analysis.findings, reqMapForRanking);
          if (skipped.length) state.warnings.push(`AI review skipped ${skipped.length} file(s) to stay within limits.`);
          let failedBatches = 0;
          const results = await pool(batches, REVIEW_CONCURRENCY, async (batch, i) => {
            const paths = new Set(batch.map((f) => f.path));
            const meta = {};
            try {
              const out = await callJson({
                ...prompts.reviewPrompt({
                  projectName: input.projectName,
                  requirements: input.requirements,
                  design: input.design,
                  files: batch,
                  toolFindings: analysis.findings.filter((f) => paths.has(f.file)),
                  routes,
                }),
                schema: schemas.reviewStep,
                label: `review-${i + 1}`,
                maxTokens: 6000,
                temperature: 0,
                model: analysisModel,
                meta,
              });
              if (meta.model) models.add(meta.model);
              return out.findings;
            } catch (e) {
              failedBatches += 1;
              state.warnings.push(`AI review of ${[...paths].join(", ")} failed: ${e.message}`);
              return [];
            }
          });
          aiFindings = results.flat();
          if (failedBatches === batches.length && batches.length) throw new Error("Every review batch failed.");
          await persist({
            aiReview: {
              version: REVIEW_VERSION,
              pinned: analysisModel || null,
              models: [...models],
              complete: failedBatches === 0, // skipped files are the same for the same commit
              findings: aiFindings,
              reusedFrom: null,
            },
          });
          return `${batches.length} batch(es), ${aiFindings.length} AI findings`;
        });
      } else if (!analysed) {
        skip("codeMap", "Static analysis did not complete.");
        skip("review", "Static analysis did not complete.");
      } else {
        skip("codeMap", "No source files.");
        skip("review", "No source files.");
      }
    } else {
      ["static", "codeMap", "review"].forEach((k) => skip(k, "Repository download failed."));
    }

    await run("summary", async () => {
      const toolFindings = [...(analysis?.findings || []), ...routeAuthFindings(input.design, routes, files)];
      const findings = mergeFindings(toolFindings, aiFindings, files, validIds, state.warnings);
      const known = mapFiles.length ? mapFiles : files;
      const requirementMap = codeMap ? normalizeRequirementMap(codeMap.requirements, input.requirements, known) : [];
      const byPath = new Map(known.map((f) => [f.path, f]));
      let designChecks = (codeMap?.designChecks || []).map((d) => ({
        ...d,
        files: [...new Set(d.files.map((p) => resolvePath(p, byPath)).filter(Boolean))],
        verified: false,
      }));
      // Endpoints are checked by reading the routes from the code, not by the AI.
      const designedEndpoints = input.design?.api?.endpoints || [];
      if (routes.length && designedEndpoints.length) {
        designChecks = [...designChecks.filter((d) => d.kind !== "endpoint"), ...compareEndpoints(designedEndpoints, routes)];
      }
      // Libraries named in the design are checked against the declared dependencies.
      if (dir) {
        const techChecks = checkTechnologies(input.design, dir);
        if (techChecks.length) designChecks = [...designChecks.filter((d) => d.kind !== "technology"), ...techChecks];
      }
      if (codeMap && codeMap.relevance < 40) {
        state.warnings.push(
          `This repository does not seem to implement the approved requirements (relevance ${Math.round(codeMap.relevance)}%). Check that the right repository is connected.`
        );
      }
      const codeLines = files.filter((f) => !f.test).reduce((s, f) => s + (f.lines || 0), 0);
      const summary = summarize(findings, requirementMap, designChecks, codeMap, { codeLines });
      await persist({ findings, requirementMap, designChecks, summary });
      return `${findings.length} findings, health ${summary.healthScore}`;
    });
  } finally {
    if (dir) {
      try {
        github.removeSnapshot(dir);
      } catch (e) {
        console.error("[development] could not remove snapshot:", e.message);
      }
    }
  }

  await writeChain;
  const failed = steps.filter((s) => s.status === "failed" || s.status === "skipped");
  const fresh = await DevelopmentSet.findById(id);
  if (!fresh) return;
  fresh.generation.steps = steps;
  fresh.generation.status = failed.length === 0 ? "completed" : step("summary").status === "done" && step("static").status === "done" ? "partial" : "failed";
  fresh.generation.finishedAt = new Date();
  fresh.warnings = state.warnings;
  fresh.markModified("generation");
  await fresh.save();
  console.log(`[development] ${id} finished: ${fresh.generation.status}`);
};

module.exports = {
  STEPS,
  initialSteps,
  runDevelopmentAnalysis,
  summarize,
  // exported for tests
  codeHealth,
  mergeFindings,
  normalizeRequirementMap,
  codeMapDigest,
  reviewBatches,
  humanize,
};
