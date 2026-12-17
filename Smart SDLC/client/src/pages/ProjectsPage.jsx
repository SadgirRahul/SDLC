import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, FolderPlus, Loader2, Trash2 } from "lucide-react";
import AppHeader from "../components/AppHeader";
import { DOMAIN_OPTIONS } from "../components/DomainSelect";
import { PHASES, phaseStatusLabel } from "./phases/phaseMeta";
import { apiErrorMessage, createProject, deleteProject, listProjects } from "../services/projectsApi";

const formatDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";

const statusChip = {
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  ready: "bg-blue-50 text-blue-700 border-blue-200",
  draft: "bg-amber-50 text-amber-700 border-amber-200",
  generating: "bg-sky-50 text-sky-700 border-sky-200",
  not_started: "bg-subtle text-dim border-line",
  locked: "bg-subtle text-faint border-line",
};

// Approved phases show their own phase colour (see PHASES); these cover the other states.
const dotColor = {
  ready: "bg-line-strong",
  draft: "bg-amber-400",
  generating: "bg-sky-400",
  not_started: "bg-line-strong",
  locked: "bg-line",
};

const ProjectCard = ({ project, onDelete, index = 0 }) => {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const req = project.requirements || {};
  const reqPhase = project.phases?.find((p) => p.key === "requirements");

  return (
    <article
      className="flex animate-rise-in flex-col gap-4 rounded-xl border border-line bg-surface p-5 shadow-sm transition-colors hover:border-line-strong"
      style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-base font-semibold text-fg">{project.name}</h3>
          <p className="mt-1 line-clamp-2 text-sm text-dim">{project.description || "No description"}</p>
        </div>
        <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusChip[req.status] || statusChip.not_started}`}>
          {phaseStatusLabel(reqPhase)}
        </span>
      </div>

      <div className="flex items-center gap-1.5" aria-label="Phase progress">
        {PHASES.map((meta) => {
          const phase = project.phases?.find((p) => p.key === meta.key);
          return (
            <span
              key={meta.key}
              title={`${meta.label}: ${phaseStatusLabel(phase)}`}
              className={`h-1.5 flex-1 origin-left rounded-full animate-bar-grow ${
                (phase?.status === "approved" || phase?.status === "active") && !phase?.stale ? meta.dot : dotColor[phase?.status] || dotColor.locked
              }`}
              style={phase?.stale ? { background: `rgb(var(--c-ph-${meta.key}) / 0.3)` } : undefined}
            />
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-dim">
        <span>
          <strong className="font-semibold text-fg-2">{req.counts?.functional ?? 0}</strong> functional
        </span>
        <span>
          <strong className="font-semibold text-fg-2">{req.counts?.nonFunctional ?? 0}</strong> non-functional
        </span>
        {project.domain ? (
          <span>{DOMAIN_OPTIONS.find((d) => d.id === project.domain)?.name || project.domain}</span>
        ) : null}
        <span className="ml-auto">Updated {formatDate(project.updatedAt)}</span>
      </div>

      <div className="flex items-center gap-2 border-t border-line-soft pt-3">
        <Link
          to={`/projects/${project.id}/requirements`}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent no-underline hover:bg-accent-hover"
        >
          Open
        </Link>
        <div className="ml-auto flex items-center gap-2">
          {confirming ? (
            <>
              <span className="text-xs text-fg-3">Delete project and all versions?</span>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  await onDelete(project.id);
                  setDeleting(false);
                }}
                className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-red-700 disabled:opacity-60"
              >
                {deleting ? "Deleting…" : "Delete"}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-fg-3 hover:bg-subtle"
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-dim hover:bg-red-50 hover:text-red-600"
              title="Delete project"
            >
              <Trash2 size={14} />
              Delete
            </button>
          )}
        </div>
      </div>
    </article>
  );
};

const ProjectsPage = () => {
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      setProjects(await listProjects());
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load projects."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setCreateError("Give the project a name.");
      return;
    }
    setCreating(true);
    setCreateError("");
    try {
      const project = await createProject({ name: name.trim(), description: description.trim() });
      navigate(`/projects/${project.id}/requirements`);
    } catch (err) {
      setCreateError(apiErrorMessage(err, "Could not create the project."));
      setCreating(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setError(apiErrorMessage(err, "Could not delete the project."));
    }
  };

  return (
    <div className="min-h-screen bg-canvas">
      <AppHeader crumbs={[{ label: "Projects" }]} />

      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-8">
        <div>
          <h1 className="text-2xl font-bold text-fg">Projects</h1>
          <p className="mt-1 text-sm text-dim">
            Each project moves through six phases. A phase unlocks when the previous one is approved.
          </p>
        </div>

        <form
          onSubmit={handleCreate}
          className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 shadow-sm md:flex-row md:items-end"
        >
          <div className="flex flex-1 flex-col gap-1.5">
            <label htmlFor="project-name" className="text-xs font-semibold uppercase tracking-wide text-dim">
              Project name
            </label>
            <input
              id="project-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              placeholder="e.g. Online Shopping System"
              className="rounded-lg border border-line-strong px-3 py-2 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </div>
          <div className="flex flex-[2] flex-col gap-1.5">
            <label htmlFor="project-description" className="text-xs font-semibold uppercase tracking-wide text-dim">
              Description <span className="font-normal normal-case text-faint">(optional)</span>
            </label>
            <input
              id="project-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={2000}
              placeholder="One line about what the software does"
              className="rounded-lg border border-line-strong px-3 py-2 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </div>
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60"
          >
            {creating ? <Loader2 size={16} className="animate-spin" /> : <FolderPlus size={16} />}
            Create project
          </button>
        </form>
        {createError ? <p className="-mt-3 text-sm text-red-600">{createError}</p> : null}

        {error ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>{error}</span>
            <button type="button" onClick={load} className="ml-auto font-semibold underline">
              Retry
            </button>
          </div>
        ) : null}

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-dim">
            <Loader2 size={16} className="animate-spin" /> Loading projects…
          </div>
        ) : projects.length === 0 && !error ? (
          <div className="rounded-xl border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
            <p className="font-medium text-fg-2">No projects yet</p>
            <p className="mt-1 text-sm text-dim">Create one above to start with the Requirements phase.</p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {projects.map((p, i) => (
              <ProjectCard key={p.id} project={p} index={i} onDelete={handleDelete} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
};

export default ProjectsPage;
