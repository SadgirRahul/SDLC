import React, { useCallback, useEffect, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { AlertTriangle, Loader2 } from "lucide-react";
import LifecyclePipeline from "../components/visual/LifecyclePipeline";
import OverviewPhase from "./phases/OverviewPhase";
import AppHeader from "../components/AppHeader";
import ExportMenu from "../components/ExportMenu";
import NextStep from "../components/NextStep";
import { PHASES, isPhaseOpen } from "./phases/phaseMeta";
import RequirementsPhase from "./phases/RequirementsPhase";
import PhasePlaceholder from "./phases/PhasePlaceholder";
import DesignPhase from "./phases/DesignPhase";
import DevelopmentPhase from "./phases/DevelopmentPhase";
import TestingPhase from "./phases/TestingPhase";
import DeploymentPhase from "./phases/DeploymentPhase";
import MaintenancePhase from "./phases/MaintenancePhase";
import { apiErrorMessage, getProject } from "../services/projectsApi";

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
      <div className="min-h-screen bg-canvas">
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
      <div className="min-h-screen bg-canvas">
        <AppHeader crumbs={[{ label: "Projects", to: "/" }]} />
        <div className="flex items-center justify-center gap-2 p-10 text-sm text-dim">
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
    <div className="flex min-h-screen flex-col bg-canvas">
      <AppHeader crumbs={[{ label: "Projects", to: "/" }, { label: project.name }]} project={project} right={<ExportMenu projectId={project.id} />} />
      <div className="flex flex-1 flex-col lg:flex-row">
        <LifecyclePipeline project={project} active={phase} />
        <div className="min-w-0 flex-1" style={meta ? { "--phase": `var(--c-ph-${meta.key})` } : { "--phase": "var(--c-ph-overview)" }}>
          <NextStep project={project} phase={phase} />
          <div key={phase} className="animate-rise-in">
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
    </div>
  );
};

export default ProjectWorkspace;
