const axios = require("axios");
const { getConfig } = require("./aiService");

/**
 * Shared LLM access for every SDLC phase.
 *
 * callJson() sends a system + user prompt, expects a JSON object back, validates it
 * against a zod schema and, if parsing or validation fails, retries once with the
 * error fed back to the model. Throws an Error whose message starts with "OpenRouter"
 * for upstream failures, so callers can map those to HTTP 503.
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

/** One HTTP call. Throws Error with .status (HTTP code) for upstream errors. */
const postOnce = async (cfg, messages, { temperature, maxTokens, timeoutMs, jsonMode, model }) => {
  const primary = model || cfg.openrouterModel;
  const fallbacks = (cfg.openrouterFallbackModels || []).filter((m) => m && m !== primary);
  try {
    const response = await axios.post(
      cfg.openrouterApiUrl,
      {
        model: primary,
        // OpenRouter fallback routing: tried in order if the main model is unavailable.
        ...(fallbacks.length && { models: [primary, ...fallbacks] }),
        messages,
        temperature,
        max_tokens: maxTokens,
        // Reasoning models can spend the whole token budget "thinking" and return no answer.
        reasoning: { effort: "low" },
        ...(jsonMode && { response_format: { type: "json_object" } }),
      },
      {
        timeout: timeoutMs,
        headers: {
          Authorization: `Bearer ${cfg.openrouterApiKey}`,
          "Content-Type": "application/json",
          ...(cfg.openrouterSiteUrl && { "HTTP-Referer": cfg.openrouterSiteUrl }),
          ...(cfg.openrouterSiteName && { "X-Title": cfg.openrouterSiteName }),
        },
      }
    );
    const choice = response.data?.choices?.[0];
    const content = choice?.message?.content;
    if (!content) {
      const usage = response.data?.usage || {};
      const why = `finish=${choice?.finish_reason || "?"}, model=${response.data?.model || primary}, tokens=${usage.completion_tokens ?? "?"}` +
        (usage.completion_tokens_details?.reasoning_tokens ? ` (reasoning ${usage.completion_tokens_details.reasoning_tokens})` : "");
      throw Object.assign(new Error(`OpenRouter returned an empty response (${why})`), { status: 502, empty: true });
    }
    return { content, model: response.data?.model || primary };
  } catch (err) {
    if (err.response) {
      const detail = err.response.data?.error?.message || err.response.statusText;
      throw Object.assign(new Error(`OpenRouter API error (${err.response.status}): ${detail}`), { status: err.response.status });
    }
    if (err.code === "ECONNABORTED") throw Object.assign(new Error(`OpenRouter request timed out after ${timeoutMs / 1000}s`), { status: 504 });
    if (String(err.message).startsWith("OpenRouter")) throw err;
    throw Object.assign(new Error(`Failed to connect to OpenRouter: ${err.message}`), { status: 503 });
  }
};

/** HTTP call with retries for busy/unavailable providers, and a fallback for providers without JSON mode. */
const postChat = async (cfg, messages, opts) => {
  let jsonMode = true;
  // After a failed attempt, the next one starts from the next model in the list, so a model
  // that keeps returning empty answers doesn't use up all the retries.
  const order = [cfg.openrouterModel, ...(cfg.openrouterFallbackModels || [])].filter(Boolean);
  let modelIndex = 0;
  for (let attempt = 0; ; attempt++) {
    try {
      return await postOnce(cfg, messages, { ...opts, jsonMode, model: order[Math.min(modelIndex, order.length - 1)] });
    } catch (err) {
      // Some free providers reject response_format; the prompt already demands JSON.
      if (jsonMode && err.status === 400 && /response_format|json/i.test(err.message)) {
        jsonMode = false;
        continue;
      }
      const retryable = [408, 429, 500, 502, 503, 504].includes(err.status);
      // 402 = out of credit: retrying cannot help.
      if (!retryable || attempt >= RETRY_DELAYS_MS.length) throw err;
      if (attempt >= 1 || err.empty) modelIndex += 1;
      console.warn(
        `[llm] ${err.message}. Retrying in ${RETRY_DELAYS_MS[attempt] / 1000}s with ${order[Math.min(modelIndex, order.length - 1)]}`
      );
      await sleep(RETRY_DELAYS_MS[attempt]);
    }
  }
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
 */
const callJson = async ({ system, user, schema, label = "llm", temperature = 0.2, maxTokens = 4000, timeoutMs }) => {
  const cfg = getConfig();
  if (!cfg.openrouterApiKey) throw new Error("OPENROUTER_API_KEY is not set in environment variables");
  if (!cfg.openrouterModel) throw new Error("OPENROUTER_MODEL is not set in environment variables");
  // Large free models can take 1-2 minutes on long prompts.
  const timeout = timeoutMs || Math.max(cfg.requestTimeoutMs, 180000);

  const messages = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];

  let lastProblem = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const started = Date.now();
    const { content, model } = await postChat(cfg, messages, { temperature, maxTokens, timeoutMs: timeout });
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

module.exports = { callJson, parseJsonObject };
