const express = require("express");
const mongoose = require("mongoose");
const upload = require("../middleware/upload");
const c = require("../controllers/projectController");

const router = express.Router();

// Every project route needs the database; fail fast with a clear message instead of hanging.
router.use((req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      error: "Database is not connected. Start MongoDB and check MONGO_URI in server/.env.",
    });
  }
  next();
});

router.get("/", c.listProjects);
router.post("/", c.createProject);
router.get("/:projectId", c.getProject);
router.patch("/:projectId", c.updateProject);
router.delete("/:projectId", c.deleteProject);

// Requirements phase
router.get("/:projectId/requirements", c.getRequirements);
router.get("/:projectId/requirements/sets/:setId", c.getRequirementSet);
router.post("/:projectId/requirements/generate", upload.single("file"), c.generateRequirementsForProject);
router.put("/:projectId/requirements/draft", c.saveDraft);
router.delete("/:projectId/requirements/draft", c.discardDraft);
router.post("/:projectId/requirements/approve", c.approveDraft);
router.get("/:projectId/requirements/impact", c.getRequirementsImpact);
router.post("/:projectId/requirements/revise", c.startRevision);

// Design phase
router.use("/:projectId/design", require("./designRoutes"));

// Development phase
router.put("/:projectId/repository", require("../controllers/developmentController").connectRepository);
router.use("/:projectId/development", require("./developmentRoutes"));

// Testing phase
router.use("/:projectId/testing", require("./testingRoutes"));

// Deployment phase
router.use("/:projectId/deployment", require("./deploymentRoutes"));

// Cross-phase traceability (Overview page)
router.get("/:projectId/traceability", require("../controllers/traceabilityController").getTraceability);

// Maintenance phase
router.use("/:projectId/maintenance", require("./maintenanceRoutes"));

module.exports = router;
