const STOP = new Set(["the", "a", "an", "and", "or", "to", "of", "for", "with", "in", "on", "at", "by", "from", "as", "is", "be", "are", "shall", "must", "will", "should", "system", "user", "users", "that", "it", "its", "all", "any", "each"]);

// Words that mean the same thing in a requirement, folded to one token.
const SYNONYMS = [
  ["notify", "alert", "notification", "message", "remind", "reminder", "email", "sms"],
  ["login", "signin", "authenticate", "authentication", "credential", "password"],
  ["encrypt", "encryption", "cipher", "secure", "protect", "tls", "ssl"],
  ["delete", "remove", "erase", "purge"],
  ["create", "add", "register", "new", "insert"],
  ["view", "display", "show", "see", "list", "browse"],
  ["edit", "update", "modify", "change"],
  ["search", "find", "lookup", "query", "filter"],
  ["fast", "quick", "quickly", "rapid", "performance", "latency", "respond", "response"],
  ["report", "export", "download", "summary", "analytics"],
  ["customer", "client", "buyer", "shopper", "student", "member"],
  ["admin", "administrator", "manager", "staff"],
  ["order", "purchase", "checkout", "buy"],
  ["pay", "payment", "billing", "invoice", "charge"],
];
const CANON = new Map();
SYNONYMS.forEach((group) => group.forEach((w) => CANON.set(stem(w), stem(group[0]))));

// A light stemmer: enough to put encrypts / encrypted / encryption / encrypting on one token.
function stem(w) {
  let x = w;
  for (const suf of ["ations", "ation", "ings", "ing", "ions", "ion", "ies", "ed", "es", "ly", "s"]) {
    if (x.length > suf.length + 3 && x.endsWith(suf)) {
      x = suf === "ies" ? `${x.slice(0, -3)}y` : x.slice(0, -suf.length);
      break;
    }
  }
  return x;
}

const tokenize = (text = "") =>
  String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => {
      const st = stem(w);
      return CANON.get(st) || st;
    });

const toVector = (tokens) => {
  const vec = new Map();
  tokens.forEach((t) => vec.set(t, (vec.get(t) || 0) + 1));
  return vec;
};

const cosineSimilarity = (aText = "", bText = "") => {
  const aVec = toVector(tokenize(aText));
  const bVec = toVector(tokenize(bText));

  if (aVec.size === 0 || bVec.size === 0) return 0;

  let dot = 0;
  for (const [token, aVal] of aVec.entries()) {
    const bVal = bVec.get(token) || 0;
    dot += aVal * bVal;
  }

  const magA = Math.sqrt(Array.from(aVec.values()).reduce((sum, v) => sum + v * v, 0));
  const magB = Math.sqrt(Array.from(bVec.values()).reduce((sum, v) => sum + v * v, 0));

  if (magA === 0 || magB === 0) return 0;
  return dot / (magA * magB);
};

/**
 * Groups requirements whose similarity reaches the threshold.
 * `sim(i, j)` defaults to word overlap; pass a different one to compare by meaning.
 */
const detectDuplicateGroups = (requirements = [], threshold = 0.7, sim) => {
  const similarity = sim || ((i, j) => cosineSimilarity(requirements[i].description || "", requirements[j].description || ""));
  const groups = [];
  const visited = new Set();

  for (let i = 0; i < requirements.length; i++) {
    if (visited.has(i)) continue;
    const group = [requirements[i]];

    for (let j = i + 1; j < requirements.length; j++) {
      if (visited.has(j)) continue;
      const s = similarity(i, j);
      if (s >= threshold) {
        group.push({ ...requirements[j], similarity: Math.round(s * 100) / 100 });
        visited.add(j);
      }
    }

    if (group.length > 1) {
      groups.push(group);
      visited.add(i);
    }
  }

  return groups;
};

module.exports = {
  cosineSimilarity,
  detectDuplicateGroups,
};
