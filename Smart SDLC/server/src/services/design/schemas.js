const { z } = require("zod");

/*
 * Zod schemas for each design-generation step.
 * Small things (a missing description, an unknown enum value) fall back to defaults so one
 * sloppy field doesn't fail the whole step. Structural essentials (at least one entity,
 * at least one component, ...) are required, so a useless reply triggers the retry.
 */

const text = (fallback = "") => z.string().trim().catch(fallback);
const name = z.string().trim().min(1);
const list = (item) => z.array(item).catch([]);
const ids = z.array(z.string().trim()).catch([]);
const bool = (fallback = false) => z.boolean().catch(fallback);
const oneOf = (values, fallback) =>
  z
    .string()
    .transform((s) => {
      const v = s.trim().toLowerCase();
      return values.includes(v) ? v : fallback;
    })
    .catch(fallback);

// ─── Step 1: architecture, tech stack, database choice ─────────────────
const COMPONENT_TYPES = ["client", "gateway", "service", "database", "cache", "queue", "storage", "external", "infrastructure"];

const architectureStep = z.object({
  architecture: z.object({
    style: name,
    summary: text(),
    rationale: list(z.object({ point: name, covers: ids })),
    alternatives: list(z.object({ style: name, reasonRejected: text() })),
    components: z
      .array(
        z.object({
          id: name,
          name,
          type: oneOf(COMPONENT_TYPES, "service"),
          description: text(),
          technology: text(),
          covers: ids,
        })
      )
      .min(2),
    connections: list(z.object({ from: name, to: name, label: text() })),
  }),
  techStack: z.object({
    layers: z
      .array(
        z.object({
          layer: name,
          choices: z.array(z.object({ name, purpose: text(), reason: text(), covers: ids })).min(1),
        })
      )
      .min(2),
  }),
  database: z.object({
    type: oneOf(["sql", "nosql"], "sql"),
    engine: name,
    reason: text(),
    covers: ids,
  }),
});

// ─── Step 2: data model ────────────────────────────────────────────────
const FIELD_TYPES = ["string", "text", "int", "decimal", "boolean", "date", "datetime", "uuid", "json", "enum", "objectid"];

const dataModelStep = z.object({
  entities: z
    .array(
      z.object({
        name,
        description: text(),
        covers: ids,
        fields: z
          .array(
            z.object({
              name,
              type: oneOf(FIELD_TYPES, "string"),
              pk: bool(),
              fk: z.string().trim().nullable().catch(null), // "Entity.field" or null
              required: bool(true),
              unique: bool(),
              note: text(),
            })
          )
          .min(1),
      })
    )
    .min(1),
  relationships: list(
    z.object({
      from: name,
      to: name,
      cardinality: oneOf(["one-to-one", "one-to-many", "many-to-many"], "one-to-many"),
      label: text("has"),
    })
  ),
});

// ─── Step 3: API + classes ─────────────────────────────────────────────
const apiClassStep = z.object({
  endpoints: z
    .array(
      z.object({
        method: oneOf(["get", "post", "put", "patch", "delete"], "get").transform((m) => m.toUpperCase()),
        path: name,
        summary: text(),
        auth: bool(true),
        request: text(),
        response: text(),
        entity: text(),
        covers: ids,
      })
    )
    .min(1),
  classes: z
    .array(
      z.object({
        name,
        stereotype: oneOf(["entity", "controller", "service", "repository", "utility"], "entity"),
        attributes: list(z.object({ name, type: text("String"), visibility: oneOf(["+", "-", "#"], "-") })),
        methods: list(
          z.object({ name, params: text(), returns: text("void"), visibility: oneOf(["+", "-", "#"], "+") })
        ),
        covers: ids,
      })
    )
    .min(1),
  classRelations: list(
    z.object({
      from: name,
      to: name,
      type: oneOf(["association", "inheritance", "composition", "aggregation", "dependency"], "association"),
      label: text(),
    })
  ),
});

// ─── Step 4: use cases, activity, DFD ──────────────────────────────────
const behaviourStep = z.object({
  systemName: text("System"),
  actors: z.array(z.object({ name, description: text() })).min(1),
  useCases: z
    .array(
      z.object({
        id: name,
        name,
        actors: ids,
        covers: ids,
        includes: ids,
        extends: ids,
      })
    )
    .min(1),
  activity: z.object({
    name: text("Main workflow"),
    covers: ids,
    steps: z
      .array(
        z.object({
          id: name,
          type: oneOf(["start", "end", "action", "decision"], "action"),
          label: text(),
          next: list(z.object({ to: name, label: text() })),
        })
      )
      .min(3),
  }),
  dfd: z.object({
    externalEntities: z.array(name).min(1),
    level0: z.object({ flows: z.array(z.object({ from: name, to: name, data: text() })).min(1) }),
    level1: z.object({
      processes: z.array(z.object({ id: name, name, covers: ids })).min(1),
      stores: list(z.object({ id: name, name })),
      flows: z.array(z.object({ from: name, to: name, data: text() })).min(1),
    }),
  }),
});

// ─── Step 5: sequences + deployment ────────────────────────────────────
const sequenceDeployStep = z.object({
  sequences: z
    .array(
      z.object({
        title: name,
        covers: ids,
        participants: z.array(z.object({ name, kind: oneOf(["actor", "participant", "database"], "participant") })).min(2),
        steps: z
          .array(
            z.object({
              from: name,
              to: name,
              message: name,
              kind: oneOf(["sync", "async", "return"], "sync"),
            })
          )
          .min(2),
      })
    )
    .min(1),
  deployment: z.object({
    nodes: z
      .array(
        z.object({
          id: name,
          name,
          kind: oneOf(["device", "server", "container", "database", "cloud", "cdn"], "server"),
          hosts: ids,
        })
      )
      .min(2),
    links: list(z.object({ from: name, to: name, protocol: text() })),
    covers: ids,
  }),
});

module.exports = {
  architectureStep,
  dataModelStep,
  apiClassStep,
  behaviourStep,
  sequenceDeployStep,
  FIELD_TYPES,
};
