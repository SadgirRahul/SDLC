const mongoose = require("mongoose");

/**
 * One test suite for a project (Phase 4: Testing) and its latest GitHub Actions run.
 * Built from the approved requirements, design and code review, and run against the exact
 * commit that was reviewed. Lifecycle: draft → approved vN (unlocks Deployment).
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

const jobSchema = {
  status: { type: String, enum: ["idle", "running", "completed", "partial", "failed"], default: "idle" },
  steps: { type: [stepSchema], default: [] },
  startedAt: { type: Date, default: null },
  finishedAt: { type: Date, default: null },
};

const testingSetSchema = new mongoose.Schema(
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
    developmentVersion: { type: Number, required: true },
    developmentSet: { type: mongoose.Schema.Types.ObjectId, ref: "DevelopmentSet", required: true },

    repository: { owner: String, name: String, branch: String, url: String, private: Boolean },
    commit: { sha: String, message: String }, // the reviewed commit the tests run against
    framework: { type: mongoose.Schema.Types.Mixed, default: null }, // { language, runner, moduleSystem, hasJest, hasSupertest }

    generation: jobSchema, // generate test cases + test code (nothing pushed)
    run: {
      ...jobSchema,
      branch: { type: String, default: "" },
      commitSha: { type: String, default: "" },
      commitUrl: { type: String, default: "" },
      workflowRunId: { type: Number, default: null },
      workflowUrl: { type: String, default: "" },
      conclusion: { type: String, default: "" },
      runCount: { type: Number, default: 0 },
    },

    testCases: { type: mongoose.Schema.Types.Mixed, default: [] }, // acceptance cases (Given/When/Then)
    testFiles: { type: mongoose.Schema.Types.Mixed, default: [] }, // generated, validated test code
    results: { type: mongoose.Schema.Types.Mixed, default: [] }, // per-test results of the latest run
    analyses: { type: mongoose.Schema.Types.Mixed, default: [] }, // AI triage of failures
    coverage: { type: mongoose.Schema.Types.Mixed, default: null },
    summary: { type: mongoose.Schema.Types.Mixed, default: null },
    warnings: { type: [String], default: [] },
    // Hand / AI edits: { "file:<path>" | "cases": { by: "manual" | "ai", at, instruction } }.
    edits: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Test files changed since the last GitHub run (their results are out of date).
    editedSinceRun: { type: [String], default: [] },

    approvedAt: { type: Date, default: null },
  },
  { timestamps: true, minimize: false }
);

testingSetSchema.index({ project: 1, status: 1 });
testingSetSchema.index({ project: 1, version: -1 });

module.exports = mongoose.model("TestingSet", testingSetSchema);
