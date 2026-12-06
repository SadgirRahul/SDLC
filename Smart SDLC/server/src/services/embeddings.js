const crypto = require("crypto");
const axios = require("axios");
const { getConfig } = require("./aiService");

/*
 * Text embeddings (a vector per text, close together when the meaning is close), from the same
 * Gemini key as the rest of the AI layer. Used for duplicate detection by meaning.
 * Returns null whenever embeddings are unavailable, so callers fall back to word matching.
 */

const MODEL = () => process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";
const cache = new Map(); // sha1(model + text) → number[]
const key = (t) => crypto.createHash("sha1").update(`${MODEL()}\n${t}`).digest("hex");

const embeddingsUrl = (cfg) => cfg.geminiApiUrl.replace(/\/chat\/completions\/?$/, "/embeddings");

/** @returns {Promise<number[][]|null>} one vector per text, same order, or null if unavailable */
const embedTexts = async (texts) => {
  const cfg = getConfig();
  if (!cfg.geminiApiKey || !texts.length) return null;
  const missing = [...new Set(texts.filter((t) => !cache.has(key(t))))];
  try {
    for (let i = 0; i < missing.length; i += 90) {
      const batch = missing.slice(i, i + 90);
      const { data } = await axios.post(
        embeddingsUrl(cfg),
        { model: MODEL(), input: batch },
        { headers: { Authorization: `Bearer ${cfg.geminiApiKey}`, "Content-Type": "application/json" }, timeout: 30000 }
      );
      const out = data?.data || [];
      if (out.length !== batch.length) return null;
      out.forEach((d, n) => cache.set(key(batch[n]), d.embedding));
    }
  } catch (e) {
    console.warn(`[embeddings] unavailable, using word matching: ${e?.response?.data?.error?.message || e.message}`);
    return null;
  }
  return texts.map((t) => cache.get(key(t)));
};

const cosine = (a, b) => {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
};

module.exports = { embedTexts, cosine };
