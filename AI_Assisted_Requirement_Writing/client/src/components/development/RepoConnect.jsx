import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, FolderGit2, GitBranch, Loader2, Lock } from "lucide-react";
import { apiErrorMessage, connectRepository, listGithubBranches, listGithubRepos } from "../../services/projectsApi";

/** Pick a GitHub repository + branch for the project. The token stays on the server. */
const RepoConnect = ({ projectId, current, integration, onConnected, onCancel }) => {
  const [repos, setRepos] = useState(null);
  const [repoKey, setRepoKey] = useState(current ? `${current.owner}/${current.name}` : "");
  const [branches, setBranches] = useState([]);
  const [branch, setBranch] = useState(current?.branch || "");
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");

  const ghOk = integration?.github?.connected;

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
          <p className="text-sm text-slate-500">The code is read-only here: it is downloaded for analysis and deleted afterwards.</p>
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
      ) : (
        <p className="flex items-center gap-2 rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">
          <Lock size={14} /> Add GITHUB_TOKEN to server/.env (scopes: repo, workflow) and restart the server.
        </p>
      )}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </section>
  );
};

export default RepoConnect;
