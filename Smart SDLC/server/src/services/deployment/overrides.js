/*
 * Manual decisions on top of the automatic deployment checks.
 *
 * A check that failed or warned can be marked by a person, with a reason:
 *   resolved        - fixed or verified outside what the scan can see (counts as a pass)
 *   not-applicable  - does not apply to this release (left out of the score)
 * The readiness score and GO / NO-GO are then recomputed with the same fixed rules; the original
 * result and the reason stay on record. Blockers from other phases (critical findings, failing
 * tests, missing requirements) cannot be overridden here: they are fixed in their own phase.
 */

const KINDS = ["resolved", "not-applicable"];
const MIN_REASON = 10;
const MAX_REASON = 1000;

const httpError = (status, message) => Object.assign(new Error(message), { status });

/** The checks as the readiness rules should see them. */
const effectiveChecks = (checks = [], overrides = {}) =>
  checks.flatMap((c) => {
    const o = overrides[c.id];
    if (!o || !["fail", "warn"].includes(c.status)) return [c];
    if (o.status === "not-applicable") return [];
    return [{ ...c, status: "pass", blocking: false, originalStatus: c.status, override: o }];
  });

/** Validate and apply one override change; returns the new overrides map. */
const applyOverride = (checks, overrides, checkId, body) => {
  const check = (checks || []).find((c) => c.id === checkId);
  if (!check) throw httpError(404, `Check ${checkId} not found.`);
  const next = { ...(overrides || {}) };
  if (body?.status == null || body.status === "") {
    delete next[checkId];
    return next;
  }
  if (!KINDS.includes(body.status)) throw httpError(400, `Status must be one of: ${KINDS.join(", ")}.`);
  if (!["fail", "warn"].includes(check.status)) throw httpError(400, "Only failed checks and warnings can be overridden.");
  const reason = String(body.reason || "").trim();
  if (reason.length < MIN_REASON) throw httpError(400, `Give a reason of at least ${MIN_REASON} characters, so reviewers can see why.`);
  next[checkId] = { status: body.status, reason: reason.slice(0, MAX_REASON), at: new Date().toISOString(), originalStatus: check.status };
  return next;
};

/** Validate one checklist tick; returns the new progress map. */
const applyChecklist = (checklist, progress, index, body) => {
  const i = Number(index);
  if (!Number.isInteger(i) || !checklist?.[i]) throw httpError(404, "Checklist item not found.");
  const next = { ...(progress || {}) };
  const done = !!body?.done;
  const note = String(body?.note || "").trim().slice(0, 500);
  if (!done && !note) delete next[i];
  else next[i] = { done, note, at: new Date().toISOString() };
  return next;
};

module.exports = { KINDS, MIN_REASON, effectiveChecks, applyOverride, applyChecklist };
