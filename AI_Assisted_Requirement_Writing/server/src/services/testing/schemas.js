const { z } = require("zod");

const text = (fallback = "") => z.string().trim().catch(fallback);
const list = (item) => z.array(item).catch([]);
const ids = z.array(z.string().trim()).catch([]);
const oneOf = (values, fallback) =>
  z
    .string()
    .transform((s) => {
      const v = s.trim().toLowerCase();
      return values.includes(v) ? v : fallback;
    })
    .catch(fallback);

const acceptanceStep = z.object({
  cases: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        requirementIds: ids,
        title: z.string().trim().min(1),
        type: oneOf(["functional", "negative", "security", "performance", "usability", "reliability"], "functional"),
        priority: oneOf(["high", "medium", "low"], "medium"),
        preconditions: text(),
        given: text(),
        when: text(),
        then: text(),
        automatable: z.boolean().catch(true),
      })
    )
    .min(1),
});

const testFilesStep = z.object({
  files: z
    .array(
      z.object({
        path: z.string().trim().min(1),
        targets: list(z.string().trim()),
        covers: ids,
        content: z.string().min(20),
        tests: list(z.object({ name: z.string().trim().min(1), covers: ids, caseIds: ids })),
      })
    )
    .min(1),
});

const repairStep = z.object({ content: z.string().min(20) });

const failureStep = z.object({
  analyses: list(
    z.object({
      testId: z.string().trim().min(1),
      verdict: oneOf(["code-bug", "test-bug", "environment"], "code-bug"),
      explanation: text(),
      relatedFindingId: z.string().trim().nullable().catch(null),
      requirementIds: ids,
      fix: text(),
    })
  ),
});

module.exports = { acceptanceStep, testFilesStep, repairStep, failureStep };
