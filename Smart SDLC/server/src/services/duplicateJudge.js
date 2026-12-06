const crypto = require("crypto");
const { z } = require("zod");
const { callJson } = require("./llm");
const { getConfig } = require("./aiService");

/*
 * Embedding similarity finds requirements that are about the same thing, but it cannot tell
 * "notify the customer when the order changes" (a duplicate) from "notify the customer when
 * payment fails" (a different requirement). The AI judges only the close pairs, by meaning.
 */

const verdictSchema = z.object({
  pairs: z.array(z.object({ n: z.number(), duplicate: z.boolean() })).catch([]),
});

const cache = new Map(); // sha1(textA \n textB) → boolean
const pairKey = (a, b) => crypto.createHash("sha1").update([a, b].sort().join("\n")).digest("hex");

/**
 * @param {{ a: string, b: string }[]} pairs  descriptions of candidate pairs
 * @returns {Promise<boolean[]|null>}  one verdict per pair, or null if the AI is unavailable
 */
const judgePairs = async (pairs) => {
  const todo = pairs.map((p, i) => ({ ...p, i, k: pairKey(p.a, p.b) })).filter((p) => !cache.has(p.k));
  for (let off = 0; off < todo.length; off += 25) {
    const batch = todo.slice(off, off + 25);
    try {
      const out = await callJson({
        label: "duplicates",
        temperature: 0,
        maxTokens: 2000,
        timeoutMs: 40000,
        model: getConfig().geminiAnalysisModel, // the light model: this is a short yes/no task
        schema: verdictSchema,
        system: `You compare pairs of software requirements. Say duplicate=true only when both
requirements state the same obligation: the same behaviour, for the same actor, under the same
condition, so that implementing one satisfies the other, even if the wording is completely
different. Say duplicate=false when they cover different triggers, actors, data, limits or
features, even when the topic is the same, or when one is only part of the other.
Return ONLY JSON: {"pairs":[{"n":<pair number>,"duplicate":true|false}]} with one entry per pair.`,
        user: batch.map((p, n) => `Pair ${n + 1}:\nA: ${p.a}\nB: ${p.b}`).join("\n\n"),
      });
      batch.forEach((p, n) => cache.set(p.k, !!out.pairs.find((x) => x.n === n + 1)?.duplicate));
    } catch (e) {
      console.warn(`[duplicates] AI judge unavailable: ${e.message}`);
      return null;
    }
  }
  return pairs.map((p) => cache.get(pairKey(p.a, p.b)) === true);
};

module.exports = { judgePairs };
