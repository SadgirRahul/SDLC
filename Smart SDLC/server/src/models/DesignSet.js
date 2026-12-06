const mongoose = require("mongoose");

/**
 * One version of a project's system design (Phase 2).
 * Same lifecycle as RequirementSet: one editable draft, frozen approved versions, discarded history.
 * Every design records which approved requirements version it was generated from, so it can be
 * flagged as out of date when requirements move on.
 */
const stepSchema = new mongoose.Schema(
  {
    key: String,
    label: String,
    status: { type: String, enum: ["pending", "running", "done", "failed", "skipped"], default: "pending" },
    error: { type: String, default: "" },
    durationMs: { type: Number, default: 0 },
  },
  { _id: false }
);

const designSetSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    status: { type: String, enum: ["draft", "approved", "discarded"], required: true, default: "draft" },
    version: { type: Number, default: null },
    basedOnVersion: { type: Number, default: null },
    baseFingerprint: { type: String, default: "" },
    revision: { type: Number, default: 0 },

    // Input traceability: the approved requirements this design was built from.
    requirementsVersion: { type: Number, required: true },
    requirementSet: { type: mongoose.Schema.Types.ObjectId, ref: "RequirementSet", required: true },

    generation: {
      status: { type: String, enum: ["running", "completed", "partial", "failed"], default: "running" },
      steps: { type: [stepSchema], default: [] },
      startedAt: { type: Date, default: null },
      finishedAt: { type: Date, default: null },
    },

    // Structured design produced by the AI steps (architecture, techStack, database, dataModel, ...).
    design: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Mermaid code built from `design` (user edits are kept with edited: true).
    diagrams: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Generated database schema code { language, code }.
    schemaCode: { type: mongoose.Schema.Types.Mixed, default: null },
    // Requirement → design element coverage, computed by code.
    coverage: { type: mongoose.Schema.Types.Mixed, default: null },
    warnings: { type: [String], default: [] },
    // Parts changed after generation: { "<part>" or "sequence:<i>": { by: "manual" | "ai", at, instruction } }.
    edits: { type: mongoose.Schema.Types.Mixed, default: {} },

    approvedAt: { type: Date, default: null },
  },
  { timestamps: true, minimize: false }
);

designSetSchema.index({ project: 1, status: 1 });
designSetSchema.index({ project: 1, version: -1 });

module.exports = mongoose.model("DesignSet", designSetSchema);
