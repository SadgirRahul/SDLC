const express = require("express");
const c = require("../controllers/developmentController");

// Mounted at /api/projects/:projectId/development (after the database check in projectRoutes).
const router = express.Router({ mergeParams: true });

router.get("/", c.getDevelopment);
router.get("/sets/:setId", c.getDevelopmentSet);
router.post("/analyze", c.analyze);
router.patch("/draft/findings/:findingId", c.updateFinding);
router.post("/approve", c.approve);
router.delete("/draft", c.discard);

module.exports = router;
