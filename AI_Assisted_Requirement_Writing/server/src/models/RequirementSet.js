const mongoose = require("mongoose");

/**
 * One snapshot of a project's requirements.
 *
 * Lifecycle:
 *   draft      — the single editable working copy. Generate creates it, edits update it.
 *   approved   — frozen baseline with a version number (v1, v2, ...). Read-only.
 *                Later phases always read the highest approved version.
 *   discarded  — a draft replaced by a newer generation; kept for history.
 *
 * At most one draft exists per project at a time.
 */
const requirementSetSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    status: {
      type: String,
      enum: ["draft", "approved", "discarded"],
      required: true,
      default: "draft",
    },
    // Set only when approved: 1, 2, 3 ...
    version: { type: Number, default: null },
    // Approved version this draft was started from (null for a fresh generation with no prior baseline).
    basedOnVersion: { type: Number, default: null },
    // Number of saved edits on this draft.
    revision: { type: Number, default: 0 },
    // Content fingerprint of the approved version this draft started from. Used to
    // refuse approving a draft that is identical to its base (an empty new version).
    baseFingerprint: { type: String, default: "" },

    source: {
      type: { type: String, enum: ["file", "text", "revision"], required: true },
      filename: { type: String, default: "" },
      wordCount: { type: Number, default: 0 },
    },
    // Original document text, kept so later phases can refer back to it.
    sourceText: { type: String, default: "" },

    domain: { type: String, default: "" },
    autoDetection: { type: mongoose.Schema.Types.Mixed, default: null },

    // { functional_requirements, non_functional_requirements, qualityScorecard, qualityReport, duplicates }
    requirements: { type: mongoose.Schema.Types.Mixed, required: true },

    approvedAt: { type: Date, default: null },
  },
  { timestamps: true, minimize: false }
);

requirementSetSchema.index({ project: 1, status: 1 });
requirementSetSchema.index({ project: 1, version: -1 });

module.exports = mongoose.model("RequirementSet", requirementSetSchema);
