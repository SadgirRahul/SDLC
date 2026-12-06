const axios = require("axios");
const { getConfig } = require("./aiService");

/**
 * Shared LLM access for every SDLC phase.
 *
 * callJson() sends a system + user prompt, expects a JSON object back, validates it
 * against a zod schema and, if parsing or validation fails, retries once with the
 * error fed back to the model. Providers: Gemini first (when GEMINI_API_KEY is set), then
 * OpenRouter. Upstream errors start with the provider name, so callers can map them to 503.
 */

const stripFences = (text = "") =>
  String(text)
    .replace(/```json\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();

/** Parse the first complete JSON object in a model reply (tolerates leading/trailing chatter). */
const parseJsonObject = (text) => {
  const cleaned = stripFences(text);
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error("Response was not valid JSON");
  }
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Free models are often "busy" (429) or briefly unavailable (5xx): wait and try again.
const RETRY_DELAYS_MS = [5000, 15000, 30000];
const RETRYABLE = [408, 429, 500, 502, 503, 504];
const PROVIDER_NAME = { gemini: "Gemini", openrouter: "OpenRouter" };

// Models whose daily free quota is used up, skipped until the quota resets: "provider:model" → epoch ms.
const exhausted = new Map();
const isExhausted = (e) => (exhausted.get(`${e.provider}:${e.model}`) || 0) > Date.now();

/**
 * Ordered list of { provider, model } to try: Gemini models first (fast, free tier with
 * per-minute and per-day limits), then the OpenRouter models as an automatic backup.
 * `prefer` (a Gemini model name) is moved to the front, so a step can always be judged by the
 * same model. Models whose daily quota is used up go last.
 */
const buildChain = (cfg, prefer) => {
  const chain = [];
  const add = (provider, model) => {
    if (model && !chain.some((e) => e.provider === provider && e.model === model)) chain.push({ provider, model });
  };
  if (cfg.geminiApiKey) {
    add("gemini", prefer);
    [cfg.geminiModel, ...(cfg.geminiFallbackModels || [])].forEach((m) => add("gemini", m));
  }
  if (cfg.openrouterApiKey) {
    [cfg.openrouterModel, ...(cfg.openrouterFallbackModels || [])].forEach((m) => add("openrouter", m));
  }
  return [...chain.filter((e) => !isExhausted(e)), ...chain.filter(isExhausted)];
};

/** Gemini 429 details: per-day quota (switch model until reset) vs per-minute (wait briefly). */
const quotaInfo = (data) => {
  const details = data?.error?.details || [];
  const violations = details.flatMap((d) => d.violations || []);
  const perDay = violations.some((v) => /PerDay/i.test(v.quotaId || ""));
  const delay = details.map((d) => d.retryDelay).find(Boolean);
  const retryDelayMs = delay ? Math.round(parseFloat(delay) * 1000) : null;
  return { perDay, retryDelayMs };
};

const buildRequest = (cfg, entry, messages, { temperature, maxTokens, jsonMode }) => {
  if (entry.provider === "gemini") {
    return {
      url: cfg.geminiApiUrl,
      headers: { Authorization: `Bearer ${cfg.geminiApiKey}`, "Content-Type": "application/json" },
      body: {
        model: entry.model,
        messages,
        temperature,
        // Gemini counts its "thinking" in the output budget; output is free on this tier.
        max_tokens: Math.max(maxTokens, 8192),
        // Without this Gemini 3.x thinks for 10-15s even on small prompts.
        reasoning_effort: "low",
        ...(jsonMode && { response_format: { type: "json_object" } }),
      },
    };
  }
  const fallbacks = (cfg.openrouterFallbackModels || []).filter((m) => m && m !== entry.model);
  return {
    url: cfg.openrouterApiUrl,
    headers: {
      Authorization: `Bearer ${cfg.openrouterApiKey}`,
      "Content-Type": "application/json",
      ...(cfg.openrouterSiteUrl && { "HTTP-Referer": cfg.openrouterSiteUrl }),
      ...(cfg.openrouterSiteName && { "X-Title": cfg.openrouterSiteName }),
    },
    body: {
      model: entry.model,
      // OpenRouter fallback routing: tried in order if the main model is unavailable.
      ...(fallbacks.length && { models: [entry.model, ...fallbacks] }),
      messages,
      temperature,
      max_tokens: maxTokens,
      // Reasoning models can spend the whole token budget "thinking" and return no answer.
      reasoning: { effort: "low" },
      ...(jsonMode && { response_format: { type: "json_object" } }),
    },
  };
};

/** One HTTP call. Throws Error with .status (HTTP code) for upstream errors. */
const postOnce = async (cfg, entry, messages, { temperature, maxTokens, timeoutMs, jsonMode }) => {
  const name = PROVIDER_NAME[entry.provider];
  const req = buildRequest(cfg, entry, messages, { temperature, maxTokens, jsonMode });
  try {
    const response = await axios.post(req.url, req.body, { timeout: timeoutMs, headers: req.headers });
    const choice = response.data?.choices?.[0];
    const content = choice?.message?.content;
    if (!content) {
      const usage = response.data?.usage || {};
      const why = `finish=${choice?.finish_reason || "?"}, model=${response.data?.model || entry.model}, tokens=${usage.completion_tokens ?? "?"}` +
        (usage.completion_tokens_details?.reasoning_tokens ? ` (reasoning ${usage.completion_tokens_details.reasoning_tokens})` : "");
      throw Object.assign(new Error(`${name} returned an empty response (${why})`), { status: 502, empty: true });
    }
    return { content, model: response.data?.model || entry.model };
  } catch (err) {
    if (err.response) {
      const data = Array.isArray(err.response.data) ? err.response.data[0] : err.response.data;
      const detail = String(data?.error?.message || err.response.statusText || "").slice(0, 300);
      const quota = err.response.status === 429 ? quotaInfo(data) : null;
      throw Object.assign(new Error(`${name} API error (${err.response.status}): ${detail}`), { status: err.response.status, quota });
    }
    if (err.code === "ECONNABORTED" || /timeout/i.test(err.message || "")) {
      throw Object.assign(new Error(`${name} request timed out after ${Math.round(timeoutMs / 1000)}s`), { status: 504 });
    }
    if (err.status) throw err;
    throw Object.assign(new Error(`Failed to connect to ${name}: ${err.message}`), { status: 503 });
  }
};

/**
 * HTTP call across the provider chain.
 * - Gemini: a failure (rate limit, overload, timeout, bad model) moves to the next entry. A model
 *   whose daily quota is used up is remembered and skipped until the quota resets.
 * - opts.model pins a Gemini model (consistent judgements across runs): it gets a longer timeout
 *   and, on a per-minute rate limit, a short wait and retry instead of switching models.
 * - OpenRouter: retries busy/unavailable models with growing delays, as before.
 * - A 400 about response_format turns JSON mode off once (the prompt already demands JSON).
 */
const PINNED_TIMEOUT_MS = 240000;
const PINNED_RATE_RETRIES = 2;

const postChat = async (cfg, messages, opts = {}) => {
  const chain = buildChain(cfg, opts.model);
  if (!chain.length) throw new Error("No AI provider configured: set GEMINI_API_KEY or OPENROUTER_API_KEY in server/.env");
  let jsonMode = true;
  let index = 0;
  let routerRetries = 0;
  let pinnedRetries = 0;
  let lastErr;
  while (index < chain.length) {
    const entry = chain[index];
    const pinned = !!opts.model && entry.provider === "gemini" && entry.model === opts.model;
    const geminiTimeout = cfg.geminiTimeoutMs || 90000;
    const timeoutMs =
      entry.provider !== "gemini"
        ? opts.timeoutMs
        : pinned
          ? Math.max(opts.timeoutMs || 0, PINNED_TIMEOUT_MS)
          : Math.min(opts.timeoutMs || geminiTimeout, geminiTimeout);
    try {
      return await postOnce(cfg, entry, messages, { ...opts, timeoutMs, jsonMode });
    } catch (err) {
      lastErr = err;
      if (jsonMode && err.status === 400 && /response_format|json/i.test(err.message)) {
        jsonMode = false;
        continue;
      }
      const next = chain[index + 1];
      if (entry.provider === "gemini") {
        if (err.quota?.perDay) {
          const until = Date.now() + (err.quota.retryDelayMs || 60 * 60 * 1000);
          exhausted.set(`gemini:${entry.model}`, until);
          console.warn(`[llm] ${entry.model}: daily free quota used up; skipping it until ${new Date(until).toLocaleTimeString()}`);
        } else if (pinned && pinnedRetries < PINNED_RATE_RETRIES && [429, 500, 502, 503].includes(err.status)) {
          // Stay on the pinned model: a per-minute limit clears quickly.
          const wait = Math.min(err.quota?.retryDelayMs || 15000 * (pinnedRetries + 1), 45000);
          pinnedRetries += 1;
          console.warn(`[llm] ${err.message}. Retrying ${entry.model} in ${Math.round(wait / 1000)}s`);
          await sleep(wait);
          continue;
        }
        if (!next) throw err;
        console.warn(`[llm] ${err.message}. Switching to ${PROVIDER_NAME[next.provider]} ${next.model}`);
        index += 1;
        if (next.provider === "gemini" && err.status === 429) await sleep(1000);
        continue;
      }
      // OpenRouter. 402 = out of credit, 401/403 = bad key: retrying cannot help.
      if (!RETRYABLE.includes(err.status) || routerRetries >= RETRY_DELAYS_MS.length || opts.quick) throw err;
      const delay = RETRY_DELAYS_MS[routerRetries];
      // After a failed retry (or an empty answer) move on to the next OpenRouter model.
      if ((routerRetries >= 1 || err.empty) && next) index += 1;
      routerRetries += 1;
      console.warn(`[llm] ${err.message}. Retrying in ${delay / 1000}s with ${chain[index].model}`);
      await sleep(delay);
    }
  }
  throw lastErr;
};

const formatZodError = (error) =>
  error.issues
    .slice(0, 8)
    .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
    .join("; ");

/**
 * @param {object} opts
 * @param {string} opts.system
 * @param {string} opts.user
 * @param {import("zod").ZodTypeAny} opts.schema
 * @param {string} [opts.label]  for logs
 * @param {number} [opts.temperature]
 * @param {number} [opts.maxTokens]
 * @param {number} [opts.timeoutMs]
 * @param {string} [opts.model]  pin a Gemini model (falls back to the normal chain only if it fails)
 * @param {object} [opts.meta]   receives { model } = the model that actually answered
 */
const callJson = async ({ system, user, schema, label = "llm", temperature = 0.2, maxTokens = 4000, timeoutMs, model: pinModel, meta }) => {
  const cfg = getConfig();
  // Large free models can take 1-2 minutes on long prompts.
  const timeout = timeoutMs || Math.max(cfg.requestTimeoutMs, 180000);

  const messages = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];

  let lastProblem = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const started = Date.now();
    const { content, model } = await postChat(cfg, messages, { temperature, maxTokens, timeoutMs: timeout, model: pinModel });
    let parsed;
    try {
      parsed = parseJsonObject(content);
    } catch (e) {
      lastProblem = e.message;
    }
    if (parsed !== undefined) {
      const result = schema.safeParse(parsed);
      if (result.success) {
        console.log(`[llm:${label}] ok in ${Date.now() - started}ms (attempt ${attempt}, ${model})`);
        if (meta) meta.model = model;
        return result.data;
      }
      lastProblem = formatZodError(result.error);
    }
    console.warn(`[llm:${label}] attempt ${attempt} invalid: ${lastProblem}`);
    messages.push(
      { role: "assistant", content: String(content).slice(0, 6000) },
      {
        role: "user",
        content: `Your previous reply could not be used: ${lastProblem}. Reply again with ONLY one valid JSON object that follows the required structure exactly.`,
      }
    );
  }
  throw new Error(`AI returned an invalid ${label} response: ${lastProblem}`);
};

module.exports = { callJson, parseJsonObject, postChat, buildChain, quotaInfo, _exhausted: exhausted };
