import React from "react";
import { NavLink } from "react-router-dom";
import { Lock } from "lucide-react";
import { PHASES, isPhaseOpen, phaseStatusLabel } from "../../pages/phases/phaseMeta";

const NODE = {
  approved: "bg-emerald-500 text-white ring-emerald-200",
  active: "bg-emerald-500 text-white ring-emerald-200",
  draft: "bg-amber-400 text-white ring-amber-100",
  generating: "bg-sky-500 text-white ring-sky-100 animate-pulse",
  ready: "bg-white text-[#185fa5] ring-[#185fa5]/30 border-2 border-[#185fa5]",
  not_started: "bg-white text-slate-500 ring-slate-100 border-2 border-slate-300",
  locked: "bg-slate-100 text-slate-400 ring-transparent",
};
const TONE = { good: "text-emerald-600", warn: "text-amber-600", bad: "text-red-600" };
const done = (p) => p?.status === "approved" || p?.status === "active";

/**
 * The six phases as a connected pipeline, each with its headline number. Connectors fill in
 * as phases are approved, so the project's progress through the SDLC is visible at a glance.
 */
const LifecyclePipeline = ({ project, active }) => (
  <nav aria-label="Lifecycle progress" className="overflow-x-auto border-b border-slate-200 bg-white">
    <ol className="mx-auto flex min-w-[760px] max-w-7xl items-start px-4 py-3 sm:px-8">
      {PHASES.map((meta, i) => {
        const phase = project.phases.find((p) => p.key === meta.key);
        const open = isPhaseOpen(phase);
        const Icon = meta.icon;
        const isActive = active === meta.key;
        const node = (
          <span className="flex flex-col items-center gap-1 text-center">
            <span
              className={`flex h-10 w-10 items-center justify-center rounded-full ring-4 transition ${NODE[phase?.status] || NODE.locked} ${isActive ? "scale-110 shadow-md" : ""}`}
              title={`${meta.label}: ${phaseStatusLabel(phase)}`}
            >
              {open ? <Icon size={18} /> : <Lock size={15} />}
            </span>
            <span className={`text-xs font-semibold ${isActive ? "text-[#185fa5]" : open ? "text-slate-700" : "text-slate-400"}`}>{meta.label}</span>
            {phase?.metric ? (
              <span className="flex flex-col leading-tight">
                <span className={`text-sm font-bold tabular-nums ${TONE[phase.metric.tone] || "text-slate-900"}`}>{phase.metric.value}</span>
                <span className="text-[10px] uppercase tracking-wide text-slate-400">{phase.metric.label}</span>
              </span>
            ) : (
              <span className="text-[10px] uppercase tracking-wide text-slate-400">{phaseStatusLabel(phase)}</span>
            )}
          </span>
        );
        return (
          <li key={meta.key} className="flex flex-1 items-start">
            {open ? (
              <NavLink to={`/projects/${project.id}/${meta.key}`} className="flex-none rounded-lg px-1 no-underline hover:bg-slate-50">
                {node}
              </NavLink>
            ) : (
              <span className="flex-none px-1 opacity-80">{node}</span>
            )}
            {i < PHASES.length - 1 ? (
              <span className="relative mx-1 mt-5 h-1 flex-1 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                <span className={`absolute inset-y-0 left-0 rounded-full bg-emerald-400 transition-all duration-700 ${done(phase) ? "w-full" : "w-0"}`} />
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  </nav>
);

export default LifecyclePipeline;
