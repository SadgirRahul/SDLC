const express = require("express");
const c = require("../controllers/testingController");

// Mounted at /api/projects/:projectId/testing (after the database check in projectRoutes).
const router = express.Router({ mergeParams: true });

router.get("/", c.getTesting);
router.get("/sets/:setId", c.getTestingSet);
router.post("/generate", c.generate);
router.post("/run", c.runTests);
router.post("/approve", c.approve);
router.delete("/draft", c.discard);

module.exports = router;
