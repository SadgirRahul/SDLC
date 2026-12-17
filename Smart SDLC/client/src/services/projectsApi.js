import axios from "axios";

// Same convention as the rest of the client: VITE_API_URL is the server origin.
const API_BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:5000";
const base = `${API_BASE_URL}/api/projects`;

export const apiErrorMessage = (err, fallback = "Something went wrong. Please try again.") =>
  err?.response?.data?.error || err?.message || fallback;

export const listProjects = () => axios.get(base).then((r) => r.data);
export const createProject = (body) => axios.post(base, body).then((r) => r.data);
export const getProject = (id) => axios.get(`${base}/${id}`).then((r) => r.data);
export const deleteProject = (id) => axios.delete(`${base}/${id}`);

export const getRequirements = (id) => axios.get(`${base}/${id}/requirements`).then((r) => r.data);
export const getRequirementSet = (id, setId) =>
  axios.get(`${base}/${id}/requirements/sets/${setId}`).then((r) => r.data);
export const generateEndpoint = (id) => `${base}/${id}/requirements/generate`;
export const saveDraft = (id, requirements) =>
  axios
    .put(`${base}/${id}/requirements/draft`, {
      functional_requirements: requirements.functional_requirements || [],
      non_functional_requirements: requirements.non_functional_requirements || [],
    })
    .then((r) => r.data);
export const approveDraft = (id) => axios.post(`${base}/${id}/requirements/approve`).then((r) => r.data);
/** What approving the current draft affects in later phases (no AI, instant). */
export const getRequirementsImpact = (id) => axios.get(`${base}/${id}/requirements/impact`).then((r) => r.data);
export const startRevision = (id) => axios.post(`${base}/${id}/requirements/revise`).then((r) => r.data);
export const discardDraft = (id) => axios.delete(`${base}/${id}/requirements/draft`);

// ─── Design phase ──────────────────────────────────────────────────────
export const getDesign = (id) => axios.get(`${base}/${id}/design`).then((r) => r.data);
export const getDesignSet = (id, setId) => axios.get(`${base}/${id}/design/sets/${setId}`).then((r) => r.data);
export const generateDesign = (id) => axios.post(`${base}/${id}/design/generate`).then((r) => r.data);
export const regenerateDesignSection = (id, section) =>
  axios.post(`${base}/${id}/design/regenerate`, { section }).then((r) => r.data);
export const saveDesignDiagram = (id, key, code, index) =>
  axios.put(`${base}/${id}/design/draft/diagrams`, { key, code, index }).then((r) => r.data);
export const resetDesignDiagram = (id, key, index) =>
  axios.post(`${base}/${id}/design/draft/diagrams/reset`, { key, index }).then((r) => r.data);
export const saveDesignSection = (id, body) => axios.put(`${base}/${id}/design/draft/section`, body).then((r) => r.data);
export const aiEditDesignDiagram = (id, body) => axios.post(`${base}/${id}/design/draft/ai-edit`, body).then((r) => r.data);
export const approveDesign = (id) => axios.post(`${base}/${id}/design/approve`).then((r) => r.data);
export const reviseDesign = (id) => axios.post(`${base}/${id}/design/revise`).then((r) => r.data);
export const discardDesignDraft = (id) => axios.delete(`${base}/${id}/design/draft`);

// ─── Development phase ─────────────────────────────────────────────────
const apiRoot = `${API_BASE_URL}/api`;
export const getIntegrationStatus = () => axios.get(`${apiRoot}/github/status`).then((r) => r.data);
export const listGithubRepos = () => axios.get(`${apiRoot}/github/repos`).then((r) => r.data);
export const listGithubBranches = (owner, repo) =>
  axios.get(`${apiRoot}/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches`).then((r) => r.data);
export const lookupGithubRepo = (ref) => axios.get(`${API_BASE_URL}/api/github/lookup`, { params: { ref } }).then((r) => r.data);
export const forkGithubRepo = (owner, name) => axios.post(`${API_BASE_URL}/api/github/fork`, { owner, name }).then((r) => r.data);
export const connectRepository = (id, repo) => axios.put(`${base}/${id}/repository`, repo).then((r) => r.data);
export const getDevelopment = (id) => axios.get(`${base}/${id}/development`).then((r) => r.data);
export const getDevelopmentSet = (id, setId) => axios.get(`${base}/${id}/development/sets/${setId}`).then((r) => r.data);
export const analyzeRepository = (id) => axios.post(`${base}/${id}/development/analyze`).then((r) => r.data);
export const updateFinding = (id, findingId, body) =>
  axios.patch(`${base}/${id}/development/draft/findings/${encodeURIComponent(findingId)}`, body).then((r) => r.data);
export const approveDevelopment = (id) => axios.post(`${base}/${id}/development/approve`).then((r) => r.data);
export const discardDevelopmentDraft = (id) => axios.delete(`${base}/${id}/development/draft`);

// ─── Testing phase ─────────────────────────────────────────────────────
export const getTesting = (id) => axios.get(`${base}/${id}/testing`).then((r) => r.data);
export const getTestingSet = (id, setId) => axios.get(`${base}/${id}/testing/sets/${setId}`).then((r) => r.data);
export const generateTests = (id) => axios.post(`${base}/${id}/testing/generate`).then((r) => r.data);
export const runTestsOnGithub = (id) => axios.post(`${base}/${id}/testing/run`).then((r) => r.data);
export const approveTesting = (id) => axios.post(`${base}/${id}/testing/approve`).then((r) => r.data);
export const discardTestingDraft = (id) => axios.delete(`${base}/${id}/testing/draft`);
export const reviseTesting = (id) => axios.post(`${base}/${id}/testing/revise`).then((r) => r.data);
export const saveTestFile = (id, body) => axios.put(`${base}/${id}/testing/draft/files`, body).then((r) => r.data);
export const aiFixTestFile = (id, body) => axios.post(`${base}/${id}/testing/draft/files/ai-fix`, body).then((r) => r.data);
export const saveTestCases = (id, cases) => axios.put(`${base}/${id}/testing/draft/cases`, { cases }).then((r) => r.data);

// ─── Deployment phase ──────────────────────────────────────────────────
export const getDeployment = (id) => axios.get(`${base}/${id}/deployment`).then((r) => r.data);
export const getDeploymentSet = (id, setId) => axios.get(`${base}/${id}/deployment/sets/${setId}`).then((r) => r.data);
export const assessDeployment = (id) => axios.post(`${base}/${id}/deployment/assess`).then((r) => r.data);
export const approveDeployment = (id, body = {}) => axios.post(`${base}/${id}/deployment/approve`, body).then((r) => r.data);
export const discardDeploymentDraft = (id) => axios.delete(`${base}/${id}/deployment/draft`);
export const reviseDeployment = (id) => axios.post(`${base}/${id}/deployment/revise`).then((r) => r.data);
export const overrideDeploymentCheck = (id, checkId, body) =>
  axios.put(`${base}/${id}/deployment/draft/checks/${encodeURIComponent(checkId)}`, body).then((r) => r.data);
export const updateDeploymentChecklist = (id, setId, index, body) =>
  axios.put(`${base}/${id}/deployment/sets/${setId}/checklist/${index}`, body).then((r) => r.data);

// ─── Maintenance phase ─────────────────────────────────────────────────
export const getMaintenance = (id) => axios.get(`${base}/${id}/maintenance`).then((r) => r.data);
export const createIssue = (id, body) => axios.post(`${base}/${id}/maintenance/issues`, body).then((r) => r.data);
export const updateIssue = (id, issueId, body) => axios.patch(`${base}/${id}/maintenance/issues/${issueId}`, body).then((r) => r.data);
export const deleteIssue = (id, issueId) => axios.delete(`${base}/${id}/maintenance/issues/${issueId}`).then((r) => r.data);
export const importIssues = (id, source) => axios.post(`${base}/${id}/maintenance/import`, { source }).then((r) => r.data);
export const triageIssues = (id, all = false) => axios.post(`${base}/${id}/maintenance/triage`, { all }).then((r) => r.data);
export const recommendImprovements = (id) => axios.post(`${base}/${id}/maintenance/recommend`).then((r) => r.data);
export const sendRecommendation = (id, recId) => axios.post(`${base}/${id}/maintenance/recommendations/${recId}/send`).then((r) => r.data);
