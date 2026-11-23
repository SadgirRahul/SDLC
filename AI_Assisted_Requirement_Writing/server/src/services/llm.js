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

const postChat = async (cfg, messages, { temperature, maxTokens, timeoutMs }) => {
  try {
    const response = await axios.post(
      cfg.openrouterApiUrl,
      {
        model: cfg.openrouterModel,
        messages,
        temperature,
        max_tokens: maxTokens,
        response_format: { type: "json_object" },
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
    const content = response.data?.choices?.[0]?.message?.content;
    if (!content) throw new Error("OpenRouter returned an empty response");
    return content;
  } catch (err) {
    if (err.response) {
      const detail = err.response.data?.error?.message || err.response.statusText;
      throw new Error(`OpenRouter API error (${err.response.status}): ${detail}`);
    }
    if (err.code === "ECONNABORTED") throw new Error(`OpenRouter request timed out after ${timeoutMs / 1000}s`);
    if (String(err.message).startsWith("OpenRouter")) throw err;
    throw new Error(`Failed to connect to OpenRouter: ${err.message}`);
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
  const timeout = timeoutMs || Math.max(cfg.requestTimeoutMs, 90000);

  const messages = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];

  let lastProblem = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const started = Date.now();
    const content = await postChat(cfg, messages, { temperature, maxTokens, timeoutMs: timeout });
    let parsed;
    try {
      parsed = parseJsonObject(content);
    } catch (e) {
      lastProblem = e.message;
    }
    if (parsed !== undefined) {
      const result = schema.safeParse(parsed);
      if (result.success) {
        console.log(`[llm:${label}] ok in ${Date.now() - started}ms (attempt ${attempt})`);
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
