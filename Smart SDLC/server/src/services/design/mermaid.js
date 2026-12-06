/*
 * Structured design JSON → Mermaid diagram code.
 *
 * All identifiers are generated (never taken raw from the model) and all labels are escaped,
 * so the output is valid Mermaid regardless of what text the model produced.
 */

// ─── helpers ───────────────────────────────────────────────────────────
const clean = (s = "") => String(s ?? "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();

/** Label inside double quotes in flowcharts. */
const q = (s = "") =>
  `"${clean(s).replace(/"/g, "#quot;").replace(/</g, "#lt;").replace(/>/g, "#gt;") || " "}"`;

/** Identifier-safe token. */
const token = (s = "", fallback = "x") => {
  const t = clean(s).replace(/[^A-Za-z0-9_]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
  return t || fallback;
};

/** Gives every distinct key a unique, prefixed node id. */
const idRegistry = (prefix) => {
  const byKey = new Map();
  const used = new Set();
  return (key) => {
    const k = clean(key).toLowerCase();
    if (byKey.has(k)) return byKey.get(k);
    let id = `${prefix}_${token(key)}`;
    let n = 2;
    while (used.has(id)) id = `${prefix}_${token(key)}_${n++}`;
    used.add(id);
    byKey.set(k, id);
    return id;
  };
};

const lowerKey = (s) => clean(s).toLowerCase();

// ─── architecture (component diagram) ─────────────────────────────────
const TIERS = [
  { key: "client", label: "Client Tier", types: ["client"] },
  { key: "app", label: "Application Tier", types: ["gateway", "service"] },
  { key: "data", label: "Data Tier", types: ["database", "cache", "storage", "queue"] },
  { key: "ext", label: "External Services", types: ["external"] },
  { key: "infra", label: "Infrastructure", types: ["infrastructure"] },
];

const componentShape = (type, label) => {
  switch (type) {
    case "client":
      return `([${label}])`;
    case "database":
    case "cache":
    case "storage":
      return `[(${label})]`;
    case "queue":
      return `[[${label}]]`;
    case "external":
      return `{{${label}}}`;
    default:
      return `[${label}]`;
  }
};

const architectureDiagram = (architecture) => {
  const comps = architecture?.components || [];
  const nodeId = idRegistry("c");
  const lookup = new Map();
  comps.forEach((c) => {
    const id = nodeId(c.id);
    lookup.set(lowerKey(c.id), id);
    lookup.set(lowerKey(c.name), id);
  });

  const lines = ["flowchart LR"];
  TIERS.forEach((tier) => {
    const members = comps.filter((c) => tier.types.includes(c.type));
    if (!members.length) return;
    lines.push(`  subgraph tier_${tier.key}[${q(tier.label)}]`);
    members.forEach((c) => {
      const label = q(c.technology ? `${c.name}<br/>${c.technology}` : c.name).replace(/#lt;br\/#gt;/g, "<br/>");
      lines.push(`    ${lookup.get(lowerKey(c.id))}${componentShape(c.type, label)}`);
    });
    lines.push("  end");
  });
  (architecture?.connections || []).forEach((conn) => {
    const a = lookup.get(lowerKey(conn.from));
    const b = lookup.get(lowerKey(conn.to));
    if (!a || !b) return;
    lines.push(conn.label ? `  ${a} -->|${q(conn.label)}| ${b}` : `  ${a} --> ${b}`);
  });
  return lines.join("\n");
};

// ─── ER diagram ────────────────────────────────────────────────────────
const ER_CARD = {
  "one-to-one": "||--||",
  "one-to-many": "||--o{",
  "many-to-many": "}o--o{",
};

const erDiagram = (dataModel) => {
  const entities = dataModel?.entities || [];
  const names = new Map(entities.map((e) => [lowerKey(e.name), token(e.name, "Entity")]));
  const lines = ["erDiagram"];

  entities.forEach((e) => {
    lines.push(`  ${names.get(lowerKey(e.name))} {`);
    e.fields.forEach((f) => {
      const keys = [f.pk && "PK", f.fk && "FK", f.unique && !f.pk && "UK"].filter(Boolean).join(", ");
      const note = clean(f.note).replace(/"/g, "'");
      lines.push(
        `    ${token(f.type, "string")} ${token(f.name, "field")}${keys ? ` ${keys}` : ""}${note ? ` "${note}"` : ""}`
      );
    });
    lines.push("  }");
  });

  (dataModel?.relationships || []).forEach((r) => {
    const a = names.get(lowerKey(r.from));
    const b = names.get(lowerKey(r.to));
    if (!a || !b) return;
    const label = clean(r.label || "has").replace(/"/g, "'") || "has";
    lines.push(`  ${a} ${ER_CARD[r.cardinality] || ER_CARD["one-to-many"]} ${b} : "${label}"`);
  });
  return lines.join("\n");
};

// ─── class diagram ─────────────────────────────────────────────────────
/** Types/params in class members: generics use ~ in Mermaid; strip characters that break parsing. */
const memberText = (s = "") =>
  clean(s)
    .replace(/</g, "~")
    .replace(/>/g, "~")
    .replace(/[{}()"`;#]/g, "")
    .trim();

const CLASS_REL = {
  inheritance: (from, to) => `${to} <|-- ${from}`,
  composition: (from, to) => `${from} *-- ${to}`,
  aggregation: (from, to) => `${from} o-- ${to}`,
  dependency: (from, to) => `${from} ..> ${to}`,
  association: (from, to) => `${from} --> ${to}`,
};

const classDiagram = (apiClass) => {
  const classes = apiClass?.classes || [];
  const names = new Map(classes.map((c) => [lowerKey(c.name), token(c.name, "Class")]));
  const lines = ["classDiagram"];

  classes.forEach((c) => {
    lines.push(`  class ${names.get(lowerKey(c.name))} {`);
    lines.push(`    <<${c.stereotype}>>`);
    (c.attributes || []).forEach((a) => {
      const type = memberText(a.type).replace(/\s+/g, "") || "String";
      lines.push(`    ${a.visibility}${type} ${token(a.name, "attr")}`);
    });
    (c.methods || []).forEach((m) => {
      const ret = memberText(m.returns).replace(/\s+/g, "");
      lines.push(`    ${m.visibility}${token(m.name, "method")}(${memberText(m.params)})${ret ? ` ${ret}` : ""}`);
    });
    lines.push("  }");
  });

  (apiClass?.classRelations || []).forEach((r) => {
    const a = names.get(lowerKey(r.from));
    const b = names.get(lowerKey(r.to));
    if (!a || !b || a === b) return;
    const label = clean(r.label).replace(/[:"]/g, "");
    lines.push(`  ${(CLASS_REL[r.type] || CLASS_REL.association)(a, b)}${label ? ` : ${label}` : ""}`);
  });
  return lines.join("\n");
};

// ─── use case diagram (flowchart) ─────────────────────────────────────
const useCaseDiagram = (behaviour) => {
  const actorId = idRegistry("actor");
  const ucId = idRegistry("uc");
  const lines = ["flowchart LR"];
  const actors = behaviour?.actors || [];
  const useCases = behaviour?.useCases || [];

  actors.forEach((a) => lines.push(`  ${actorId(a.name)}((${q(a.name)}))`));
  lines.push(`  subgraph sys[${q(behaviour?.systemName || "System")}]`);
  lines.push("    direction TB");
  useCases.forEach((u) => lines.push(`    ${ucId(u.id)}([${q(`${u.id}: ${u.name}`)}])`));
  lines.push("  end");

  const knownActors = new Set(actors.map((a) => lowerKey(a.name)));
  const knownUc = new Set(useCases.map((u) => lowerKey(u.id)));
  useCases.forEach((u) => {
    (u.actors || []).forEach((a) => {
      if (knownActors.has(lowerKey(a))) lines.push(`  ${actorId(a)} --- ${ucId(u.id)}`);
    });
    (u.includes || []).forEach((t) => {
      if (knownUc.has(lowerKey(t))) lines.push(`  ${ucId(u.id)} -.->|${q("«include»")}| ${ucId(t)}`);
    });
    (u.extends || []).forEach((t) => {
      if (knownUc.has(lowerKey(t))) lines.push(`  ${ucId(u.id)} -.->|${q("«extend»")}| ${ucId(t)}`);
    });
  });
  lines.push("  classDef actorNode fill:#e8f0fe,stroke:#185fa5,color:#0f2040");
  if (actors.length) lines.push(`  class ${actors.map((a) => actorId(a.name)).join(",")} actorNode`);
  return lines.join("\n");
};

// ─── activity diagram (flowchart) ─────────────────────────────────────
const activityDiagram = (activity) => {
  const stepId = idRegistry("s");
  const steps = activity?.steps || [];
  const known = new Set(steps.map((s) => lowerKey(s.id)));
  const lines = ["flowchart TD"];
  const starts = [];
  const ends = [];

  steps.forEach((s) => {
    const id = stepId(s.id);
    if (s.type === "start") {
      starts.push(id);
      lines.push(`  ${id}((${q(s.label || "Start")}))`);
    } else if (s.type === "end") {
      ends.push(id);
      lines.push(`  ${id}(((${q(s.label || "End")})))`);
    } else if (s.type === "decision") {
      lines.push(`  ${id}{${q(s.label)}}`);
    } else {
      lines.push(`  ${id}(${q(s.label)})`);
    }
  });
  steps.forEach((s) => {
    (s.next || []).forEach((n) => {
      if (!known.has(lowerKey(n.to))) return;
      lines.push(n.label ? `  ${stepId(s.id)} -->|${q(n.label)}| ${stepId(n.to)}` : `  ${stepId(s.id)} --> ${stepId(n.to)}`);
    });
  });
  lines.push("  classDef terminal fill:#0f2040,stroke:#0f2040,color:#ffffff");
  if (starts.length || ends.length) lines.push(`  class ${[...starts, ...ends].join(",")} terminal`);
  return lines.join("\n");
};

// ─── data flow diagrams ────────────────────────────────────────────────
const dfdLevel0 = (behaviour) => {
  const dfd = behaviour?.dfd || {};
  const extId = idRegistry("e");
  const lines = ["flowchart LR"];
  const systemNames = new Set(["system", lowerKey(behaviour?.systemName)]);
  const declared = new Set();
  const node = (name) => {
    if (systemNames.has(lowerKey(name))) return "p0";
    const id = extId(name);
    if (!declared.has(id)) {
      declared.add(id);
      lines.push(`  ${id}[${q(name)}]`);
    }
    return id;
  };

  lines.push(`  p0((${q(`0<br/>${behaviour?.systemName || "System"}`)}))`.replace(/#lt;br\/#gt;/, "<br/>"));
  (dfd.externalEntities || []).forEach(node);
  (dfd.level0?.flows || []).forEach((f) => {
    const a = node(f.from);
    const b = node(f.to);
    if (a === b) return;
    lines.push(f.data ? `  ${a} -->|${q(f.data)}| ${b}` : `  ${a} --> ${b}`);
  });
  lines.push("  classDef process fill:#e8f0fe,stroke:#185fa5,color:#0f2040");
  lines.push("  class p0 process");
  return lines.join("\n");
};

const dfdLevel1 = (behaviour) => {
  const dfd = behaviour?.dfd || {};
  const l1 = dfd.level1 || {};
  const lines = ["flowchart LR"];
  const lookup = new Map();
  const extId = idRegistry("e");
  const procIds = [];

  (l1.processes || []).forEach((p, i) => {
    const id = `p${i + 1}`;
    procIds.push(id);
    lines.push(`  ${id}((${q(`${p.id}<br/>${p.name}`)}))`.replace(/#lt;br\/#gt;/, "<br/>"));
    lookup.set(lowerKey(p.id), id);
    lookup.set(lowerKey(p.id).replace(/\.0$/, ""), id);
    lookup.set(lowerKey(p.name), id);
  });
  (l1.stores || []).forEach((s, i) => {
    const id = `d${i + 1}`;
    lines.push(`  ${id}[(${q(`${s.id}: ${s.name}`)})]`);
    lookup.set(lowerKey(s.id), id);
    lookup.set(lowerKey(s.name), id);
  });
  const node = (name) => {
    const hit = lookup.get(lowerKey(name));
    if (hit) return hit;
    const id = extId(name);
    lookup.set(lowerKey(name), id);
    lines.push(`  ${id}[${q(name)}]`);
    return id;
  };
  (dfd.externalEntities || []).forEach(node);
  (l1.flows || []).forEach((f) => {
    const a = node(f.from);
    const b = node(f.to);
    if (a === b) return;
    lines.push(f.data ? `  ${a} -->|${q(f.data)}| ${b}` : `  ${a} --> ${b}`);
  });
  lines.push("  classDef process fill:#e8f0fe,stroke:#185fa5,color:#0f2040");
  if (procIds.length) lines.push(`  class ${procIds.join(",")} process`);
  return lines.join("\n");
};

// ─── sequence diagrams ─────────────────────────────────────────────────
const seqText = (s = "") => clean(s).replace(/[;#]/g, ",").replace(/:/g, " -") || " ";
const SEQ_ARROW = { sync: "->>", async: "-)", return: "-->>" };

const sequenceDiagram = (sequence) => {
  const lines = ["sequenceDiagram", "  autonumber"];
  const ids = new Map();
  const add = (name, kind = "participant") => {
    const k = lowerKey(name);
    if (ids.has(k)) return ids.get(k);
    const id = `P${ids.size + 1}`;
    ids.set(k, id);
    const alias = seqText(name);
    lines.push(kind === "actor" ? `  actor ${id} as ${alias}` : `  participant ${id} as ${kind === "database" ? `${alias} (DB)` : alias}`);
    return id;
  };
  (sequence?.participants || []).forEach((p) => add(p.name, p.kind));
  (sequence?.steps || []).forEach((s) => {
    const a = add(s.from);
    const b = add(s.to);
    lines.push(`  ${a}${SEQ_ARROW[s.kind] || SEQ_ARROW.sync}${b}: ${seqText(s.message)}`);
  });
  return lines.join("\n");
};

// ─── deployment diagram ────────────────────────────────────────────────
const NODE_SHAPE = {
  database: (l) => `[(${l})]`,
  cloud: (l) => `{{${l}}}`,
  cdn: (l) => `{{${l}}}`,
  device: (l) => `([${l}])`,
};

const deploymentDiagram = (deployment, architecture) => {
  const comps = new Map((architecture?.components || []).map((c) => [lowerKey(c.id), c]));
  const nodeId = idRegistry("n");
  const lines = ["flowchart TB"];

  (deployment?.nodes || []).forEach((n) => {
    const id = nodeId(n.id);
    const hosted = (n.hosts || []).map((h) => comps.get(lowerKey(h))).filter(Boolean);
    const title = `${n.name} «${n.kind}»`;
    if (hosted.length) {
      lines.push(`  subgraph ${id}[${q(title)}]`);
      hosted.forEach((c) => lines.push(`    ${id}__${token(c.id)}[${q(c.technology ? `${c.name} (${c.technology})` : c.name)}]`));
      lines.push("  end");
    } else {
      lines.push(`  ${id}${(NODE_SHAPE[n.kind] || ((l) => `[${l}]`))(q(title))}`);
    }
  });
  const known = new Set((deployment?.nodes || []).map((n) => lowerKey(n.id)));
  (deployment?.links || []).forEach((l) => {
    if (!known.has(lowerKey(l.from)) || !known.has(lowerKey(l.to))) return;
    const a = nodeId(l.from);
    const b = nodeId(l.to);
    if (a === b) return;
    lines.push(l.protocol ? `  ${a} -->|${q(l.protocol)}| ${b}` : `  ${a} --> ${b}`);
  });
  return lines.join("\n");
};

module.exports = {
  architectureDiagram,
  erDiagram,
  classDiagram,
  useCaseDiagram,
  activityDiagram,
  dfdLevel0,
  dfdLevel1,
  sequenceDiagram,
  deploymentDiagram,
  // exported for tests
  q,
  token,
};
