const { generateRequirements, detectDomain } = require("./aiService");
const { enrichRequirementsWithQuality } = require("./qualityService");
const { detectDuplicateGroups } = require("./duplicateService");
const { embedTexts, cosine } = require("./embeddings");
const { judgePairs } = require("./duplicateJudge");

// Cosine similarity of two requirement embeddings at which they are treated as the same requirement.
const SEMANTIC_THRESHOLD = parseFloat(process.env.DUPLICATE_SEMANTIC_THRESHOLD || "0.88"); // used only when the AI judge is down
const SHORTLIST_THRESHOLD = 0.72; // pairs this close are sent to the AI judge

const DOMAIN_ID_MAP = {
  healthcare: "healthcare",
  finance: "finance",
  ecommerce: "ecommerce",
  education: "education",
  technology: "technology",
  custom: "custom",
};

const normalizeDomainId = (value = "") =>
  String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const mapDetectedDomainToId = (detected = "") => {
  const n = normalizeDomainId(detected);
  if (n.includes("health")) return DOMAIN_ID_MAP.healthcare;
  if (n.includes("finance")) return DOMAIN_ID_MAP.finance;
  if (n.includes("education")) return DOMAIN_ID_MAP.education;
  if (n.includes("ecommerce") || n.includes("commerce") || n.includes("retail")) {
    return DOMAIN_ID_MAP.ecommerce;
  }
  if (n.includes("technology") || n.includes("saas") || n.includes("software")) {
    return DOMAIN_ID_MAP.technology;
  }
  return DOMAIN_ID_MAP.custom;
};

const confidenceToScore = (confidence = "low") => {
  const c = String(confidence || "").toLowerCase();
  if (c === "high") return 91;
  if (c === "medium") return 78;
  return 62;
};

const buildDuplicateMetadata = (requirements, sim, method = "wording") => {
  const functional = Array.isArray(requirements.functional_requirements)
    ? requirements.functional_requirements
    : [];
  const nonFunctional = Array.isArray(requirements.non_functional_requirements)
    ? requirements.non_functional_requirements
    : [];

  const combined = [...functional, ...nonFunctional];
  const groups = (sim ? detectDuplicateGroups(combined, 0.01, sim) : detectDuplicateGroups(combined, 0.7)).map((group, idx) => ({
    groupId: `dup-${idx + 1}`,
    items: group.map((item) => ({
      id: item.id,
      description: item.description,
      priority: item.priority,
      category: item.category,
      similarity: typeof item.similarity === "number" ? item.similarity : undefined,
    })),
  }));

  const duplicatesFound = groups.reduce((sum, g) => sum + g.items.length, 0);
  return { duplicatesFound, groups, method };
};

const PRIORITIES = new Set(["High", "Medium", "Low"]);

const normalizePriority = (value) => {
  const p = String(value || "").trim().toLowerCase();
  const label = p.charAt(0).toUpperCase() + p.slice(1);
  return PRIORITIES.has(label) ? label : "Medium";
};

/**
 * Keep only the fields a user can own. Derived fields (ambiguity, qualitySignals)
 * are recomputed by rescore(); client-only fields (prefixed "__") are dropped.
 */
const cleanRequirement = (req = {}) => {
  const out = {
    id: String(req.id || "").trim(),
    description: String(req.description || "").trim(),
    priority: normalizePriority(req.priority),
    category: String(req.category || "General").trim() || "General",
    subcategory: String(req.subcategory || req.category || "General").trim() || "General",
  };
  if (Array.isArray(req.mergedFrom) && req.mergedFrom.length > 0) {
    out.mergedFrom = req.mergedFrom.map(String);
  }
  return out;
};

/**
 * Re-run the deterministic quality + duplicate analysis on a set of requirements
 * and return the canonical stored shape (no functional/nonFunctional aliases).
 */
const rescore = ({ functional_requirements = [], non_functional_requirements = [], qualityReport } = {}) => {
  const enriched = enrichRequirementsWithQuality({
    functional_requirements: functional_requirements.map(cleanRequirement),
    non_functional_requirements: non_functional_requirements.map(cleanRequirement),
  });

  const result = {
    functional_requirements: enriched.functional_requirements,
    non_functional_requirements: enriched.non_functional_requirements,
    qualityScorecard: enriched.qualityScorecard,
  };
  if (qualityReport) result.qualityReport = qualityReport;
  result.duplicates = buildDuplicateMetadata(result);
  return result;
};

/**
 * Same as rescore, but duplicates are found by meaning. Embeddings shortlist the requirements
 * that are about the same thing, then the AI decides which pairs really say the same.
 * Falls back to embeddings alone (strict threshold), then to word matching, when a step is
 * unavailable (no key, quota, network).
 */
const rescoreSemantic = async (input) => {
  const result = rescore(input);
  const combined = [...result.functional_requirements, ...result.non_functional_requirements];
  const vectors = await embedTexts(combined.map((r) => r.description));
  if (!vectors) return result;

  const candidates = [];
  for (let i = 0; i < combined.length; i++) {
    for (let j = i + 1; j < combined.length; j++) {
      const s = cosine(vectors[i], vectors[j]);
      if (s >= SHORTLIST_THRESHOLD) candidates.push({ i, j, s });
    }
  }
  candidates.sort((x, y) => y.s - x.s);
  const shortlist = candidates.slice(0, 60);
  const verdicts = shortlist.length ? await judgePairs(shortlist.map((c) => ({ a: combined[c.i].description, b: combined[c.j].description }))) : [];
  const same = new Map(); // "i:j" → similarity
  shortlist.forEach((c, n) => {
    if (verdicts ? verdicts[n] : c.s >= SEMANTIC_THRESHOLD) same.set(`${c.i}:${c.j}`, c.s);
  });
  const method = verdicts ? "meaning" : "embeddings";
  const sim = (i, j) => same.get(`${i}:${j}`) ?? 0;
  result.duplicates = buildDuplicateMetadata(result, sim, method);
  return result;
};

/**
 * Full generation: optional domain auto-detection → LLM → quality + duplicates.
 * @param {string} text  extracted document text
 * @param {string} domain  domain id chosen by the user ("" to auto-detect)
 */
const generateFromText = async (text, domain = "") => {
  let effectiveDomain = typeof domain === "string" ? domain.trim() : "";
  let autoDetection = null;

  if (!effectiveDomain) {
    const detected = await detectDomain(text);
    const detectedDomainId = mapDetectedDomainToId(detected.detectedDomain);
    effectiveDomain = detectedDomainId === DOMAIN_ID_MAP.custom ? "" : detectedDomainId;
    autoDetection = {
      detectedDomainId,
      detectedDomainLabel: detected.detectedDomain,
      confidence: detected.confidence,
      confidenceScore: confidenceToScore(detected.confidence),
      reason: detected.reason,
    };
  }

  // "custom" is a UI placeholder meaning "no specific domain"; don't feed it to the prompt.
  const promptDomain = effectiveDomain === DOMAIN_ID_MAP.custom ? "" : effectiveDomain;
  const raw = await generateRequirements(text, { domain: promptDomain });

  return {
    domain: effectiveDomain || null,
    autoDetection,
    requirements: await rescoreSemantic(raw),
  };
};

module.exports = {
  rescoreSemantic,
  DOMAIN_ID_MAP,
  mapDetectedDomainToId,
  confidenceToScore,
  buildDuplicateMetadata,
  rescore,
  generateFromText,
};
