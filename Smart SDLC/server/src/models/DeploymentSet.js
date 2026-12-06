const mongoose = require("mongoose");

/**
 * One deployment readiness assessment (Phase 5) of the commit that was reviewed and tested.
 * The go / no-go decision is computed by rules; approving records the release sign-off
 * (a NO-GO can only be approved with an explicit risk-acceptance reason). Unlocks Maintenance.
 */
const stepSchema = new mongoose.Schema(
  {
    key: String,
    label: String,
    status: { type: String, enum: ["pending", "running", "done", "failed", "skipped"], default: "pending" },
    error: { type: String, default: "" },
    detail: { type: String, default: "" },
    durationMs: { type: Number, default: 0 },
  },
  { _id: false }
);

const deploymentSetSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    status: { type: String, enum: ["draft", "approved", "discarded"], required: true, default: "draft" },
    version: { type: Number, default: null },
    basedOnVersion: { type: Number, default: null },
    baseFingerprint: { type: String, default: "" },

    requirementsVersion: { type: Number, required: true },
    designVersion: { type: Number, required: true },
    developmentVersion: { type: Number, required: true },
    testingVersion: { type: Number, required: true },
    testingSet: { type: mongoose.Schema.Types.ObjectId, ref: "TestingSet", required: true },

    repository: { owner: String, name: String, branch: String, url: String, private: Boolean },
    commit: { sha: String, message: String },

    generation: {
      status: { type: String, enum: ["running", "completed", "partial", "failed"], default: "running" },
      steps: { type: [stepSchema], default: [] },
      startedAt: { type: Date, default: null },
      finishedAt: { type: Date, default: null },
    },

    checks: { type: mongoose.Schema.Types.Mixed, default: [] },
    audit: { type: mongoose.Schema.Types.Mixed, default: null }, // { runs, vulnerabilities, counts }
    readiness: { type: mongoose.Schema.Types.Mixed, default: null }, // { score, decision, categories, blockers, risks }
    report: { type: mongoose.Schema.Types.Mixed, default: null }, // AI: summary, remediation, checklist, rollbackPlan, monitoring
    suggestedFiles: { type: mongoose.Schema.Types.Mixed, default: [] },
    environment: { type: mongoose.Schema.Types.Mixed, default: null }, // { language, envVars, exampleFile }
    warnings: { type: [String], default: [] },
    // Manual decisions on failed / warning checks: { [checkId]: { status, reason, at, originalStatus } }.
    overrides: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Deployment checklist progress: { [index]: { done, note, at } }.
    checklistProgress: { type: mongoose.Schema.Types.Mixed, default: {} },

    approval: {
      acceptedRisks: { type: Boolean, default: false },
      reason: { type: String, default: "" },
    },
    approvedAt: { type: Date, default: null },
  },
  { timestamps: true, minimize: false }
);

deploymentSetSchema.index({ project: 1, status: 1 });
deploymentSetSchema.index({ project: 1, version: -1 });

module.exports = mongoose.model("DeploymentSet", deploymentSetSchema);
