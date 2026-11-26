const test = require("node:test");
const assert = require("node:assert/strict");

const {
  detectAmbiguity,
  enrichRequirement,
  coverageAreas,
  computeCompletenessScorecard,
  enrichRequirementsWithQuality,
  refreshQuality,
} = require("../src/services/qualityService");

const signals = (description, kind) => enrichRequirement({ description }, kind).qualitySignals;

test("detectAmbiguity flags vague language and suggests measurable rewrite", () => {
  const result = detectAmbiguity("The system shall be fast and user-friendly.");
  assert.equal(result.isAmbiguous, true);
  assert.ok(result.ambiguousTerms.includes("fast"));
  assert.ok(result.suggestedRewrite.length > 10);
});

test("a vague word pinned down by a measurable criterion is not ambiguous", () => {
  assert.equal(detectAmbiguity("The system shall be secure using TLS 1.2 encryption.").isAmbiguous, false);
  assert.equal(detectAmbiguity("The system shall respond fast, within 2 seconds.").isAmbiguous, false);
  assert.equal(detectAmbiguity("The system shall be secure.").isAmbiguous, true);
});

test("'security' as a noun is not vague wording", () => {
  assert.equal(detectAmbiguity("The system shall run automated security scanning on every commit.").isAmbiguous, false);
});

test("functional requirements are testable when they state a concrete action", () => {
  assert.equal(signals("The system shall allow users to add products to their shopping cart.", "functional").testable, true);
  assert.equal(signals("The system shall be easy to use.", "functional").testable, false);
  assert.equal(signals("Users can browse products.", "functional").testable, false, "no shall/must/will");
  assert.equal(signals("The system shall handle various payment types as needed.", "functional").testable, false);
});

test("non-functional requirements need a measurable criterion to be testable", () => {
  assert.equal(signals("The system shall load pages within 2 seconds.", "nonFunctional").testable, true);
  assert.equal(signals("The system shall maintain 99.9% uptime per calendar month.", "nonFunctional").testable, true);
  assert.equal(signals("Passwords shall be at least 8 characters and hashed with bcrypt.", "nonFunctional").testable, true);
  assert.equal(signals("The system shall perform well under load.", "nonFunctional").testable, false);
});

test("specificity rejects vague quantities and placeholders, not short-but-clear text", () => {
  assert.equal(signals("The system shall display appropriate error messages.", "functional").specific, false);
  assert.equal(signals("The system shall support some export formats etc.", "functional").specific, false);
  assert.equal(signals("The system shall email a receipt after checkout.", "functional").specific, true);
});

test("coverage counts the quality areas addressed by non-functional requirements", () => {
  const areas = coverageAreas([
    { category: "Performance", description: "Pages shall load within 2 seconds." },
    { category: "Security", description: "Data shall be encrypted with TLS 1.2." },
  ]);
  assert.deepEqual(areas.covered, ["Performance", "Security"]);
  assert.ok(areas.missing.includes("Usability"));

  const fr = [{ description: "x", qualitySignals: { testable: true, specific: true, unambiguous: true } }];
  const nfr = [{ category: "Performance", description: "within 2 seconds", qualitySignals: { testable: true, specific: true, unambiguous: true } }];
  const withFr = computeCompletenessScorecard({ functional: fr, nonFunctional: nfr });
  const withoutFr = computeCompletenessScorecard({ functional: [], nonFunctional: nfr });
  assert.equal(withFr.breakdown.coverage, 17); // 1 of 6 areas
  assert.equal(withoutFr.breakdown.coverage, 8); // halved without functional requirements
});

test("enrichRequirementsWithQuality adds ambiguity, signals and a 0-100 scorecard", () => {
  const out = enrichRequirementsWithQuality({
    functional_requirements: [{ id: "FR-1", description: "The system shall create an account within 2 seconds.", category: "User Management" }],
    non_functional_requirements: [{ id: "NFR-1", description: "The system shall be secure.", category: "Security" }],
  });
  assert.equal(out.functional_requirements[0].qualitySignals.testable, true);
  assert.ok(out.non_functional_requirements[0].ambiguity.isAmbiguous);
  const { overall, breakdown } = out.qualityScorecard;
  [overall, ...Object.values(breakdown)].forEach((v) => assert.ok(v >= 0 && v <= 100));
});

test("refreshQuality recomputes signals but keeps other stored fields and no aliases", () => {
  const stored = {
    functional_requirements: [{ id: "FR-1", description: "The system shall allow users to log in.", qualitySignals: { testable: false } }],
    non_functional_requirements: [],
    duplicates: { groups: [] },
  };
  const out = refreshQuality(stored);
  assert.equal(out.functional_requirements[0].qualitySignals.testable, true);
  assert.deepEqual(out.duplicates, { groups: [] });
  assert.equal(out.functional, undefined);
  assert.equal(refreshQuality(null), null);
});
