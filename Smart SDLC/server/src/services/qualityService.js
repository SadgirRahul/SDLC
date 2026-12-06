/*
 * Deterministic quality checks for requirements (no AI). Each requirement gets
 * qualitySignals { testable, specific, unambiguous } and an ambiguity report; the set gets a
 * completeness scorecard. The client mirrors computeCompletenessScorecard in
 * client/src/components/RequirementsOutput.jsx (buildScorecard), so keep the two in step.
 */

// Vague wording. Adjectives only: "security" as a noun ("security scanning") is not vague.
const VAGUE_PATTERNS = [
  {
    term: "fast",
    regex: /\b(fast|faster|quick|quickly|rapid|rapidly|responsive|instant(ly)?)\b/i,
    suggestion: "Response time shall not exceed 2 seconds for 95% of requests under normal load.",
  },
  {
    term: "user-friendly",
    regex: /\b(user[- ]?friendly|easy to use|easy|intuitive|simple)\b/i,
    suggestion: "At least 90% of first-time users shall complete the primary workflow without assistance within 3 minutes.",
  },
  {
    term: "secure",
    regex: /\b(secure|securely|safe|safely)\b/i,
    suggestion: "Sensitive data shall be encrypted in transit using TLS 1.2+ and at rest using AES-256.",
  },
  {
    term: "efficient",
    regex: /\b(efficient|efficiently|optimi[sz]ed|optimal)\b/i,
    suggestion: "The system shall process 500 transactions per minute with CPU utilization below 70%.",
  },
  {
    term: "reliable",
    regex: /\b(reliable|reliably|robust|stable)\b/i,
    suggestion: "The system shall maintain 99.9% monthly uptime excluding planned maintenance.",
  },
  {
    term: "scalable",
    regex: /\b(scalable|flexible|seamless(ly)?)\b/i,
    suggestion: "The system shall support 1,000 concurrent users with response times under 2 seconds.",
  },
];

// Vague quantities and placeholders: the requirement does not say exactly what is meant.
const UNSPECIFIC = /\b(some|several|various|many|few|appropriate(ly)?|adequate(ly)?|reasonable|sufficient|as needed|as required|if possible|as appropriate|and so on|etc\.?|and\/or|thing|things|stuff|tbd|tbc)\b/i;

// A measurable criterion: a number with a unit, a percentage, a rate, or a named standard.
const MEASURABLE = [
  /\b\d+(?:[.,]\d+)?\s*(?:ms|milliseconds?|s|secs?|seconds?|mins?|minutes?|h|hrs?|hours?|days?|weeks?|months?|years?)\b/i,
  /\b\d+(?:[.,]\d+)?\s*%/,
  /\b\d+(?:[.,]\d+)?\s*(?:users?|requests?|transactions?|characters?|chars|digits?|items?|products?|records?|attempts?|times|orders?|sessions?|connections?|pages?|kb|mb|gb|tb|mbps)\b/i,
  /\bper\s+(?:second|minute|hour|day|week|month|calendar month|year|user|request)\b/i,
  /\b(?:tls\s*1\.[0-3]|ssl|https|aes-?\d*|rsa|sha-?\d+|bcrypt|argon2|oauth\s*2(?:\.0)?|jwt|wcag\s*2(?:\.\d)?(?:\s*aa?a?)?|iso\s*\d{4,5}|owasp|gdpr|pci[- ]?dss|hipaa|sast|dast|2fa|mfa)\b/i,
];

// "shall / must / will" followed by an action, e.g. "shall allow users to add…", "must send…".
const DIRECTIVE = /\b(shall|must|will)\b/i;
const DIRECTIVE_WITH_ACTION = /\b(?:shall|must|will)\s+(?:not\s+)?(?:be\s+able\s+to\s+)?(?:[a-z]+ly\s+)?[a-z]{3,}\b/i;

const isMeasurable = (d) => MEASURABLE.some((re) => re.test(d));

const vagueMatches = (d) => VAGUE_PATTERNS.filter((p) => p.regex.test(d));

/**
 * Vague words are only a problem when nothing measurable pins them down:
 * "shall be secure" is ambiguous, "shall be secure using TLS 1.2" is not.
 */
const detectAmbiguity = (description = "") => {
  const d = String(description || "");
  const matches = vagueMatches(d);
  if (matches.length === 0 || isMeasurable(d)) {
    return { isAmbiguous: false, ambiguousTerms: [], suggestedRewrite: "", reason: "No vague language detected." };
  }
  const ambiguousTerms = matches.map((m) => m.term);
  return {
    isAmbiguous: true,
    ambiguousTerms,
    suggestedRewrite: matches[0].suggestion,
    reason: `Vague terms with no measurable criterion: ${ambiguousTerms.join(", ")}`,
  };
};

/** States one concrete obligation: a directive with an action and no vague quantities or placeholders. */
const isSpecific = (d) => DIRECTIVE_WITH_ACTION.test(d) && !UNSPECIFIC.test(d) && d.split(/\s+/).length >= 5;

/**
 * Functional: testable when it states a concrete, unambiguous action (a tester can check it happens).
 * Non-functional: testable only with a measurable criterion (a number, rate or named standard).
 */
const isTestable = (d, kind, ambiguity) => {
  if (!DIRECTIVE.test(d)) return false;
  if (kind === "nonFunctional") return isMeasurable(d);
  return DIRECTIVE_WITH_ACTION.test(d) && !ambiguity.isAmbiguous && !UNSPECIFIC.test(d);
};

const enrichRequirement = (req = {}, kind = "functional") => {
  const description = String(req.description || "").trim();
  const ambiguity = detectAmbiguity(description);
  return {
    ...req,
    ambiguity,
    qualitySignals: {
      testable: isTestable(description, kind, ambiguity),
      specific: isSpecific(description),
      unambiguous: !ambiguity.isAmbiguous,
    },
  };
};

// Key quality areas a complete set of non-functional requirements should address.
const QUALITY_AREAS = [
  { key: "performance", label: "Performance", regex: /\b(performance|response time|latency|load(?:s|ing)?|throughput|concurrent|speed|within \d)/i },
  { key: "security", label: "Security", regex: /\b(secur\w*|encrypt\w*|authenticat\w*|authori[sz]\w*|password|tls|privacy|access control|vulnerab\w*|injection)/i },
  { key: "availability", label: "Availability", regex: /\b(availab\w*|uptime|reliab\w*|failover|backup|recover\w*|downtime)/i },
  { key: "usability", label: "Usability", regex: /\b(usab\w*|accessib\w*|wcag|user experience|ux\b|learnab\w*|ease of use|intuitive)/i },
  { key: "maintainability", label: "Maintainability", regex: /\b(maintainab\w*|modular\w*|code quality|test coverage|refactor\w*|documentation|logging|monitoring|extensib\w*)/i },
  { key: "dataIntegrity", label: "Data integrity", regex: /\b(validat\w*|integrity|consisten\w*|accura\w*|data quality|sanitiz\w*)/i },
];

const percentage = (num, den) => (den <= 0 ? 0 : Math.round((num / den) * 100));

/** Which quality areas the non-functional requirements cover (category or text). */
const coverageAreas = (nonFunctional = []) => {
  const covered = QUALITY_AREAS.filter((a) => nonFunctional.some((r) => a.regex.test(`${r.category || ""} ${r.description || ""}`)));
  return {
    covered: covered.map((a) => a.label),
    missing: QUALITY_AREAS.filter((a) => !covered.includes(a)).map((a) => a.label),
  };
};

const computeCompletenessScorecard = ({ functional = [], nonFunctional = [] }) => {
  const all = [...functional, ...nonFunctional];
  const total = all.length;
  const testableCount = all.filter((r) => r.qualitySignals?.testable).length;
  const specificCount = all.filter((r) => r.qualitySignals?.specific).length;
  const unambiguousCount = all.filter((r) => r.qualitySignals?.unambiguous).length;

  const testability = percentage(testableCount, total);
  const specificity = percentage(specificCount, total);
  const clarity = percentage(unambiguousCount, total);
  // Share of key quality areas addressed; halved when there are no functional requirements at all.
  const areas = coverageAreas(nonFunctional);
  const coverage = total === 0 ? 0 : Math.round((areas.covered.length / QUALITY_AREAS.length) * 100 * (functional.length ? 1 : 0.5));

  const overall = Math.round(testability * 0.3 + specificity * 0.25 + clarity * 0.25 + coverage * 0.2);

  return {
    overall,
    breakdown: { testability, specificity, clarity, coverage },
    coverageAreas: areas,
    counts: {
      total,
      functional: functional.length,
      nonFunctional: nonFunctional.length,
      ambiguous: total - unambiguousCount,
      testable: testableCount,
      specific: specificCount,
    },
  };
};

const enrichRequirementsWithQuality = (requirements = {}) => {
  const functionalSource = Array.isArray(requirements.functional_requirements)
    ? requirements.functional_requirements
    : Array.isArray(requirements.functional)
      ? requirements.functional
      : [];
  const nonFunctionalSource = Array.isArray(requirements.non_functional_requirements)
    ? requirements.non_functional_requirements
    : Array.isArray(requirements.nonFunctional)
      ? requirements.nonFunctional
      : [];

  const functional = functionalSource.map((r) => enrichRequirement(r, "functional"));
  const nonFunctional = nonFunctionalSource.map((r) => enrichRequirement(r, "nonFunctional"));

  return {
    ...requirements,
    functional_requirements: functional,
    non_functional_requirements: nonFunctional,
    functional,
    nonFunctional,
    qualityScorecard: computeCompletenessScorecard({ functional, nonFunctional }),
  };
};

/**
 * Recompute quality signals and the scorecard on a stored requirement set, leaving everything
 * else (duplicates, quality report) as it is. Used when serving sets saved before a rule change.
 */
const refreshQuality = (requirements) => {
  if (!requirements || typeof requirements !== "object") return requirements;
  const out = enrichRequirementsWithQuality(requirements);
  const { functional, nonFunctional, ...stored } = out; // eslint-disable-line no-unused-vars
  return stored;
};

module.exports = {
  QUALITY_AREAS,
  detectAmbiguity,
  enrichRequirement,
  coverageAreas,
  computeCompletenessScorecard,
  enrichRequirementsWithQuality,
  refreshQuality,
};
