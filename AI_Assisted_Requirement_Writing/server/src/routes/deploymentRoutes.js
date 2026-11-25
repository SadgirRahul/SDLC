const express = require("express");
const c = require("../controllers/deploymentController");

// Mounted at /api/projects/:projectId/deployment (after the database check in projectRoutes).
const router = express.Router({ mergeParams: true });

router.get("/", c.getDeployment);
router.get("/sets/:setId", c.getDeploymentSet);
router.post("/assess", c.assess);
router.post("/approve", c.approve);
router.delete("/draft", c.discard);

module.exports = router;
