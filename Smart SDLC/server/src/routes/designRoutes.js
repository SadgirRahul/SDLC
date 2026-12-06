const express = require("express");
const c = require("../controllers/designController");

// Mounted at /api/projects/:projectId/design (after the database check in projectRoutes).
const router = express.Router({ mergeParams: true });

router.get("/", c.getDesign);
router.get("/sets/:setId", c.getDesignSet);
router.post("/generate", c.generateDesign);
router.post("/regenerate", c.regenerateSection);
router.put("/draft/diagrams", c.saveDiagram);
router.post("/draft/diagrams/reset", c.resetDiagram);
router.put("/draft/section", c.saveSection);
router.post("/draft/ai-edit", c.aiEditDiagram);
router.post("/approve", c.approveDesign);
router.post("/revise", c.reviseDesign);
router.delete("/draft", c.discardDesignDraft);

module.exports = router;
