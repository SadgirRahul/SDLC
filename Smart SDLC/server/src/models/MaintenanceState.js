const mongoose = require("mongoose");

/**
 * Per-project Maintenance phase state: background job status and the latest AI improvement
 * recommendations (some of which can be sent to the Requirements phase as new requirements).
 */
const jobSchema = {
  status: { type: String, enum: ["idle", "running", "completed", "failed"], default: "idle" },
  startedAt: { type: Date, default: null },
  finishedAt: { type: Date, default: null },
  detail: { type: String, default: "" },
  error: { type: String, default: "" },
};

const maintenanceStateSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, unique: true },
    jobs: { triage: jobSchema, recommend: jobSchema },
    recommendations: { type: mongoose.Schema.Types.Mixed, default: [] },
    recommendationsGeneratedAt: { type: Date, default: null },
  },
  { timestamps: true, minimize: false }
);

module.exports = mongoose.model("MaintenanceState", maintenanceStateSchema);
