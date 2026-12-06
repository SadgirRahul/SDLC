// True when the failure came from the LLM provider (→ 503), not from our own code (→ 500).
// aiService/anthropicService prefix every upstream error with the provider name.
const isUpstreamLlmError = (message = "") => {
  const m = String(message).toLowerCase();
  return (
    m.includes("anthropic") ||
    m.includes("openrouter") ||
    m.includes("gemini") ||
    m.includes("ai provider") ||
    m.includes("api key") ||
    m.includes("timed out") ||
    m.includes("rate limit") ||
    /\b(429|5\d\d)\b/.test(m) ||
    m.includes("failed to connect")
  );
};

module.exports = { isUpstreamLlmError };
