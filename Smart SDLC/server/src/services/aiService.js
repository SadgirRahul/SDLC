const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");

const stripWrappingQuotes = (value = "") =>
  value.replace(/^"(.*)"$/s, "$1").replace(/^'(.*)'$/s, "$1");

const sanitizeToken = (value = "") => String(value).replace(/[^A-Za-z0-9._-]/g, "");

const getConfig = () => {
  // Read server/.env directly to avoid stale/overridden machine-level env vars.
  const envPath = path.resolve(__dirname, "../../.env");
  let fileEnv = {};
  try {
    const raw = fs.readFileSync(envPath, "utf8");
    fileEnv = dotenv.parse(raw);
  } catch {
    fileEnv = {};
  }

  const pick = (key, fallback = "") =>
    fileEnv[key] !== undefined ? fileEnv[key] : (process.env[key] ?? fallback);

  const openrouterApiUrl =
    pick("OPENROUTER_API_URL", "https://openrouter.ai/api/v1/chat/completions").trim();
  const openrouterApiKey = sanitizeToken(
    stripWrappingQuotes(String(pick("OPENROUTER_API_KEY", "")).trim())
  );
  const openrouterModel = String(pick("OPENROUTER_MODEL", "")).trim();
  const openrouterFallbackModels = String(pick("OPENROUTER_FALLBACK_MODELS", ""))
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  const openrouterSiteUrl = String(pick("OPENROUTER_SITE_URL", "")).trim();
  const openrouterSiteName = String(
    pick("OPENROUTER_SITE_NAME", "AI Requirements Generator")
  ).trim();

  // Gemini (Google AI Studio, free tier) is tried first when a key is set; OpenRouter is the backup.
  const geminiApiKey = sanitizeToken(stripWrappingQuotes(String(pick("GEMINI_API_KEY", "")).trim()));
  const geminiApiUrl = String(
    pick("GEMINI_API_URL", "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions")
  ).trim();
  const geminiModel = String(pick("GEMINI_MODEL", "gemini-3.5-flash")).trim();
  const geminiFallbackModels = String(pick("GEMINI_FALLBACK_MODELS", "gemini-3.5-flash-lite"))
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  const geminiTimeoutMs = parseInt(String(pick("GEMINI_TIMEOUT_MS", "90000")));
  // One fixed model for the Development code review, so scores are comparable between runs.
  // Flash-Lite: the free model with enough daily quota for the ~13 calls one analysis makes.
  const geminiAnalysisModel = String(pick("GEMINI_ANALYSIS_MODEL", "gemini-3.5-flash-lite")).trim();

  const requestTimeoutMs = parseInt(String(pick("AI_REQUEST_TIMEOUT_MS", "60000")));
  const maxTextLength = parseInt(String(pick("AI_MAX_TEXT_LENGTH", "30000")));
  const temperature = parseFloat(String(pick("AI_TEMPERATURE", "0.2")));

  return {
    openrouterApiUrl,
    openrouterApiKey,
    openrouterModel,
    openrouterFallbackModels,
    openrouterSiteUrl,
    openrouterSiteName,
    geminiApiKey,
    geminiApiUrl,
    geminiModel,
    geminiFallbackModels,
    geminiTimeoutMs,
    geminiAnalysisModel,
    requestTimeoutMs,
    maxTextLength,
    temperature,
  };
};

/**
 * Validates that all required environment variables are set.
 */
const validateConfig = (cfg) => {
  if (cfg.geminiApiKey && cfg.geminiModel) return;
  if (!cfg.openrouterApiKey) {
    throw new Error("No AI provider configured: set GEMINI_API_KEY or OPENROUTER_API_KEY in server/.env");
  }
  if (!cfg.openrouterModel) {
    throw new Error("OPENROUTER_MODEL is not set in environment variables");
  }
};

/**
 * Builds the system prompt for requirements extraction.
 * @param {string} text
 * @param {{ domain?: string }} [options]
 */
const buildPrompt = (text, options = {}) => {
  const { domain } = options;
  const cfg = getConfig();
  // Truncate text if too long to avoid token limits
  const truncated =
    text.length > cfg.maxTextLength ? text.slice(0, cfg.maxTextLength) + "\n...[truncated]" : text;
  const domainValue = typeof domain === "string" && domain.trim().length > 0 ? domain.trim() : "unspecified";

  return {
    system: `You are a senior software requirements analyst with 15 years of experience 
writing IEEE-standard software requirement specifications.

Given a raw project description, extract and generate structured software 
requirements with these strict rules:

CLASSIFICATION RULES:
- Functional Requirements = WHAT the system does (features, user actions, 
  system behaviors)
- Non-Functional Requirements = HOW the system performs (speed, security, 
  availability, usability, scalability)
- NEVER classify security, validation, performance, or availability as 
  functional requirements
- If the input mentions "data security" or "protect information" → always 
  NFR under Security category
- If the input mentions "validate input" or "error messages" → always NFR 
  under Data Validation category
- If the input mentions "load quickly" or "respond fast" → always NFR under 
  Performance with a specific measurable threshold

DESCRIPTION RULES — every requirement description must:
- Be specific and testable, never vague
- Replace vague words with measurable values:
  "fast" → "within 2 seconds"
  "many users" → "minimum 500 concurrent users"  
  "available 24/7" → "99.9% uptime per calendar month"
  "secure" → specific encryption standard (TLS 1.2, bcrypt 12 rounds)
  "easy to use" → "WCAG 2.1 AA compliant"
- Start with the subject: the system, or a user role from this project (e.g. The system / The customer / The admin)
- Include a measurable success condition at the end

CATEGORY RULES for Functional:
- Name each category after a feature area of THIS project, in 1-3 words from its own domain
  (a shop: Catalog, Cart, Checkout; a clinic: Appointments, Patient Records)
- Use common names such as Authentication, User Management, Search, Notifications or Reporting
  only where they fit
- Choose the most specific category that fits, and give related requirements the same category

CATEGORY RULES for Non-Functional:
- Performance, Security, Availability, Usability, Scalability, 
  Data Validation, Maintainability, Reliability
- Never use generic category names

Derive category and subcategory names from the actual input 
content — do not use fixed/hardcoded names. Two different documents 
should produce different category structures.

PRIORITY RULES:
- HIGH = system cannot launch without this feature
- MEDIUM = important but can be deferred to v1.1
- LOW = nice to have, does not affect core functionality

QUANTITY:
- Cover everything the description asks for or clearly implies; do not stop at a fixed count.
  Typical range: 15-40 functional and 8-20 non-functional requirements for a full document,
  fewer only if the description is genuinely short. Never exceed 40 functional and 20
  non-functional: merge closely related items instead.
- One requirement per distinct capability or constraint: split "and" statements that bundle
  separate behaviours, so each can be tested on its own
- Every non-functional category the description touches must appear (performance, security,
  availability, usability, reliability, maintainability, compatibility, data protection...)
- Do not pad: never invent features the description does not support, and do not repeat the
  same idea twice with different wording

Domain context provided: ${domainValue}

Return ONLY valid JSON, no markdown, no explanation:
{
  "functional": [
    { 
      "id": "FR-1", 
      "description": "...", 
      "priority": "HIGH|MEDIUM|LOW", 
      "category": "...",
      "subcategory": "..."
    }
  ],
  "nonFunctional": [
    { 
      "id": "NFR-1", 
      "description": "...", 
      "priority": "HIGH|MEDIUM|LOW", 
      "category": "...",
      "subcategory": "..."
    }
  ]
}`,

    user: `Analyze the following project description and return JSON only.

Project description:
${truncated}`,
  };
};

/**
 * Parses the AI response and ensures it matches the expected schema.
 */
const parseAIResponse = (content) => {
  let parsed;

  try {
    // Strip markdown code blocks if present
    const cleaned = content.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error("AI returned invalid JSON. Please try again.");
  }

  const normalizePriorityLabel = (value) => {
    const p = String(value || "").trim().toUpperCase();
    if (p === "HIGH") return "High";
    if (p === "MEDIUM") return "Medium";
    if (p === "LOW") return "Low";
    return "Medium";
  };

  const normalizeReq = (r = {}, fallbackId) => ({
    id: String(r.id || fallbackId || "").trim(),
    description: String(r.description || "").trim(),
    priority: normalizePriorityLabel(r.priority),
    category: String(r.category || "General").trim() || "General",
    subcategory:
      String(r.subcategory || r.category || "General").trim() ||
      String(r.category || "General").trim() ||
      "General",
  });

  // Accept both old and new JSON shapes from the model.
  const functionalRaw = Array.isArray(parsed.functional_requirements)
    ? parsed.functional_requirements
    : Array.isArray(parsed.functional)
      ? parsed.functional
      : [];
  const nonFunctionalRaw = Array.isArray(parsed.non_functional_requirements)
    ? parsed.non_functional_requirements
    : Array.isArray(parsed.nonFunctional)
      ? parsed.nonFunctional
      : [];

  const functional = functionalRaw.map((r, i) => normalizeReq(r, `FR-${i + 1}`));
  const nonFunctional = nonFunctionalRaw.map((r, i) => normalizeReq(r, `NFR-${i + 1}`));

  const before = {
    functional_requirements: functional.map((r) => ({ ...r })),
    non_functional_requirements: nonFunctional.map((r) => ({ ...r })),
  };

  const hasAny = (text, patterns) => patterns.some((re) => re.test(text));
  const hasTimeValue = (text) =>
    /\b\d+(\.\d+)?\s*(ms|millisecond|milliseconds|s|sec|secs|second|seconds|min|mins|minute|minutes)\b/i.test(
      text
    );
  const hasNumber = (text) => /\b\d+\b/.test(text);
  const hasPercent = (text) => /\b\d+(\.\d+)?\s*%\b/.test(text);
  const hasSecurityStandard = (text) =>
    /\b(tls\s*1\.[0-3]|ssl|bcrypt|aes-?\d*|sha-?\d*|argon2|scrypt|oauth|jwt|saml|mfa|2fa)\b/i.test(
      text
    );

  const descriptionPat = {
    security: [/\bencrypt\b/i, /\bhash\b/i, /\btls\b/i, /\bbcrypt\b/i, /\bpassword storage\b/i],
    performance: [/\bresponse time\b/i, /\bload time\b/i, /\bconcurrent users?\b/i],
    availability: [/\buptime\b/i],
  };

  const categoryNorm = (v) => String(v || "").trim().toLowerCase();
  const functionalOut = [];
  const nonFunctionalOut = [...nonFunctional];
  let movedCount = 0;

  functional.forEach((req) => {
    const desc = String(req.description || "");
    const c = categoryNorm(req.category);

    const isSecurity =
      c === "security" || hasAny(desc, descriptionPat.security);
    const isPerformance =
      c === "performance" || hasAny(desc, descriptionPat.performance);
    const isDataValidation = c === "data validation";
    const isAvailability = c === "availability" || hasAny(desc, descriptionPat.availability);

    if (isSecurity) {
      nonFunctionalOut.push({ ...req, category: "Security" });
      movedCount++;
      return;
    }
    if (isPerformance) {
      nonFunctionalOut.push({ ...req, category: "Performance" });
      movedCount++;
      return;
    }
    if (isDataValidation) {
      nonFunctionalOut.push({ ...req, category: "Data Validation" });
      movedCount++;
      return;
    }
    if (isAvailability) {
      nonFunctionalOut.push({ ...req, category: "Availability" });
      movedCount++;
      return;
    }
    functionalOut.push(req);
  });

  const autoFixVagueness = (req) => {
    const desc = String(req.description || "");
    const append = [];

    if (/\bquickly\b/i.test(desc) && !hasTimeValue(desc)) {
      append.push("(target: within 2 seconds)");
    }
    if (/\bmultiple users\b/i.test(desc) && !hasNumber(desc)) {
      append.push("(minimum: 500 concurrent users)");
    }
    if (/\b24\/7\b/i.test(desc) && !hasPercent(desc)) {
      append.push("(target: 99.9% monthly uptime)");
    }
    if (/\b(secure|safely)\b/i.test(desc) && !hasSecurityStandard(desc)) {
      append.push("(using TLS 1.2+ and bcrypt)");
    }

    if (append.length === 0) return req;
    return { ...req, description: `${desc} ${append.join(" ")}`.trim() };
  };

  const finalFunctional = functionalOut.map(autoFixVagueness).map((r, i) => ({
    ...r,
    id: `FR-${i + 1}`,
  }));
  const finalNonFunctional = nonFunctionalOut.map(autoFixVagueness).map((r, i) => ({
    ...r,
    id: `NFR-${i + 1}`,
  }));

  const measurablePatterns = [
    /\b\d+(\.\d+)?\s*(ms|millisecond|milliseconds|s|sec|secs|second|seconds|min|mins|minute|minutes)\b/i,
    /\b\d+(\.\d+)?\s*%\b/,
    /\b\d+\s*concurrent users?\b/i,
    /\b(tls\s*1\.[0-3]|bcrypt|aes-?\d*|sha-?\d*|wcag\s*2\.1\s*aa)\b/i,
  ];
  const isMeasurable = (desc = "") => measurablePatterns.some((re) => re.test(String(desc)));

  const combinedFinal = [...finalFunctional, ...finalNonFunctional];
  const qualityReport = {
    totalGenerated: combinedFinal.length,
    autoCorrections: movedCount,
    measurableCount: combinedFinal.filter((r) => isMeasurable(r.description)).length,
    correctlyClassified: Math.max(0, combinedFinal.length - movedCount),
  };

  const after = {
    functional_requirements: finalFunctional,
    non_functional_requirements: finalNonFunctional,
    functional: finalFunctional,
    nonFunctional: finalNonFunctional,
    qualityReport,
  };

  console.log("[aiService] Requirements BEFORE correction:", JSON.stringify(before, null, 2));
  console.log("[aiService] Requirements AFTER correction:", JSON.stringify(after, null, 2));

  return after;
};

/**
 * Sends extracted document text to the LLM (Gemini, then OpenRouter) and returns structured requirements.
 * @param {string} text - Extracted plain text from the uploaded document
 * @param {{ domain?: string }} [options]
 * @returns {Promise<{functional_requirements: Array, non_functional_requirements: Array}>}
 */
const generateRequirements = async (text, options = {}) => {
  const cfg = getConfig();
  validateConfig(cfg);

  const { system, user } = buildPrompt(text, options);

  console.log(`[aiService] Text length: ${text.length} chars (max: ${cfg.maxTextLength})`);

  // Lazy require: llm.js itself requires this module for getConfig.
  const { postChat } = require("./llm");
  const started = Date.now();
  const messages = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
  // Pinned to the main Gemini model: it gets the longer timeout a 40-requirement answer needs.
  const opts = { temperature: cfg.temperature, maxTokens: 16000, timeoutMs: Math.max(cfg.requestTimeoutMs, 180000), model: cfg.geminiModel };
  let { content, model } = await postChat(cfg, messages, opts);
  console.log(`[aiService] Requirements generated in ${Date.now() - started}ms (${model})`);

  let requirements = parseAIResponse(content);

  // Some models skip one of the two lists. A specification needs both, so ask once more.
  if (!requirements.functional_requirements.length || !requirements.non_functional_requirements.length) {
    const missing = requirements.functional_requirements.length ? "non_functional_requirements" : "functional_requirements";
    console.warn(`[aiService] ${missing} came back empty; asking again`);
    messages.push(
      { role: "assistant", content: String(content).slice(0, 12000) },
      { role: "user", content: `The "${missing}" list is empty. Add it now: every performance, security, availability, usability, reliability and compatibility need in the description or clearly implied by it. Return the complete JSON again, with both lists.` }
    );
    ({ content, model } = await postChat(cfg, messages, opts));
    requirements = parseAIResponse(content);
    console.log(`[aiService] Second answer from ${model}`);
  }

  return requirements;
};

/**
 * Lightweight domain detection pre-check from extracted text.
 * @param {string} text
 * @returns {Promise<{detectedDomain:string,confidence:string,reason:string}>}
 */
const detectDomain = async (text = "") => {
  const cfg = getConfig();
  validateConfig(cfg);
  const sample = String(text || "").slice(0, 500);

  const prompt = `Analyze the following text and identify what software/business domain 
it belongs to. Reply with ONLY a JSON object, no explanation:
{
  "detectedDomain": "Finance|Healthcare|Education|E-Commerce|Technology|Other",
  "confidence": "high|medium|low",
  "reason": "one sentence explanation"
}

Text: ${sample}`;

  const { postChat } = require("./llm");
  let content = "";
  try {
    ({ content } = await postChat(cfg, [{ role: "user", content: prompt }], {
      temperature: 0,
      maxTokens: 400,
      timeoutMs: 30000,
      quick: true,
    }));
  } catch (err) {
    throw new Error(`AI domain-check failed: ${err.message}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(String(content).replace(/```json\n?/g, "").replace(/```\n?/g, "").trim());
  } catch {
    parsed = {};
  }

  const confidence = String(parsed?.confidence || "low").toLowerCase();
  return {
    detectedDomain: String(parsed?.detectedDomain || "Other").trim() || "Other",
    confidence: confidence === "high" || confidence === "medium" || confidence === "low" ? confidence : "low",
    reason: String(parsed?.reason || "Unable to confidently detect domain from text.").trim(),
  };
};

module.exports = { generateRequirements, detectDomain, getConfig };
