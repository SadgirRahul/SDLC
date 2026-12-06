const express = require("express");
const c = require("../controllers/testingController");

// Mounted at /api/projects/:projectId/testing (after the database check in projectRoutes).
const router = express.Router({ mergeParams: true });

router.get("/", c.getTesting);
router.get("/sets/:setId", c.getTestingSet);
router.post("/generate", c.generate);
router.post("/run", c.runTests);
router.post("/approve", c.approve);
router.post("/revise", c.revise);
router.put("/draft/files", c.saveTestFile);
router.post("/draft/files/ai-fix", c.aiFixTestFile);
router.put("/draft/cases", c.saveCases);
router.delete("/draft", c.discard);

module.exports = router;
