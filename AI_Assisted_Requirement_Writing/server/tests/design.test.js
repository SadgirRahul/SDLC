const test = require("node:test");
const assert = require("node:assert/strict");

const m = require("../src/services/design/mermaid");
const { schemaCode } = require("../src/services/design/schemaCode");
const { sanitizeCovers, computeCoverage, buildDiagrams, consistencyWarnings, normalizeId } = require("../src/services/design/designPipeline");
const schemas = require("../src/services/design/schemas");

// A deliberately messy design: quotes, brackets, reserved words, unknown references.
const design = {
  architecture: {
    style: "Layered Monolith",
    components: [
      { id: "web", name: 'Web "App"', type: "client", technology: "React", covers: ["FR-1"] },
      { id: "api", name: "API <Server>", type: "service", technology: "Node.js", covers: [] },
      { id: "db", name: "Database", type: "database", technology: "PostgreSQL", covers: [] },
      { id: "end", name: "Payment Gateway", type: "external", technology: "", covers: [] },
    ],
    connections: [
      { from: "web", to: "api", label: "REST | HTTPS" },
      { from: "api", to: "db", label: "SQL" },
      { from: "api", to: "ghost", label: "dropped" },
    ],
    rationale: [{ point: "Small team", covers: ["NFR-1"] }],
  },
  database: { type: "sql", engine: "PostgreSQL", covers: [] },
  dataModel: {
    entities: [
      {
        name: "User",
        covers: ["FR-1"],
        fields: [
          { name: "id", type: "uuid", pk: true, fk: null, required: true, unique: true, note: 'primary "key"' },
          { name: "email", type: "string", pk: false, fk: null, required: true, unique: true, note: "" },
        ],
      },
      {
        name: "Order",
        covers: ["FR-2"],
        fields: [
          { name: "id", type: "uuid", pk: true, fk: null, required: true, unique: true, note: "" },
          { name: "userId", type: "uuid", pk: false, fk: "User.id", required: true, unique: false, note: "" },
          { name: "total", type: "decimal", pk: false, fk: null, required: true, unique: false, note: "" },
        ],
      },
    ],
    relationships: [
      { from: "User", to: "Order", cardinality: "one-to-many", label: "places" },
      { from: "User", to: "Ghost", cardinality: "one-to-one", label: "x" },
    ],
  },
  classes: {
    classes: [
      {
        name: "OrderService",
        stereotype: "service",
        attributes: [{ name: "repo", type: "Repository<Order>", visibility: "-" }],
        methods: [{ name: "placeOrder", params: "userId: string, items: List<Item>", returns: "Promise<Order>", visibility: "+" }],
        covers: ["FR-2"],
      },
      { name: "Order", stereotype: "entity", attributes: [], methods: [], covers: [] },
    ],
    classRelations: [
      { from: "OrderService", to: "Order", type: "dependency", label: "manages: orders" },
      { from: "OrderService", to: "Nobody", type: "association", label: "" },
    ],
  },
  api: { endpoints: [{ method: "POST", path: "/api/orders", entity: "Invoice", covers: ["FR-2"] }] },
  behaviour: {
    systemName: "Shop",
    actors: [{ name: "Customer" }, { name: "Admin" }],
    useCases: [
      { id: "UC-1", name: "Place order", actors: ["Customer"], covers: ["FR-2"], includes: ["UC-2"], extends: [] },
      { id: "UC-2", name: 'Pay "now"', actors: ["Customer", "Stranger"], covers: [], includes: [], extends: [] },
    ],
    activity: {
      name: "Checkout",
      covers: ["FR-2"],
      steps: [
        { id: "s1", type: "start", label: "Start", next: [{ to: "s2", label: "" }] },
        { id: "s2", type: "decision", label: "Cart empty?", next: [{ to: "s3", label: "No" }, { to: "end", label: "Yes" }] },
        { id: "s3", type: "action", label: "Pay (card)", next: [{ to: "end", label: "" }] },
        { id: "end", type: "end", label: "Done", next: [] },
      ],
    },
    dfd: {
      externalEntities: ["Customer", "Bank"],
      level0: { flows: [{ from: "Customer", to: "System", data: "order" }, { from: "System", to: "Bank", data: "payment" }] },
      level1: {
        processes: [{ id: "1.0", name: "Manage orders", covers: ["FR-2"] }],
        stores: [{ id: "D1", name: "Orders" }],
        flows: [
          { from: "Customer", to: "1.0", data: "order" },
          { from: "1", to: "D1", data: "save" },
          { from: "Manage orders", to: "Courier", data: "dispatch" },
        ],
      },
    },
  },
  sequences: [
    {
      title: "Place order",
      covers: ["FR-2"],
      participants: [
        { name: "Customer", kind: "actor" },
        { name: "API", kind: "participant" },
        { name: "DB", kind: "database" },
      ],
      steps: [
        { from: "Customer", to: "API", message: "POST /orders; total: 10 #1", kind: "sync" },
        { from: "API", to: "DB", message: "INSERT", kind: "sync" },
        { from: "DB", to: "API", message: "ok", kind: "return" },
        { from: "API", to: "Mailer", message: "send email", kind: "async" },
      ],
    },
  ],
  deployment: {
    nodes: [
      { id: "client", name: "Browser", kind: "device", hosts: ["web"] },
      { id: "app", name: "App Server", kind: "server", hosts: ["api"] },
      { id: "dbs", name: "DB Server", kind: "database", hosts: [] },
    ],
    links: [
      { from: "client", to: "app", protocol: "HTTPS" },
      { from: "app", to: "dbs", protocol: "TCP 5432" },
      { from: "app", to: "nowhere", protocol: "x" },
    ],
    covers: [],
  },
};

const requirements = {
  functional_requirements: [
    { id: "FR-1", priority: "High", description: "Register" },
    { id: "FR-2", priority: "High", description: "Order" },
    { id: "FR-3", priority: "Low", description: "Wishlist" },
  ],
  non_functional_requirements: [{ id: "NFR-1", priority: "High", description: "Fast" }],
};

const noRawQuotesInLabels = (code) => {
  // every double quote must be part of a balanced "..." pair on its line
  code.split("\n").forEach((line) => assert.equal((line.match(/"/g) || []).length % 2, 0, `unbalanced quotes: ${line}`));
};

test("architecture diagram escapes labels and drops unknown connections", () => {
  const code = m.architectureDiagram(design.architecture);
  assert.match(code, /^flowchart LR/);
  assert.match(code, /subgraph tier_client/);
  assert.match(code, /#quot;App#quot;/);
  assert.match(code, /#lt;Server#gt;/);
  assert.match(code, /<br\/>React/);
  assert.ok(!code.includes("ghost"));
  assert.ok(!/\bend\[/.test(code), "reserved word 'end' must not be used as a raw node id");
  noRawQuotesInLabels(code);
});

test("ER diagram uses keys, quoted labels and skips unknown entities", () => {
  const code = m.erDiagram(design.dataModel);
  assert.match(code, /^erDiagram/);
  assert.match(code, /uuid id PK "primary 'key'"/);
  assert.match(code, /string email UK/);
  assert.match(code, /uuid userId FK/);
  assert.match(code, /User \|\|--o\{ Order : "places"/);
  assert.ok(!code.includes("Ghost"));
  noRawQuotesInLabels(code);
});

test("class diagram converts generics and strips colons from labels", () => {
  const code = m.classDiagram(design.classes);
  assert.match(code, /<<service>>/);
  assert.match(code, /-Repository~Order~ repo/);
  assert.match(code, /\+placeOrder\(userId: string, items: List~Item~\) Promise~Order~/);
  assert.match(code, /OrderService \.\.> Order : manages orders/);
  assert.ok(!code.includes("Nobody"));
});

test("use case diagram links known actors only and draws includes", () => {
  const code = m.useCaseDiagram(design.behaviour);
  assert.match(code, /subgraph sys\["Shop"\]/);
  assert.match(code, /actor_Customer --- uc_UC_1/);
  assert.match(code, /uc_UC_1 -\.->\|"«include»"\| uc_UC_2/);
  assert.ok(!code.includes("Stranger"));
  noRawQuotesInLabels(code);
});

test("activity diagram never emits a bare 'end' node id", () => {
  const code = m.activityDiagram(design.behaviour.activity);
  assert.match(code, /^flowchart TD/);
  assert.match(code, /s_s2\{"Cart empty\?"\}/);
  assert.match(code, /s_s2 -->\|"Yes"\| s_end/);
  assert.ok(!/^\s*end\b/m.test(code.replace(/^\s*end$/gm, "")), "no node named end");
  noRawQuotesInLabels(code);
});

test("DFD level 0 and 1 resolve processes, stores and unknown externals", () => {
  const l0 = m.dfdLevel0(design.behaviour);
  assert.match(l0, /e_Customer -->\|"order"\| p0/);
  assert.match(l0, /p0 -->\|"payment"\| e_Bank/);
  const l1 = m.dfdLevel1(design.behaviour);
  assert.match(l1, /p1\(\("1\.0<br\/>Manage orders"\)\)/);
  assert.match(l1, /d1\[\("D1: Orders"\)\]/);
  assert.match(l1, /p1 -->\|"save"\| d1/, "process id '1' resolves to 1.0");
  assert.match(l1, /p1 -->\|"dispatch"\| e_Courier/, "unknown target becomes an external entity");
});

test("sequence diagram aliases participants and sanitises messages", () => {
  const code = m.sequenceDiagram(design.sequences[0]);
  assert.match(code, /actor P1 as Customer/);
  assert.match(code, /participant P3 as DB \(DB\)/);
  assert.match(code, /P1->>P2: POST \/orders, total - 10 ,1/);
  assert.match(code, /P3-->>P2: ok/);
  assert.match(code, /participant P4 as Mailer/, "unknown participant is declared");
  assert.match(code, /P2-\)P4: send email/);
});

test("deployment diagram nests hosted components and drops unknown links", () => {
  const code = m.deploymentDiagram(design.deployment, design.architecture);
  assert.match(code, /subgraph n_client\["Browser «device»"\]/);
  assert.match(code, /n_client__web\["Web #quot;App#quot; \(React\)"\]/);
  assert.match(code, /n_dbs\[\("DB Server «database»"\)\]/);
  assert.match(code, /n_app -->\|"TCP 5432"\| n_dbs/);
  assert.ok(!code.includes("nowhere"));
});

test("SQL schema quotes reserved table names and orders by foreign keys", () => {
  const { language, code } = schemaCode(design.dataModel, design.database);
  assert.equal(language, "sql");
  assert.match(code, /CREATE TABLE "user"/);
  assert.match(code, /FOREIGN KEY \("user_id"\) REFERENCES "user"\("id"\)/);
  assert.ok(code.indexOf('CREATE TABLE "user"') < code.indexOf('CREATE TABLE "order"'));
  const mysql = schemaCode(design.dataModel, { type: "sql", engine: "MySQL" }).code;
  assert.match(mysql, /CREATE TABLE `order`/);
  assert.match(mysql, /CHAR\(36\)/);
});

test("Mongo schema drops id primary key and uses refs for foreign keys", () => {
  const { language, code } = schemaCode(design.dataModel, { type: "nosql", engine: "MongoDB" });
  assert.equal(language, "javascript");
  assert.ok(!/\bid: \{/.test(code));
  assert.match(code, /userId: \{ type: Schema\.Types\.ObjectId, ref: "User", required: true \}/);
  assert.match(code, /mongoose\.model\("Order", OrderSchema\)/);
});

test("sanitizeCovers normalises IDs and removes invented ones", () => {
  const stats = { removed: 0 };
  const out = sanitizeCovers({ a: { covers: ["fr1", "FR-2", "FR-99", "NFR 1", "FR-2"] }, b: [{ covers: ["X"] }] }, new Set(["FR-1", "FR-2", "NFR-1"]), stats);
  assert.deepEqual(out.a.covers, ["FR-1", "FR-2", "NFR-1"]);
  assert.deepEqual(out.b[0].covers, []);
  assert.equal(stats.removed, 2);
  assert.equal(normalizeId("nfr-03"), "NFR-3");
});

test("rationale-only links do not count as coverage", () => {
  const cov = computeCoverage(
    { architecture: { rationale: [{ point: "Simple", covers: ["FR-1", "FR-2", "FR-3", "NFR-1"] }], components: [] } },
    requirements
  );
  assert.equal(cov.covered, 0);
  assert.equal(cov.rows[0].links.length, 1, "link is still listed for context");
});

test("coverage lists uncovered requirements", () => {
  const cov = computeCoverage(design, requirements);
  assert.equal(cov.total, 4);
  // NFR-1 is only cited by the architecture rationale, which doesn't count as coverage
  assert.deepEqual(cov.uncovered, ["FR-3", "NFR-1"]);
  assert.equal(cov.percent, 50);
  assert.ok(cov.rows.find((r) => r.id === "FR-2").links.some((l) => l.section === "Sequence"));
});

test("consistency warnings catch references to missing entities", () => {
  const w = consistencyWarnings(design);
  assert.ok(w.some((x) => x.includes("Ghost")));
  assert.ok(w.some((x) => x.includes("Invoice")));
  assert.ok(w.some((x) => x.includes("Entity User has no matching class")));
});

test("buildDiagrams keeps user edits unless that section was regenerated", () => {
  const first = buildDiagrams(design, {}, new Set(), []);
  const edited = { ...first, er: { code: "erDiagram\n  A {\n    int id PK\n  }", edited: true } };
  assert.equal(buildDiagrams(design, edited, new Set(["architecture"]), []).er.edited, true);
  assert.equal(buildDiagrams(design, edited, new Set(["dataModel"]), []).er.edited, false);
  assert.equal(first.sequences.length, 1);
});

test("schemas tolerate sloppy fields but reject empty essentials", () => {
  const ok = schemas.dataModelStep.safeParse({
    entities: [{ name: "User", fields: [{ name: "id", type: "UUID", pk: "yes" }] }],
    relationships: [{ from: "User", to: "Order", cardinality: "1:N" }],
  });
  assert.ok(ok.success);
  assert.equal(ok.data.entities[0].fields[0].type, "uuid");
  assert.equal(ok.data.entities[0].fields[0].pk, false);
  assert.equal(ok.data.relationships[0].cardinality, "one-to-many");
  assert.equal(schemas.dataModelStep.safeParse({ entities: [] }).success, false);
});

// ─── editing (forms + AI edit) ─────────────────────────────────────────
const editing = require("../src/services/design/editing");

test("editing an entity rebuilds the ER diagram, schema and coverage, replacing hand-written code", () => {
  const diagrams = buildDiagrams(design, {}, new Set(), []);
  diagrams.er = { code: "erDiagram\n  HAND {}", edited: true };
  diagrams.class = { code: "classDiagram\n  class Hand", edited: true };
  const dataModel = JSON.parse(JSON.stringify(design.dataModel));
  dataModel.entities.push({
    name: "Wishlist",
    covers: ["fr3", "FR-99"],
    fields: [{ name: "id", type: "uuid", pk: true, fk: null, required: true, unique: true, note: "" }],
  });
  const out = editing.applyEdit({ design, diagrams, requirements, targetKey: "dataModel", value: dataModel });
  assert.match(out.diagrams.er.code, /Wishlist/);
  assert.equal(out.diagrams.er.edited, false);
  assert.equal(out.diagrams.class.code, "classDiagram\n  class Hand", "unrelated hand edits are kept");
  assert.deepEqual(out.value.entities.at(-1).covers, ["FR-3"], "IDs are normalised and invented ones dropped");
  assert.ok(out.coverage.rows.find((r) => r.id === "FR-3").links.some((l) => l.label === "Wishlist"));
  assert.match(out.schemaCode.code, /wishlist/i);
  assert.ok(out.warnings.some((w) => /1 unknown requirement reference/.test(w)));
  assert.equal(design.dataModel.entities.length, 2, "input design is not mutated");
});

test("editing rejects invalid values with a readable message", () => {
  assert.throws(
    () => editing.applyEdit({ design, diagrams: {}, requirements, targetKey: "api", value: { endpoints: [] } }),
    (e) => e.status === 400 && /API endpoints is not valid/.test(e.message)
  );
  assert.throws(() => editing.applyEdit({ design, diagrams: {}, requirements, targetKey: "nope", value: {} }), (e) => e.status === 400);
  assert.throws(
    () => editing.applyEdit({ design, diagrams: {}, requirements, targetKey: "sequence", index: 5, value: design.sequences[0] }),
    /Unknown sequence/
  );
});

test("picked behaviour parts and indexed sequences only replace their own slice", () => {
  const diagrams = buildDiagrams(design, {}, new Set(), []);
  const activity = { activity: { ...design.behaviour.activity, name: "Express checkout" } };
  const a = editing.applyEdit({ design, diagrams, requirements, targetKey: "activity", value: activity });
  assert.equal(a.design.behaviour.activity.name, "Express checkout");
  assert.deepEqual(a.design.behaviour.useCases, design.behaviour.useCases);

  const seq = { ...design.sequences[0], title: "Checkout flow" };
  const s = editing.applyEdit({ design, diagrams, requirements, targetKey: "sequence", index: 0, value: seq });
  assert.equal(s.diagrams.sequences[0].title, "Checkout flow");
  assert.equal(editing.readTarget(s.design, editing.TARGETS.sequence, 0).title, "Checkout flow");
});

test("every diagram maps to an editable part and the AI prompt carries the instruction", () => {
  Object.values(editing.DIAGRAM_TARGET).forEach((t) => assert.ok(editing.TARGETS[t]));
  const p = editing.editPrompt({
    diagramKey: "er",
    target: editing.TARGETS.dataModel,
    current: design.dataModel,
    instruction: "Add a Wishlist entity",
    design,
    requirements,
  });
  assert.match(p.user, /Add a Wishlist entity/);
  assert.match(p.user, /FR-3/);
  assert.match(p.user, /entity-relationship/);
});
