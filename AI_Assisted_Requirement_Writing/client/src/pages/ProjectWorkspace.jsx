import React, { useCallback, useEffect, useState } from "react";
import { Navigate, NavLink, useParams } from "react-router-dom";
import { AlertTriangle, Loader2, Lock, Network } from "lucide-react";
import LifecyclePipeline from "../components/visual/LifecyclePipeline";
import OverviewPhase from "./phases/OverviewPhase";
import AppHeader from "../components/AppHeader";
import { PHASES, isPhaseOpen, phaseStatusLabel } from "./phases/phaseMeta";
import RequirementsPhase from "./phases/RequirementsPhase";
import PhasePlaceholder from "./phases/PhasePlaceholder";
import DesignPhase from "./phases/DesignPhase";
import DevelopmentPhase from "./phases/DevelopmentPhase";
import TestingPhase from "./phases/TestingPhase";
import DeploymentPhase from "./phases/DeploymentPhase";
import MaintenancePhase from "./phases/MaintenancePhase";
import { apiErrorMessage, getProject } from "../services/projectsApi";

const statusTone = {
  approved: "text-emerald-300",
  ready: "text-sky-300",
  draft: "text-amber-300",
  generating: "text-sky-300",
  active: "text-emerald-300",
  not_started: "text-slate-400",
  locked: "text-slate-500",
};

const PhaseSidebar = ({ project, activePhase }) => (
  <nav
    className="flex shrink-0 gap-1 overflow-x-auto bg-[#13284d] p-2 lg:sticky lg:top-[59px] lg:self-start lg:h-[calc(100vh-59px)] lg:w-60 lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden lg:p-3"
    aria-label="SDLC phases"
  >
    {project.phases.find((p) => p.key === "requirements")?.status === "approved" ? (
      <NavLink
        to={`/projects/${project.id}/overview`}
        className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 no-underline transition ${activePhase === "overview" ? "bg-white/15 text-white" : "text-slate-200 hover:bg-white/10"}`}
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-[#185fa5] to-[#1d9e75]">
          <Network size={15} />
        </span>
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="whitespace-nowrap text-sm font-medium">Overview</span>
          <span className="whitespace-nowrap text-[11px] text-sky-300">Traceability</span>
        </span>
      </NavLink>
    ) : null}
    <p className="hidden px-2 pb-2 pt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 lg:block">
      Lifecycle
    </p>
    {PHASES.map((meta, index) => {
      const phase = project.phases.find((p) => p.key === meta.key);
      const open = isPhaseOpen(phase);
      const Icon = meta.icon;
      const isActive = activePhase === meta.key;
      const body = (
        <>
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/10 text-xs font-semibold">
            {open ? <Icon size={15} /> : <Lock size={13} />}
          </span>
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="whitespace-nowrap text-sm font-medium">
              <span className="text-slate-400">{index + 1}.</span> {meta.label}
            </span>
            <span className={`whitespace-nowrap text-[11px] ${statusTone[phase?.status] || statusTone.locked}`}>
              {phaseStatusLabel(phase)}
            </span>
          </span>
        </>
      );
      const base = "flex items-center gap-2.5 rounded-lg px-2.5 py-2 no-underline transition";
      if (!open) {
        const prev = PHASES[index - 1];
        return (
          <div
            key={meta.key}
            className={`${base} cursor-not-allowed text-slate-500`}
            title={prev ? `Approve ${prev.label} to unlock` : "Locked"}
            aria-disabled="true"
          >
            {body}
          </div>
        );
      }
      return (
        <NavLink
          key={meta.key}
          to={`/projects/${project.id}/${meta.key}`}
          className={`${base} ${isActive ? "bg-white/15 text-white" : "text-slate-200 hover:bg-white/10"}`}
        >
          {body}
        </NavLink>
      );
    })}
  </nav>
);

const ProjectWorkspace = () => {
  const { projectId, phase = "requirements" } = useParams();
  const [project, setProject] = useState(null);
  const [error, setError] = useState("");

  const refreshProject = useCallback(async () => {
    try {
      setProject(await getProject(projectId));
      setError("");
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load the project."));
    }
  }, [projectId]);

  useEffect(() => {
    setProject(null);
    refreshProject();
  }, [refreshProject]);

  if (phase !== "overview" && !PHASES.some((p) => p.key === phase)) {
    return <Navigate to={`/projects/${projectId}/requirements`} replace />;
  }

  if (error && !project) {
    return (
      <div className="min-h-screen bg-[#f3f4f6]">
        <AppHeader crumbs={[{ label: "Projects", to: "/" }]} />
        <div className="mx-auto mt-10 flex max-w-xl items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          {error}
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="min-h-screen bg-[#f3f4f6]">
        <AppHeader crumbs={[{ label: "Projects", to: "/" }]} />
        <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
          <Loader2 size={16} className="animate-spin" /> Loading project…
        </div>
      </div>
    );
  }

  const phaseState =
    phase === "overview" ? project.phases.find((p) => p.key === "requirements" && p.status === "approved") : project.phases.find((p) => p.key === phase);
  if (!isPhaseOpen(phaseState)) {
    return <Navigate to={`/projects/${projectId}/requirements`} replace />;
  }
  const meta = PHASES.find((p) => p.key === phase);

  return (
    <div className="flex min-h-screen flex-col bg-[#f3f4f6]">
      <AppHeader crumbs={[{ label: "Projects", to: "/" }, { label: project.name }]} />
      <div className="flex flex-1 flex-col lg:flex-row">
        <PhaseSidebar project={project} activePhase={phase} />
        <div className="min-w-0 flex-1">
          <LifecyclePipeline project={project} active={phase} />
          {phase === "overview" ? (
            <OverviewPhase project={project} />
          ) : phase === "requirements" ? (
            <RequirementsPhase project={project} onProjectChange={refreshProject} />
          ) : phase === "design" ? (
            <DesignPhase project={project} onProjectChange={refreshProject} />
          ) : phase === "development" ? (
            <DevelopmentPhase project={project} onProjectChange={refreshProject} />
          ) : phase === "testing" ? (
            <TestingPhase project={project} onProjectChange={refreshProject} />
          ) : phase === "deployment" ? (
            <DeploymentPhase project={project} onProjectChange={refreshProject} />
          ) : phase === "maintenance" ? (
            <MaintenancePhase project={project} onProjectChange={refreshProject} />
          ) : (
            <PhasePlaceholder project={project} meta={meta} />
          )}
        </div>
      </div>
    </div>
  );
};

export default ProjectWorkspace;
