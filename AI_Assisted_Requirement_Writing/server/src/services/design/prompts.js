/*
 * Prompts for the design pipeline. Each step gets only the context it needs and the exact
 * JSON shape to return. Diagrams are NOT requested here: the server builds Mermaid code
 * from this structured output, so syntax is always valid and diagrams stay consistent.
 */

const ARCHITECT =
  "You are a senior software architect writing the design section of a software design document " +
  "for a university final-year project. Be concrete and realistic for the given requirements; " +
  "do not over-engineer. Reply with ONE JSON object only, no markdown, no commentary.";

const COVER_RULE =
  'Every "covers" array must contain only requirement IDs from the list above (for example "FR-2", "NFR-1"). ' +
  "Never invent IDs. Use an empty array if nothing applies.";

const formatRequirements = (requirements) => {
  const fr = requirements.functional_requirements || [];
  const nfr = requirements.non_functional_requirements || [];
  const line = (r) => `${r.id} [${r.priority}] (${r.category}) ${r.description}`;
  return [
    "FUNCTIONAL REQUIREMENTS:",
    ...fr.map(line),
    "",
    "NON-FUNCTIONAL REQUIREMENTS:",
    ...nfr.map(line),
  ].join("\n");
};

const context = ({ projectName, domain, requirements }) =>
  `Project: ${projectName}\nDomain: ${domain || "general"}\n\n${formatRequirements(requirements)}`;

const brief = (obj) => JSON.stringify(obj);

// Step 1
const architecturePrompt = (input) => ({
  system: ARCHITECT,
  user: `${context(input)}

Recommend the system architecture, technology stack and database.
- "style": one of Layered Monolith, Modular Monolith, Microservices, Serverless, Client-Server (pick what fits the size of these requirements).
- "rationale": 3-5 points; each point should cite the requirements that drove it in "covers" (NFRs especially).
- "alternatives": 2 styles you rejected and why.
- "components": 4-9 building blocks. "id" is a short lowercase slug (e.g. "web", "api", "auth", "db"). "type" is one of client, gateway, service, database, cache, queue, storage, external, infrastructure.
- "connections": how components talk ("from"/"to" are component ids).
- "techStack.layers": Frontend, Backend, Database, Infrastructure/DevOps, Testing (2-4 choices per layer, each with a one-sentence reason).
- "database.type": "sql" or "nosql"; "engine": e.g. PostgreSQL, MySQL, MongoDB. Choose what best fits the data and NFRs.
${COVER_RULE}

Return exactly this shape:
{"architecture":{"style":"","summary":"","rationale":[{"point":"","covers":["NFR-1"]}],"alternatives":[{"style":"","reasonRejected":""}],"components":[{"id":"api","name":"","type":"service","description":"","technology":"","covers":["FR-1"]}],"connections":[{"from":"web","to":"api","label":"REST/HTTPS"}]},"techStack":{"layers":[{"layer":"Frontend","choices":[{"name":"","purpose":"","reason":"","covers":[]}]}]},"database":{"type":"sql","engine":"","reason":"","covers":[]}}`,
});

// Step 2
const dataModelPrompt = (input, arch) => ({
  system: ARCHITECT,
  user: `${context(input)}

Chosen database: ${arch.database.engine} (${arch.database.type}).
Architecture: ${arch.architecture.style}.

Design the data model.
- 4-10 entities. "name" is PascalCase singular (User, Order). Every entity has a primary key field (pk: true).
- Field "name" is camelCase. Field "type" is one of: string, text, int, decimal, boolean, date, datetime, uuid, json, enum, objectid.
- Foreign keys: set "fk" to "Entity.field" (e.g. "User.id"), otherwise null.
- "relationships": "from"/"to" are entity names; "cardinality" is one-to-one, one-to-many or many-to-many (from the "from" side); "label" is a short verb (places, contains).
- Add createdAt/updatedAt where useful. Do not add entities the requirements don't need.
${COVER_RULE}

Return exactly this shape:
{"entities":[{"name":"User","description":"","covers":["FR-1"],"fields":[{"name":"id","type":"uuid","pk":true,"fk":null,"required":true,"unique":true,"note":""}]}],"relationships":[{"from":"User","to":"Order","cardinality":"one-to-many","label":"places"}]}`,
});

// Step 3
const apiClassPrompt = (input, arch, dataModel) => ({
  system: ARCHITECT,
  user: `${context(input)}

Architecture: ${arch.architecture.style}. Backend: ${
    (arch.techStack.layers.find((l) => /back/i.test(l.layer))?.choices || []).map((c) => c.name).join(", ") || "unspecified"
  }.
Entities: ${brief(dataModel.entities.map((e) => ({ name: e.name, fields: e.fields.map((f) => f.name) })))}

Design the REST API and the class structure.
- "endpoints": 8-20 REST endpoints covering every functional requirement. "path" like /api/orders/:id. "entity" is the main entity name. "request"/"response" are one-line summaries.
- "classes": domain entity classes (one per entity above, same names) plus the main controller and service classes (e.g. OrderController, OrderService). Attributes use the entity fields. Methods have "params" like "orderId: string" and a "returns" type.
- "classRelations": "from"/"to" are class names; "type" is association, inheritance, composition, aggregation or dependency.
${COVER_RULE}

Return exactly this shape:
{"endpoints":[{"method":"POST","path":"/api/auth/register","summary":"","auth":false,"request":"","response":"","entity":"User","covers":["FR-1"]}],"classes":[{"name":"User","stereotype":"entity","attributes":[{"name":"email","type":"String","visibility":"-"}],"methods":[{"name":"register","params":"email: string, password: string","returns":"User","visibility":"+"}],"covers":["FR-1"]}],"classRelations":[{"from":"OrderService","to":"Order","type":"dependency","label":"manages"}]}`,
});

// Step 4
const behaviourPrompt = (input) => ({
  system: ARCHITECT,
  user: `${context(input)}

Describe the system's behaviour for UML and structured-analysis diagrams.
- "systemName": short name of the system.
- "actors": the human and external-system actors (2-5).
- "useCases": 6-14 use cases. "id" like UC-1. "actors" lists actor names. "includes"/"extends" list other use case ids (optional).
- "activity": the single most important end-to-end workflow as 6-14 steps. Exactly one step with type "start" and at least one with type "end". Types: start, end, action, decision. "next" lists the following step ids; decisions have 2+ "next" items with labels such as "Yes"/"No". Every step except end steps must have at least one "next".
- "dfd.externalEntities": external entities for the data flow diagram (usually the actors and outside systems).
- "dfd.level0.flows": context diagram flows between external entities and the system; use "System" as the name of the system process.
- "dfd.level1.processes": 4-7 processes with ids "1.0", "2.0", ...; "stores": data stores with ids "D1", "D2", ...; "flows": data flows whose "from"/"to" are external entity names, process ids or store ids.
${COVER_RULE}

Return exactly this shape:
{"systemName":"","actors":[{"name":"Customer","description":""}],"useCases":[{"id":"UC-1","name":"","actors":["Customer"],"covers":["FR-1"],"includes":[],"extends":[]}],"activity":{"name":"","covers":[],"steps":[{"id":"s1","type":"start","label":"Start","next":[{"to":"s2","label":""}]}]},"dfd":{"externalEntities":["Customer"],"level0":{"flows":[{"from":"Customer","to":"System","data":""}]},"level1":{"processes":[{"id":"1.0","name":"","covers":[]}],"stores":[{"id":"D1","name":""}],"flows":[{"from":"Customer","to":"1.0","data":""}]}}}`,
});

// Step 5
const sequenceDeployPrompt = (input, arch, dataModel, keyRequirements) => ({
  system: ARCHITECT,
  user: `${context(input)}

Components: ${brief(arch.architecture.components.map((c) => ({ id: c.id, name: c.name, type: c.type, technology: c.technology })))}
Entities: ${dataModel.entities.map((e) => e.name).join(", ")}

1) Write one sequence diagram for EACH of these key requirements: ${keyRequirements.map((r) => r.id).join(", ")}.
- "participants": 3-6, in left-to-right order; the user is kind "actor", databases are kind "database".
- "steps": 5-14 messages in order; "from"/"to" are participant names; "kind" is sync, async or return (use return for responses).
- "covers": the requirement the diagram illustrates.
2) Describe the production deployment.
- "nodes": 3-7 deployment nodes (user device, CDN, web/app servers or containers, database server, cloud services). "hosts" lists the component ids running on that node.
- "links": network links between node ids with a protocol (HTTPS, TCP 5432, ...).
- "covers": NFRs addressed by the deployment (availability, scalability, security).
${COVER_RULE}

Return exactly this shape:
{"sequences":[{"title":"","covers":["FR-1"],"participants":[{"name":"Customer","kind":"actor"}],"steps":[{"from":"Customer","to":"Web App","message":"","kind":"sync"}]}],"deployment":{"nodes":[{"id":"client","name":"User Browser","kind":"device","hosts":["web"]}],"links":[{"from":"client","to":"app","protocol":"HTTPS"}],"covers":["NFR-1"]}}`,
});

module.exports = {
  ARCHITECT,
  COVER_RULE,
  formatRequirements,
  architecturePrompt,
  dataModelPrompt,
  apiClassPrompt,
  behaviourPrompt,
  sequenceDeployPrompt,
};
