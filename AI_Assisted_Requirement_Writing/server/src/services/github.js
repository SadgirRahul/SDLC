const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const dotenv = require("dotenv");
const tar = require("tar");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");

/*
 * GitHub access for the Development phase (read-only in Phase 3).
 * The token is read from server/.env on every call and never sent to the browser.
 */

const API = "https://api.github.com";
const WORK_ROOT = path.resolve(process.env.ANALYSIS_WORK_ROOT || path.join(os.tmpdir(), "smart-sdlc-repos"));
const MAX_ARCHIVE_BYTES = 200 * 1024 * 1024;

const httpError = (status, message) => Object.assign(new Error(message), { status });

const token = () => {
  let fileEnv = {};
  try {
    fileEnv = dotenv.parse(fs.readFileSync(path.resolve(__dirname, "../../.env"), "utf8"));
  } catch {
    fileEnv = {};
  }
  return String(fileEnv.GITHUB_TOKEN || process.env.GITHUB_TOKEN || "").trim();
};

const headers = () => {
  const t = token();
  if (!t) throw httpError(503, "GitHub is not connected. Add GITHUB_TOKEN to server/.env and restart the server.");
  return {
    Authorization: `Bearer ${t}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "smart-sdlc-platform",
  };
};

const gh = async (urlPath) => {
  let res;
  try {
    res = await fetch(`${API}${urlPath}`, { headers: headers() });
  } catch (e) {
    throw httpError(503, `Could not reach GitHub: ${e.message}`);
  }
  if (res.status === 401) throw httpError(503, "GitHub rejected the token (expired or revoked). Create a new one and update server/.env.");
  if (res.status === 404) throw httpError(404, "Not found on GitHub, or the token has no access to it.");
  if (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0") {
    throw httpError(503, "GitHub API rate limit reached. Try again later.");
  }
  if (!res.ok) throw httpError(502, `GitHub API error (${res.status})`);
  return { data: await res.json(), headers: res.headers };
};

const status = async () => {
  if (!token()) return { connected: false, reason: "GITHUB_TOKEN is not set in server/.env" };
  try {
    const { data, headers: h } = await gh("/user");
    return {
      connected: true,
      login: data.login,
      scopes: (h.get("x-oauth-scopes") || "").split(",").map((s) => s.trim()).filter(Boolean),
      expiresAt: h.get("github-authentication-token-expiration") || null,
    };
  } catch (e) {
    return { connected: false, reason: e.message };
  }
};

const listRepos = async () => {
  const { data } = await gh("/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator");
  return data.map((r) => ({
    owner: r.owner.login,
    name: r.name,
    fullName: r.full_name,
    private: r.private,
    defaultBranch: r.default_branch,
    language: r.language,
    updatedAt: r.pushed_at || r.updated_at,
    url: r.html_url,
  }));
};

const SAFE = /^[A-Za-z0-9_.-]+$/;
const assertName = (value, what) => {
  if (!SAFE.test(String(value || ""))) throw httpError(400, `Invalid ${what}`);
};

const getRepo = async (owner, repo) => {
  assertName(owner, "owner");
  assertName(repo, "repository name");
  const { data } = await gh(`/repos/${owner}/${repo}`);
  return {
    owner: data.owner.login,
    name: data.name,
    fullName: data.full_name,
    private: data.private,
    defaultBranch: data.default_branch,
    url: data.html_url,
    description: data.description || "",
    language: data.language || "",
    stars: data.stargazers_count || 0,
    sizeKb: data.size || 0,
    archived: !!data.archived,
    fork: !!data.fork,
    parent: data.parent ? data.parent.full_name : null,
    // Write access decides whether tests can be pushed and run on GitHub Actions.
    canPush: !!(data.permissions && (data.permissions.push || data.permissions.admin)),
  };
};

/**
 * Parse "owner/name", "github.com/owner/name", "https://github.com/owner/name(.git)" or a
 * URL with /tree/<branch>. Returns { owner, name, branch? }.
 */
const parseRepoRef = (input) => {
  const raw = String(input || "").trim().replace(/^git@github\.com:/i, "https://github.com/");
  const m = raw.match(/^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/tree\/([^?#]+))?\/?(?:[?#].*)?$/i);
  if (!m) throw httpError(400, "Enter a GitHub repository as owner/name or its github.com URL.");
  return { owner: m[1], name: m[2], branch: m[3] ? decodeURIComponent(m[3]).replace(/\/$/, "") : undefined };
};

/** Fork a repository into the token's account and wait until it is ready. */
const forkRepo = async (owner, repo) => {
  assertName(owner, "owner");
  assertName(repo, "repository name");
  const fork = await ghSend("POST", `/repos/${owner}/${repo}/forks`, { default_branch_only: false });
  const target = { owner: fork.owner.login, name: fork.name };
  // GitHub creates forks asynchronously: wait until the fork answers with its branches.
  for (let i = 0; i < 20; i++) {
    try {
      const branches = await listBranches(target.owner, target.name);
      if (branches.length) break;
    } catch {
      /* not ready yet */
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  // Workflows are disabled on new forks; enable Actions so test runs can start (best effort).
  await ghSend("PUT", `/repos/${target.owner}/${target.name}/actions/permissions`, { enabled: true, allowed_actions: "all" }).catch(() => {});
  return getRepo(target.owner, target.name);
};

const listBranches = async (owner, repo) => {
  assertName(owner, "owner");
  assertName(repo, "repository name");
  const { data } = await gh(`/repos/${owner}/${repo}/branches?per_page=100`);
  return data.map((b) => ({ name: b.name, sha: b.commit.sha }));
};

/** Latest commit on a branch: { sha, message, author, date }. */
const getHeadCommit = async (owner, repo, branch) => {
  assertName(owner, "owner");
  assertName(repo, "repository name");
  const { data } = await gh(`/repos/${owner}/${repo}/commits/${encodeURIComponent(branch)}`);
  return {
    sha: data.sha,
    message: String(data.commit?.message || "").split("\n")[0],
    author: data.commit?.author?.name || data.author?.login || "",
    date: data.commit?.author?.date || null,
  };
};

/**
 * Download the repository at one commit into a fresh folder under WORK_ROOT.
 * Returns the folder path; the caller must delete it with removeSnapshot().
 */
const downloadSnapshot = async (owner, repo, sha) => {
  assertName(owner, "owner");
  assertName(repo, "repository name");
  if (!/^[0-9a-f]{40}$/.test(sha)) throw httpError(400, "Invalid commit SHA");

  fs.mkdirSync(WORK_ROOT, { recursive: true });
  const dir = path.join(WORK_ROOT, `${repo}-${sha.slice(0, 7)}-${crypto.randomBytes(4).toString("hex")}`);
  fs.mkdirSync(dir);

  let res;
  try {
    res = await fetch(`${API}/repos/${owner}/${repo}/tarball/${sha}`, { headers: headers(), redirect: "follow" });
  } catch (e) {
    removeSnapshot(dir);
    throw httpError(503, `Could not download the repository: ${e.message}`);
  }
  if (!res.ok || !res.body) {
    removeSnapshot(dir);
    throw httpError(502, `GitHub archive download failed (${res.status})`);
  }
  const size = Number(res.headers.get("content-length") || 0);
  if (size > MAX_ARCHIVE_BYTES) {
    removeSnapshot(dir);
    throw httpError(413, "Repository archive is larger than 200 MB.");
  }

  try {
    // GitHub wraps everything in one top-level folder; strip it. Skip links for safety.
    await pipeline(
      Readable.fromWeb(res.body),
      tar.x({ cwd: dir, strip: 1, filter: (_p, entry) => entry.type !== "SymbolicLink" && entry.type !== "Link" })
    );
  } catch (e) {
    removeSnapshot(dir);
    throw httpError(502, `Could not unpack the repository: ${e.message}`);
  }
  return dir;
};

const removeSnapshot = (dir) => {
  if (!dir) return;
  const resolved = path.resolve(dir);
  if (!resolved.startsWith(WORK_ROOT + path.sep)) return; // never delete outside the work root
  fs.rmSync(resolved, { recursive: true, force: true });
};

/** Open issues of a repository (pull requests, which the API also returns, are excluded). */
const listOpenIssues = async (owner, repo) => {
  assertName(owner, "owner");
  assertName(repo, "repository name");
  const { data } = await gh(`/repos/${owner}/${repo}/issues?state=open&per_page=100`);
  return data.filter((i) => !i.pull_request);
};

// ─── Write access (Phase 4): only ever on smart-sdlc/* branches ────────
const PLATFORM_BRANCH = /^smart-sdlc\/[A-Za-z0-9._-]+$/;

const ghSend = async (method, urlPath, body) => {
  let res;
  try {
    res = await fetch(`${API}${urlPath}`, {
      method,
      headers: { ...headers(), "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    throw httpError(503, `Could not reach GitHub: ${e.message}`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = httpError(res.status === 401 ? 503 : res.status === 403 ? 403 : 502, `GitHub API error (${res.status}): ${data.message || res.statusText}`);
    err.githubStatus = res.status;
    throw err;
  }
  return data;
};

/**
 * Commit a set of files on top of `baseSha` and point a smart-sdlc/* branch at it.
 * The base commit's tree is kept; files are added or replaced. Never touches other branches.
 * @param {{path: string, content: string}[]} files
 * @returns {{ sha: string, url: string }}
 */
const commitFilesToBranch = async (owner, repo, branch, baseSha, files, message) => {
  assertName(owner, "owner");
  assertName(repo, "repository name");
  if (!PLATFORM_BRANCH.test(branch)) throw httpError(400, "The platform only writes to smart-sdlc/* branches.");
  if (!/^[0-9a-f]{40}$/.test(baseSha)) throw httpError(400, "Invalid base commit SHA");

  const base = await ghSend("GET", `/repos/${owner}/${repo}/git/commits/${baseSha}`);
  const entries = [];
  for (const f of files) {
    const blob = await ghSend("POST", `/repos/${owner}/${repo}/git/blobs`, {
      content: Buffer.from(f.content, "utf8").toString("base64"),
      encoding: "base64",
    });
    entries.push({ path: f.path, mode: "100644", type: "blob", sha: blob.sha });
  }
  const tree = await ghSend("POST", `/repos/${owner}/${repo}/git/trees`, { base_tree: base.tree.sha, tree: entries });
  const commit = await ghSend("POST", `/repos/${owner}/${repo}/git/commits`, { message, tree: tree.sha, parents: [baseSha] });

  try {
    await ghSend("PATCH", `/repos/${owner}/${repo}/git/refs/heads/${branch}`, { sha: commit.sha, force: true });
  } catch (e) {
    if (e.githubStatus !== 404 && e.githubStatus !== 422) throw e;
    await ghSend("POST", `/repos/${owner}/${repo}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit.sha });
  }
  return { sha: commit.sha, url: `https://github.com/${owner}/${repo}/commit/${commit.sha}` };
};

/** The workflow run GitHub started for a pushed commit (null until it appears). */
const findWorkflowRun = async (owner, repo, headSha) => {
  assertName(owner, "owner");
  assertName(repo, "repository name");
  const { data } = await gh(`/repos/${owner}/${repo}/actions/runs?head_sha=${headSha}&per_page=20`);
  const runs = (data.workflow_runs || []).filter((r) => r.head_sha === headSha);
  return runs.sort((a, b) => b.id - a.id)[0] || null;
};

const getWorkflowRun = async (owner, repo, runId) => {
  assertName(owner, "owner");
  assertName(repo, "repository name");
  const { data } = await gh(`/repos/${owner}/${repo}/actions/runs/${Number(runId)}`);
  return data;
};

/** Download a named artifact of a run and return its zip as a Buffer (null if missing). */
const downloadRunArtifact = async (owner, repo, runId, name) => {
  assertName(owner, "owner");
  assertName(repo, "repository name");
  const { data } = await gh(`/repos/${owner}/${repo}/actions/runs/${Number(runId)}/artifacts?per_page=50`);
  const artifact = (data.artifacts || []).find((a) => a.name === name && !a.expired);
  if (!artifact) return null;
  let res;
  try {
    // GitHub redirects to a pre-signed storage URL; fetch drops the auth header on that hop.
    res = await fetch(`${API}/repos/${owner}/${repo}/actions/artifacts/${artifact.id}/zip`, { headers: headers(), redirect: "follow" });
  } catch (e) {
    throw httpError(503, `Could not download test results: ${e.message}`);
  }
  if (!res.ok) throw httpError(502, `Artifact download failed (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
};

/** Plain-text log of a failed job, used when the results file is missing. */
const getRunLogTail = async (owner, repo, runId, maxChars = 6000) => {
  const { data } = await gh(`/repos/${owner}/${repo}/actions/runs/${Number(runId)}/jobs`);
  const job = (data.jobs || [])[0];
  if (!job) return "";
  const res = await fetch(`${API}/repos/${owner}/${repo}/actions/jobs/${job.id}/logs`, { headers: headers(), redirect: "follow" });
  if (!res.ok) return "";
  const text = await res.text();
  return text.slice(-maxChars);
};

const blobUrl = (repository, sha, file, line) =>
  `https://github.com/${repository.owner}/${repository.name}/blob/${sha}/${file}${line ? `#L${line}` : ""}`;

module.exports = {
  parseRepoRef,
  forkRepo,
  WORK_ROOT,
  status,
  listRepos,
  getRepo,
  listBranches,
  getHeadCommit,
  downloadSnapshot,
  removeSnapshot,
  blobUrl,
  commitFilesToBranch,
  listOpenIssues,
  findWorkflowRun,
  getWorkflowRun,
  downloadRunArtifact,
  getRunLogTail,
};
