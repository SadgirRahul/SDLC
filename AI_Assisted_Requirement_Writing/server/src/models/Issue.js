const mongoose = require("mongoose");

/**
 * A tracked issue in the Maintenance phase (Phase 6). Issues come from GitHub Issues, from
 * people reporting in the app, or from unresolved results of earlier phases (open code review
 * findings, failing tests confirmed as code bugs). AI triage fills `triage`; priority and impact
 * are computed by rules from it.
 */
const issueSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    source: { type: String, enum: ["github", "manual", "finding", "test"], required: true },
    // Identity in the source, used to avoid importing the same thing twice.
    sourceRef: { type: String, default: "" },
    url: { type: String, default: "" },
    number: { type: Number, default: null }, // GitHub issue number

    title: { type: String, required: true, trim: true, maxlength: 300 },
    body: { type: String, default: "", maxlength: 20000 },
    reporter: { type: String, default: "" },
    labels: { type: [String], default: [] },
    // Hints carried over from the source (e.g. a finding's file and line), used by triage.
    hints: { type: mongoose.Schema.Types.Mixed, default: null },

    state: { type: String, enum: ["open", "in_progress", "resolved", "closed"], default: "open" },
    // Why the app changed the state itself (e.g. no longer reported after a new code review).
    resolution: { type: String, default: "" },

    triage: {
      status: { type: String, enum: ["pending", "done", "failed"], default: "pending" },
      type: { type: String, default: "" }, // bug | security | performance | feature | question
      severity: { type: String, default: "" }, // critical | high | medium | low
      effort: { type: String, default: "" }, // small | medium | large
      summary: { type: String, default: "" },
      requirementIds: { type: [String], default: [] },
      files: { type: [String], default: [] },
      suggestedFix: { type: String, default: "" },
      triagedAt: { type: Date, default: null },
      error: { type: String, default: "" },
    },
  },
  { timestamps: true, minimize: false }
);

issueSchema.index({ project: 1, source: 1, sourceRef: 1 });

module.exports = mongoose.model("Issue", issueSchema);
