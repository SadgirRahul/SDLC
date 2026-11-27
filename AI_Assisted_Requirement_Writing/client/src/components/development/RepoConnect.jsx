import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, FolderGit2, GitBranch, GitFork, Globe, Loader2, Lock, Search, Star, User } from "lucide-react";
import { apiErrorMessage, connectRepository, forkGithubRepo, listGithubBranches, listGithubRepos, lookupGithubRepo } from "../../services/projectsApi";

/** Pick a GitHub repository + branch for the project. The token stays on the server. */
const RepoConnect = ({ projectId, current, integration, onConnected, onCancel }) => {
  const [repos, setRepos] = useState(null);
  const [repoKey, setRepoKey] = useState(current ? `${current.owner}/${current.name}` : "");
  const [branches, setBranches] = useState([]);
  const [branch, setBranch] = useState(current?.branch || "");
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");

  const ghOk = integration?.github?.connected;
  const [mode, setMode] = useState("mine"); // "mine" | "public"
  const [ref, setRef] = useState("");
  const [found, setFound] = useState(null); // { repo, branches }
  const [pubBranch, setPubBranch] = useState("");
  // Only actions on this tab block its buttons (background loading of "My repositories" must not).
  const pubBusy = ["lookup", "save", "fork"].includes(loading);

  const lookup = async (e) => {
    e?.preventDefault();
    if (!ref.trim()) return;
    setLoading("lookup");
    setError("");
    setFound(null);
    try {
      const r = await lookupGithubRepo(ref.trim());
      setFound(r);
      setPubBranch(r.requestedBranch || r.repo.defaultBranch || r.branches[0]?.name || "");
    } catch (err) {
      setError(apiErrorMessage(err, "Could not find that repository."));
    } finally {
      setLoading("");
    }
  };

  const connectPublic = async () => {
    setLoading("save");
    setError("");
    try {
      onConnected(await connectRepository(projectId, { owner: found.repo.owner, name: found.repo.name, branch: pubBranch }));
    } catch (err) {
      setError(apiErrorMessage(err, "Could not connect the repository."));
    } finally {
      setLoading("");
    }
  };

  const forkAndConnect = async () => {
    setLoading("fork");
    setError("");
    try {
      const fork = await forkGithubRepo(found.repo.owner, found.repo.name);
      onConnected(await connectRepository(projectId, { owner: fork.owner, name: fork.name, branch: pubBranch }));
    } catch (err) {
      setError(apiErrorMessage(err, "Could not fork the repository."));
    } finally {
      setLoading("");
    }
  };

  useEffect(() => {
    if (!ghOk) return;
    setLoading("repos");
    listGithubRepos()
      .then(setRepos)
      .catch((e) => setError(apiErrorMessage(e, "Could not list repositories.")))
      .finally(() => setLoading(""));
  }, [ghOk]);

  useEffect(() => {
    if (!repoKey) return setBranches([]);
    const [owner, name] = repoKey.split("/");
    setLoading("branches");
    listGithubBranches(owner, name)
      .then((list) => {
        setBranches(list);
        const repo = repos?.find((r) => r.fullName === repoKey);
        setBranch((b) => (list.some((x) => x.name === b) ? b : repo?.defaultBranch || list[0]?.name || ""));
      })
      .catch((e) => setError(apiErrorMessage(e, "Could not list branches.")))
      .finally(() => setLoading(""));
  }, [repoKey, repos]);

  const save = async () => {
    const [owner, name] = repoKey.split("/");
    setLoading("save");
    setError("");
    try {
      onConnected(await connectRepository(projectId, { owner, name, branch }));
    } catch (e) {
      setError(apiErrorMessage(e, "Could not connect the repository."));
    } finally {
      setLoading("");
    }
  };

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0f2040] text-white">
          <FolderGit2 size={20} />
        </span>
        <div>
          <h2 className="text-base font-semibold text-slate-900">Connect the project's GitHub repository</h2>
          <p className="text-sm text-slate-500">Your own repositories or any public one. The code is downloaded for analysis and deleted afterwards.</p>
        </div>
      </div>

      <ul className="flex flex-col gap-1.5 text-sm">
        <li className="flex items-center gap-2">
          {ghOk ? <CheckCircle2 size={15} className="text-emerald-600" /> : <AlertTriangle size={15} className="text-red-600" />}
          {ghOk ? (
            <span>
              GitHub connected as <strong>{integration.github.login}</strong>
            </span>
          ) : (
            <span className="text-red-700">GitHub not connected: {integration?.github?.reason || "checking…"}</span>
          )}
        </li>
        <li className="flex items-center gap-2">
          {integration?.analysisService?.running ? (
            <CheckCircle2 size={15} className="text-emerald-600" />
          ) : (
            <AlertTriangle size={15} className="text-amber-600" />
          )}
          {integration?.analysisService?.running ? (
            <span>
              Analysis service running (
              {Object.entries(integration.analysisService.tools || {})
                .filter(([, v]) => v)
                .map(([k]) => k)
                .join(", ")}
              )
            </span>
          ) : (
            <span className="text-amber-800">{integration?.analysisService?.error || "Analysis service status unknown"}</span>
          )}
        </li>
      </ul>

      {ghOk ? (
        <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-sm" role="tablist" aria-label="Repository source">
          {[
            ["mine", "My repositories", User],
            ["public", "Any public repository", Globe],
          ].map(([k, l, Icon]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={mode === k}
              onClick={() => {
                setMode(k);
                setError("");
              }}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${mode === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
            >
              <Icon size={14} /> {l}
            </button>
          ))}
        </div>
      ) : null}

      {ghOk && mode === "public" ? (
        <div className="flex flex-col gap-3">
          <form onSubmit={lookup} className="flex flex-col gap-2 sm:flex-row">
            <label className="relative flex-1">
              <span className="sr-only">GitHub repository</span>
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={ref}
                onChange={(e) => setRef(e.target.value)}
                placeholder="https://github.com/owner/repository  or  owner/repository"
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-[#185fa5] focus:outline-none focus:ring-2 focus:ring-[#185fa5]/20"
              />
            </label>
            <button type="submit" disabled={!ref.trim() || pubBusy} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0f2040] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1b3460] disabled:opacity-60">
              {loading === "lookup" ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />} Find
            </button>
          </form>
          {found ? (
            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex flex-wrap items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-slate-700 ring-1 ring-slate-200">
                  <FolderGit2 size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <a href={found.repo.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-sm font-semibold text-[#185fa5] no-underline hover:underline">
                    {found.repo.fullName} <ExternalLink size={12} />
                  </a>
                  {found.repo.description ? <p className="mt-0.5 line-clamp-2 text-sm text-slate-600">{found.repo.description}</p> : null}
                  <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    {found.repo.language ? <span>{found.repo.language}</span> : null}
                    <span className="inline-flex items-center gap-1">
                      <Star size={11} /> {found.repo.stars.toLocaleString()}
                    </span>
                    <span>{found.repo.sizeKb > 1024 ? `${(found.repo.sizeKb / 1024).toFixed(1)} MB` : `${found.repo.sizeKb} KB`}</span>
                    {found.repo.archived ? <span className="text-amber-700">Archived</span> : null}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${found.repo.canPush ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}
                >
                  {found.repo.canPush ? <CheckCircle2 size={12} /> : <Lock size={12} />}
                  {found.repo.canPush ? "You can write to it" : "Read-only for you"}
                </span>
              </div>
              {!found.repo.canPush ? (
                <p className="rounded-md bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
                  Code review and deployment checks work on any public repository. <strong>Running tests</strong> pushes them to a branch and
                  uses GitHub Actions, which needs write access, so fork it to your account to do the full lifecycle.
                </p>
              ) : null}
              {found.repo.sizeKb > 200 * 1024 ? (
                <p className="text-xs text-amber-700">This is a large repository; downloading and analysing it can take several minutes.</p>
              ) : null}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <label className="flex flex-1 flex-col gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500" htmlFor="pub-branch">
                  Branch
                  <select
                    id="pub-branch"
                    value={pubBranch}
                    onChange={(e) => setPubBranch(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-800"
                  >
                    {found.branches.map((b) => (
                      <option key={b.name} value={b.name}>
                        {b.name}
                        {b.name === found.repo.defaultBranch ? " (default)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                {onCancel ? (
                  <button type="button" onClick={onCancel} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">
                    Cancel
                  </button>
                ) : null}
                {!found.repo.canPush ? (
                  <button
                    type="button"
                    onClick={forkAndConnect}
                    disabled={!pubBranch || pubBusy}
                    title="Creates a copy in your GitHub account so tests can be pushed and run"
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#185fa5] px-4 py-2 text-sm font-semibold text-[#185fa5] hover:bg-[#185fa5]/5 disabled:opacity-60"
                  >
                    {loading === "fork" ? <Loader2 size={15} className="animate-spin" /> : <GitFork size={15} />}
                    {loading === "fork" ? "Forking…" : "Fork to my account"}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={connectPublic}
                  disabled={!pubBranch || pubBusy}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#185fa5] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0f4d89] disabled:opacity-60"
                >
                  {loading === "save" ? <Loader2 size={15} className="animate-spin" /> : <GitBranch size={15} />}
                  {found.repo.canPush ? "Connect" : "Connect read-only"}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Paste a link such as https://github.com/expressjs/express or type owner/repository, then press Find.</p>
          )}
        </div>
      ) : null}

      {ghOk && mode === "mine" ? (
        <div className="grid gap-3 md:grid-cols-[2fr_1fr_auto] md:items-end">
          <label className="flex flex-col gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500" htmlFor="repo-select">
            Repository
            <select
              id="repo-select"
              value={repoKey}
              onChange={(e) => setRepoKey(e.target.value)}
              disabled={!repos}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-800"
            >
              <option value="">{repos ? "Choose a repository…" : "Loading repositories…"}</option>
              {(repos || []).map((r) => (
                <option key={r.fullName} value={r.fullName}>
                  {r.fullName}
                  {r.private ? " (private)" : ""}
                  {r.language ? ` · ${r.language}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500" htmlFor="branch-select">
            Branch
            <select
              id="branch-select"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              disabled={!branches.length}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-800"
            >
              {branches.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            {onCancel ? (
              <button type="button" onClick={onCancel} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">
                Cancel
              </button>
            ) : null}
            <button
              type="button"
              onClick={save}
              disabled={!repoKey || !branch || !!loading}
              className="inline-flex items-center gap-2 rounded-lg bg-[#185fa5] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0f4d89] disabled:opacity-60"
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : <GitBranch size={15} />}
              Connect
            </button>
          </div>
        </div>
      ) : null}
      {!ghOk ? (
        <p className="flex items-center gap-2 rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">
          <Lock size={14} /> Add GITHUB_TOKEN to server/.env (scopes: repo, workflow) and restart the server.
        </p>
      ) : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </section>
  );
};

export default RepoConnect;
