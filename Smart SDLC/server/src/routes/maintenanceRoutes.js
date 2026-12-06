const express = require("express");
const c = require("../controllers/maintenanceController");

// Mounted at /api/projects/:projectId/maintenance (after the database check in projectRoutes).
const router = express.Router({ mergeParams: true });

router.get("/", c.getMaintenance);
router.post("/issues", c.createIssue);
router.patch("/issues/:issueId", c.updateIssue);
router.delete("/issues/:issueId", c.deleteIssue);
router.post("/import", c.importIssues);
router.post("/triage", c.triage);
router.post("/recommend", c.recommend);
router.post("/recommendations/:recId/send", c.sendToRequirements);

module.exports = router;
