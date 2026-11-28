/*
 * Code health 0-100 from open findings, scaled by the size of the code. Used by the Development
 * summary and by the Deployment readiness "Code review" category, so both show the same number.
 *
 *   weighted = sum of severity weights (critical 10, high 5, medium 2, low 0.5)
 *   density  = weighted findings per 1,000 lines of non-test code (at least 1,000 lines assumed)
 *   health   = 100 x e^(-density / 33)   -> about 86 at density 5, 60 at 17, 40 at 30, 22 at 50
 * Any open critical finding caps health at 40, so it can never look healthy.
 * (A fixed "100 minus a penalty per finding" reached 0 for almost every real project.)
 */
const HEALTH_WEIGHT = { critical: 10, high: 5, medium: 2, low: 0.5, info: 0 };
const HEALTH_SCALE = 33;
const CRITICAL_CAP = 40;
const round1 = (n) => Math.round(n * 10) / 10;

/**
 * @param {Array<{severity: string}>} open  open findings
 * @param {number} codeLines  non-test lines of code
 */
const codeHealth = (open, codeLines) => {
  const weighted = open.reduce((s, f) => s + (HEALTH_WEIGHT[f.severity] || 0), 0);
  const density = weighted / Math.max(1, (codeLines || 0) / 1000);
  let score = Math.round(100 * Math.exp(-density / HEALTH_SCALE));
  const cappedByCritical = open.some((f) => f.severity === "critical") && score > CRITICAL_CAP;
  if (cappedByCritical) score = CRITICAL_CAP;
  return { score, weighted: round1(weighted), codeLines: codeLines || 0, density: round1(density), cappedByCritical };
};

/** Lines used for a stored analysis: the ones its summary was computed with, else the inventory total. */
const codeLinesOf = (developmentSet) => developmentSet?.summary?.health?.codeLines || developmentSet?.inventory?.totalLines || 0;

module.exports = { codeHealth, codeLinesOf, HEALTH_WEIGHT, CRITICAL_CAP };
