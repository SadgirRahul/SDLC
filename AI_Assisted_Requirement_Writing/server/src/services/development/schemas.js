const { z } = require("zod");

const text = (fallback = "") => z.string().trim().catch(fallback);
const list = (item) => z.array(item).catch([]);
const ids = z.array(z.string().trim()).catch([]);
const int = z.coerce.number().int().nonnegative().catch(0);
const oneOf = (values, fallback) =>
  z
    .string()
    .transform((s) => {
      const v = s.trim().toLowerCase();
      return values.includes(v) ? v : fallback;
    })
    .catch(fallback);

// true/false that also accepts "true"/"false" strings (z.coerce.boolean would turn "false" into true)
const flag = z
  .union([z.boolean(), z.string().transform((s) => s.trim().toLowerCase() === "true")])
  .catch(false);

// Step: requirement → code map + design conformance
const codeMapStep = z.object({
  relevance: z.coerce.number().min(0).max(100).catch(50),
  summary: text(),
  requirements: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        status: oneOf(["implemented", "partial", "missing"], "missing"),
        files: list(z.string().trim()),
        evidence: text(),
        gaps: text(),
        // A recorded measurement meets the stated target (only matters for measurable targets).
        resultRecorded: flag,
      })
    )
    .min(1),
  designChecks: list(
    z.object({
      element: z.string().trim().min(1),
      kind: oneOf(["architecture", "component", "endpoint", "entity", "class", "technology"], "component"),
      status: oneOf(["matches", "deviates", "missing"], "matches"),
      detail: text(),
      files: list(z.string().trim()),
    })
  ),
});

// Step: AI code review of a batch of files
const reviewStep = z.object({
  findings: list(
    z.object({
      file: z.string().trim().min(1),
      line: int,
      endLine: int,
      severity: oneOf(["critical", "high", "medium", "low"], "medium"),
      category: oneOf(["security", "bug", "performance", "quality", "requirement", "design"], "bug"),
      title: z.string().trim().min(1),
      explanation: text(),
      requirementIds: ids,
      confirmsTool: z.string().trim().nullable().catch(null),
      suggestion: text(),
      fix: z
        .object({ before: text(), after: text() })
        .nullable()
        .catch(null),
    })
  ),
});

module.exports = { codeMapStep, reviewStep };
