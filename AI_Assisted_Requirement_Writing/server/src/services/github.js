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
  return { owner: data.owner.login, name: data.name, private: data.private, defaultBranch: data.default_branch, url: data.html_url };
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

const blobUrl = (repository, sha, file, line) =>
  `https://github.com/${repository.owner}/${repository.name}/blob/${sha}/${file}${line ? `#L${line}` : ""}`;

module.exports = {
  WORK_ROOT,
  status,
  listRepos,
  getRepo,
  listBranches,
  getHeadCommit,
  downloadSnapshot,
  removeSnapshot,
  blobUrl,
};
