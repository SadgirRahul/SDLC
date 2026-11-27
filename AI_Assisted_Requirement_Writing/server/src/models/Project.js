const mongoose = require("mongoose");

/**
 * A Smart SDLC project. Every phase artifact (requirements, design, code review,
 * tests, deployment report, issues) belongs to exactly one project.
 */
const projectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 2000, default: "" },
    // Domain id chosen by the user or auto-detected on first generation (healthcare, finance, ...).
    domain: { type: String, trim: true, default: "" },
    // GitHub repository that implements this project (Phase 3+).
    repository: {
      owner: { type: String, default: "" },
      name: { type: String, default: "" },
      branch: { type: String, default: "" },
      url: { type: String, default: "" },
      private: { type: Boolean, default: false },
      // false for other people's public repos: analysis works, pushing tests needs a fork
      canPush: { type: Boolean, default: true },
      parent: { type: String, default: null }, // upstream "owner/name" when the repo is a fork
      connectedAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Project", projectSchema);
