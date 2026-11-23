import axios from "axios";

// Same convention as the rest of the client: VITE_API_URL is the server origin.
const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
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
export const startRevision = (id) => axios.post(`${base}/${id}/requirements/revise`).then((r) => r.data);
export const discardDraft = (id) => axios.delete(`${base}/${id}/requirements/draft`);
