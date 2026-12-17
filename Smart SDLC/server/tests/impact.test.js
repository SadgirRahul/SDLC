const test = require("node:test");
const assert = require("node:assert/strict");

const { computeImpact, diffRequirements } = require("../src/services/impact");

const fr = (id, description, priority = "High", category = "Cart") => ({ id, description, priority, category });

const approved = {
  version: 7,
  requirements: {
    functional_requirements: [
      fr("FR-1", "Users can register."),
      fr("FR-2", "Users can add products to the cart."),
      fr("FR-3", "Users can view order history.", "Low"),
    ],
    non_functional_requirements: [fr("NFR-1", "Pages load within 2 seconds.", "Medium", "Performance")],
  },
};

const draft = {
  basedOnVersion: 7,
  requirements: {
    functional_requirements: [
      fr("FR-1", "Users can register."), // unchanged
      fr("FR-2", "Users can add products to the cart, up to 20 items.", "High"), // wording changed
      // FR-3 removed
      fr("FR-4", "Users can apply a discount code."), // added
    ],
    non_functional_requirements: [fr("NFR-1", "Pages load within 2 seconds.", "High", "Performance")], // priority changed
  },
};

const design = {
  version: 4,
  requirementsVersion: 7,
  coverage: {
    rows: [
      { id: "FR-2", links: [{ section: "Entity", label: "CartItem" }, { section: "API", label: "POST /api/cart" }, { section: "Note", label: "generic", concrete: false }] },
      { id: "FR-3", links: [{ section: "API", label: "GET /api/orders" }, { section: "Entity", label: "CartItem" }] },
    ],
  },
};

const dev = {
  version: 3,
  requirementsVersion: 7,
  designVersion: 4,
  requirementMap: [
    { id: "FR-2", status: "implemented", files: ["src/cart.js", "src/cartRoutes.js"] },
    { id: "FR-3", status: "partial", files: ["src/orders.js", "src/cart.js"] },
  ],
  findings: [
    { id: "f1", title: "Cart not awaited", severity: "medium", state: "open", requirementIds: ["FR-2", "FR-3"] },
    { id: "f2", title: "Fixed already", severity: "high", state: "fixed", requirementIds: ["FR-2"] },
  ],
};

const testingSet = {
  version: 3,
  coverage: { rows: [{ id: "FR-2", cases: ["TC-1"], tests: ["t1", "t2"], passed: 1, failed: 1 }, { id: "FR-3", cases: ["TC-2"], tests: ["t2"], passed: 0, failed: 1 }] },
  testCases: [{ id: "TC-1", title: "Add to cart" }, { id: "TC-2", title: "View orders" }],
  results: [{ id: "t1", status: "passed" }, { id: "t2", status: "failed" }],
};

const deploy = { version: 2, readiness: { blockers: [{ title: "Order history leaks data", detail: "FR-3 route has no auth" }] } };

const issues = [
  { _id: "i1", state: "open", title: "Cart total wrong", triage: { requirementIds: ["FR-2"] } },
  { _id: "i2", state: "resolved", title: "Old bug", triage: { requirementIds: ["FR-2"] } },
];

test("diffRequirements finds added, removed and changed requirements by ID", () => {
  const d = diffRequirements(approved.requirements, draft.requirements);
  assert.deepEqual(d.added.map((r) => r.id), ["FR-4"]);
  assert.deepEqual(d.removed.map((r) => r.id), ["FR-3"]);
  assert.deepEqual(d.changed.map((r) => [r.id, r.fields]), [["FR-2", ["description"]], ["NFR-1", ["priority"]]]);
  assert.equal(d.changed[0].before.description, "Users can add products to the cart.");
  assert.equal(d.changed[1].before.priority, "Medium");
});

test("diffRequirements ignores whitespace-only edits", () => {
  const edited = { functional_requirements: [fr("FR-1", "  Users can register.  ")] };
  const d = diffRequirements({ functional_requirements: [fr("FR-1", "Users can register.")] }, edited);
  assert.deepEqual(d, { added: [], removed: [], changed: [] });
});

test("computeImpact links each changed or removed requirement to every later phase", () => {
  const r = computeImpact({ approved, draft, design, dev, test: testingSet, deploy, issues });
  assert.equal(r.basedOnVersion, 7);
  assert.equal(r.nextVersion, 8);
  assert.deepEqual(r.rows.map((x) => [x.id, x.change]), [["FR-2", "changed"], ["FR-3", "removed"], ["NFR-1", "changed"]]);

  const fr2 = r.rows[0];
  assert.deepEqual(fr2.design.elements, ["Entity: CartItem", "API: POST /api/cart"]); // non-concrete link left out
  assert.deepEqual(fr2.code.files, ["src/cart.js", "src/cartRoutes.js"]);
  assert.deepEqual(fr2.findings.map((f) => f.id), ["f1"]); // fixed finding left out
  assert.deepEqual(fr2.tests.cases, [{ id: "TC-1", title: "Add to cart" }]);
  assert.deepEqual(fr2.blockers, []);
  assert.deepEqual(fr2.issues.map((i) => i.title), ["Cart total wrong"]); // resolved issue left out

  const fr3 = r.rows[1];
  assert.deepEqual(fr3.blockers, ["Order history leaks data"]);

  const nfr1 = r.rows[2];
  assert.deepEqual(nfr1.design.elements, []);
  assert.equal(nfr1.code.status, "unknown");
});

test("computeImpact totals count shared links once", () => {
  const { totals } = computeImpact({ approved, draft, design, dev, test: testingSet, deploy, issues });
  assert.deepEqual(totals, {
    requirements: 3,
    added: 1,
    designElements: 3, // CartItem is linked to both FR-2 and FR-3
    files: 3, // src/cart.js is shared
    findings: 1, // f1 is linked to both
    cases: 2,
    tests: 2, // t2 is linked to both
    failingTests: 1,
    blockers: 1,
    issues: 1,
  });
});

test("computeImpact says which phases go out of date", () => {
  const { phases } = computeImpact({ approved, draft, design, dev, test: testingSet, deploy, issues });
  assert.deepEqual(phases, [
    { key: "design", version: 4, effect: "stale" },
    { key: "development", version: 3, effect: "stale" },
    { key: "testing", version: 3, effect: "after", after: "development" },
    { key: "deployment", version: 2, effect: "after", after: "testing" },
    { key: "maintenance", version: null, effect: "issues", count: 1 },
  ]);

  const olderDesign = { ...design, requirementsVersion: 6 };
  const again = computeImpact({ approved, draft, design: olderDesign, dev });
  assert.equal(again.phases[0].effect, "already-stale");
});

test("computeImpact with no later phases still reports the changes", () => {
  const r = computeImpact({ approved, draft });
  assert.equal(r.rows.length, 3);
  assert.equal(r.rows[0].design, null);
  assert.equal(r.rows[0].code, null);
  assert.deepEqual(r.phases, []);
  assert.equal(r.totals.designElements, 0);
});
