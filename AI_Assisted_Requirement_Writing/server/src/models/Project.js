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
  },
  { timestamps: true }
);

module.exports = mongoose.model("Project", projectSchema);
