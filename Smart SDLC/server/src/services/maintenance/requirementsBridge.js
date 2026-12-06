/*
 * Closing the loop: add a recommended requirement to the project's requirements draft.
 * Uses the open draft if there is one; otherwise starts a revision of the latest approved
 * version (the same way "Start revision" does). New IDs continue the existing numbering and
 * are never reused, so traceability across versions stays intact.
 */
const RequirementSet = require("../../models/RequirementSet");
const { rescoreSemantic } = require("../requirementsPipeline");

const nextId = (list, prefix) => {
  const max = (list || []).reduce((m, r) => {
    const match = String(r.id || "").match(new RegExp(`^${prefix}-(\\d+)$`));
    return match ? Math.max(m, Number(match[1])) : m;
  }, 0);
  return `${prefix}-${max + 1}`;
};

/** Pure: requirements with one new requirement appended. */
const appendRequirement = (requirements, proposal) => {
  const functional = proposal.type !== "non-functional";
  const key = functional ? "functional_requirements" : "non_functional_requirements";
  const list = requirements[key] || [];
  const id = nextId(list, functional ? "FR" : "NFR");
  const requirement = {
    id,
    description: proposal.description,
    priority: proposal.priority || "Medium",
    category: proposal.category || "General",
    subcategory: proposal.category || "General",
  };
  return { id, requirements: { ...requirements, [key]: [...list, requirement] } };
};

/**
 * @param {string} projectId
 * @param {{type, description, priority, category}} proposal
 * @param {(approved) => string} baseFingerprint fingerprint function for a new revision
 * @returns {{ requirementId, draftId, draftCreated, basedOnVersion }}
 */
const addToRequirementsDraft = async (projectId, proposal, baseFingerprint) => {
  let draft = await RequirementSet.findOne({ project: projectId, status: "draft" });
  let draftCreated = false;
  if (!draft) {
    const approved = await RequirementSet.findOne({ project: projectId, status: "approved" }).sort({ version: -1 });
    if (!approved) throw Object.assign(new Error("There are no approved requirements to extend."), { status: 409 });
    draft = await RequirementSet.create({
      project: projectId,
      status: "draft",
      basedOnVersion: approved.version,
      baseFingerprint: baseFingerprint(approved.requirements),
      source: { type: "revision", filename: approved.source?.filename || "", wordCount: approved.source?.wordCount || 0 },
      sourceText: approved.sourceText,
      domain: approved.domain,
      autoDetection: approved.autoDetection,
      requirements: approved.requirements,
    });
    draftCreated = true;
  }
  const { id, requirements } = appendRequirement(draft.requirements, proposal);
  draft.requirements = await rescoreSemantic({
    functional_requirements: requirements.functional_requirements,
    non_functional_requirements: requirements.non_functional_requirements,
    qualityReport: draft.requirements?.qualityReport,
  });
  draft.revision += 1;
  draft.markModified("requirements");
  await draft.save();
  return { requirementId: id, draftId: String(draft._id), draftCreated, basedOnVersion: draft.basedOnVersion };
};

module.exports = { addToRequirementsDraft, appendRequirement, nextId };
