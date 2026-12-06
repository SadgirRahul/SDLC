const DeploymentSet = require("../../models/DeploymentSet");
const github = require("../github");
const { callJson } = require("../llm");
const { runChecks, suggestedFiles } = require("./checks");
const { auditDependencies } = require("./audit");
const { assessReadiness } = require("./readiness");
const { reportSchema, reportPrompt } = require("./report");

/*
 * Phase 5 pipeline:
 *   snapshot   download the commit that was reviewed and tested
 *   checks     configuration / security / container / CI checks (code)
 *   audit      npm audit / pip-audit (real tools)
 *   readiness  score and go / no-go (fixed rules)
 *   report     summary, remediation plan, checklist, rollback (1 AI call; the decision is not the AI's)
 */
const STEPS = [
  { key: "snapshot", label: "Download the tested commit" },
  { key: "checks", label: "Configuration and security checks" },
  { key: "audit", label: "Dependency vulnerability audit" },
  { key: "readiness", label: "Readiness score and go / no-go decision" },
  { key: "report", label: "Write the readiness report and checklist" },
];
const initialSteps = () => STEPS.map((s) => ({ key: s.key, label: s.label, status: "pending", error: "", detail: "", durationMs: 0 }));

const DECISION_TEXT = { go: "GO", "go-with-risks": "GO WITH RISKS", "no-go": "NO-GO" };

/**
 * @param {string} id DeploymentSet id
 * @param {{ projectName, requirements, design, development, testing }} input approved artifacts
 */
const runAssessment = async (id, input) => {
  const doc = await DeploymentSet.findById(id);
  if (!doc) return;
  const steps = initialSteps();
  const warnings = [];
  let chain = Promise.resolve();
  const persist = (extra = {}) => {
    chain = chain.then(() =>
      DeploymentSet.updateOne({ _id: id }, { $set: { "generation.steps": steps, ...extra } }).catch((e) => console.error("[deployment] persist:", e.message))
    );
    return chain;
  };
  const run = async (key, fn) => {
    const s = steps.find((x) => x.key === key);
    Object.assign(s, { status: "running", error: "" });
    await persist();
    const t = Date.now();
    try {
      Object.assign(s, { status: "done", detail: (await fn()) || "", durationMs: Date.now() - t });
      return true;
    } catch (e) {
      console.error(`[deployment] ${key} failed:`, e.message);
      Object.assign(s, { status: "failed", error: e.message, durationMs: Date.now() - t });
      return false;
    } finally {
      await persist();
    }
  };
  const skip = (key, why) => Object.assign(steps.find((x) => x.key === key), { status: "skipped", error: why });

  let dir = null;
  let ctx = null;
  let audit = null;
  let readiness = null;
  try {
    const fetched = await run("snapshot", async () => {
      dir = await github.downloadSnapshot(doc.repository.owner, doc.repository.name, doc.commit.sha);
      return `Commit ${doc.commit.sha.slice(0, 7)}`;
    });
    if (!fetched) {
      ["checks", "audit", "readiness", "report"].forEach((k) => skip(k, "Repository download failed."));
    } else {
      const checked = await run("checks", async () => {
        ctx = runChecks(dir, { routes: input.development.routes, findings: input.development.findings });
        const files = suggestedFiles(ctx);
        await persist({
          checks: ctx.checks,
          suggestedFiles: files,
          environment: { language: ctx.language, envVars: ctx.envVars, exampleFile: ctx.exampleFile || null },
        });
        const c = (s) => ctx.checks.filter((x) => x.status === s).length;
        return `${c("pass")} passed, ${c("warn")} warnings, ${c("fail")} failed`;
      });
      await run("audit", async () => {
        audit = await auditDependencies(dir);
        audit.runs.filter((r) => r.status !== "ok").forEach((r) => warnings.push(`${r.tool}: ${r.detail}`));
        await persist({ audit });
        if (!audit.runs.length) return "No dependency manifest found";
        return Object.entries(audit.counts).filter(([, n]) => n).map(([s, n]) => `${n} ${s}`).join(", ") || "No known vulnerabilities";
      });
      if (!checked) {
        skip("readiness", "Checks did not complete.");
        skip("report", "Checks did not complete.");
      } else {
        await run("readiness", async () => {
          readiness = assessReadiness({
            checks: ctx.checks,
            audit: audit || { counts: {}, vulnerabilities: [], runs: [] },
            development: input.development,
            testing: input.testing,
            requirements: input.requirements,
          });
          await persist({ readiness });
          return `${DECISION_TEXT[readiness.decision]} · ${readiness.score}/100`;
        });
        if (readiness) {
          await run("report", async () => {
            const report = await callJson({
              ...reportPrompt({
                projectName: input.projectName,
                readiness,
                checks: ctx.checks,
                audit: audit || { counts: {}, vulnerabilities: [] },
                development: input.development,
                testing: input.testing,
                design: input.design,
              }),
              schema: reportSchema,
              label: "deployment-report",
              maxTokens: 5000,
              temperature: 0,
            });
            await persist({ report });
            return `${report.remediation.length} actions, ${report.checklist.length} checklist items`;
          });
        } else {
          skip("report", "Readiness was not computed.");
        }
      }
    }
  } finally {
    if (dir) github.removeSnapshot(dir);
  }

  await chain;
  const failed = steps.filter((s) => s.status === "failed" || s.status === "skipped").length;
  // The report is optional: without it the decision still stands.
  const status = failed === 0 ? "completed" : readiness ? "partial" : "failed";
  await DeploymentSet.updateOne(
    { _id: id },
    { $set: { "generation.steps": steps, "generation.status": status, "generation.finishedAt": new Date(), warnings } }
  );
  console.log(`[deployment] ${id}: ${status}`);
};

module.exports = { STEPS, initialSteps, runAssessment, DECISION_TEXT };
