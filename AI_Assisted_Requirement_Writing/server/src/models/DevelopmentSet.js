const mongoose = require("mongoose");

/**
 * One code review of a project's repository (Phase 3: Development).
 * Records exactly what was analysed (repository + commit) and which approved requirements and
 * design versions it was checked against, so later phases can trace findings back.
 * Lifecycle: draft (latest analysis) → approved vN (frozen) → used by Testing.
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

const developmentSetSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    status: { type: String, enum: ["draft", "approved", "discarded"], required: true, default: "draft" },
    version: { type: Number, default: null },
    basedOnVersion: { type: Number, default: null },
    baseFingerprint: { type: String, default: "" },

    requirementsVersion: { type: Number, required: true },
    requirementSet: { type: mongoose.Schema.Types.ObjectId, ref: "RequirementSet", required: true },
    designVersion: { type: Number, required: true },
    designSet: { type: mongoose.Schema.Types.ObjectId, ref: "DesignSet", required: true },

    repository: {
      owner: String,
      name: String,
      branch: String,
      url: String,
      private: Boolean,
    },
    commit: { sha: String, message: String, author: String, date: Date },

    generation: {
      status: { type: String, enum: ["running", "completed", "partial", "failed"], default: "running" },
      steps: { type: [stepSchema], default: [] },
      startedAt: { type: Date, default: null },
      finishedAt: { type: Date, default: null },
    },

    inventory: { type: mongoose.Schema.Types.Mixed, default: null }, // files, languages, totals
    toolRuns: { type: mongoose.Schema.Types.Mixed, default: [] },
    findings: { type: mongoose.Schema.Types.Mixed, default: [] }, // tool + AI findings with review state
    requirementMap: { type: mongoose.Schema.Types.Mixed, default: [] },
    designChecks: { type: mongoose.Schema.Types.Mixed, default: [] },
    // HTTP routes read from the source code (Express), with auth-middleware detection.
    routes: { type: mongoose.Schema.Types.Mixed, default: [] },
    // Raw AI outputs kept so a re-analysis of the same commit, requirements and design reuses them
    // (same input → same result). { version, model, complete, reusedFrom, result | findings }
    codeMap: { type: mongoose.Schema.Types.Mixed, default: null },
    aiReview: { type: mongoose.Schema.Types.Mixed, default: null },
    summary: { type: mongoose.Schema.Types.Mixed, default: null },
    warnings: { type: [String], default: [] },

    approvedAt: { type: Date, default: null },
  },
  { timestamps: true, minimize: false }
);

developmentSetSchema.index({ project: 1, status: 1 });
developmentSetSchema.index({ project: 1, version: -1 });

module.exports = mongoose.model("DevelopmentSet", developmentSetSchema);
