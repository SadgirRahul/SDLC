const express = require("express");
const c = require("../controllers/developmentController");

// Mounted at /api/github. Uses the server's GITHUB_TOKEN; the token never reaches the browser.
const router = express.Router();

router.get("/status", c.githubStatus);
router.get("/repos", c.githubRepos);
router.get("/repos/:owner/:repo/branches", c.githubBranches);
router.get("/lookup", c.githubLookup);
router.post("/fork", c.githubFork);

module.exports = router;
