import React from "react";
import { NavLink } from "react-router-dom";
import { Lock } from "lucide-react";
import { PHASES, isPhaseOpen, phaseStatusLabel } from "../../pages/phases/phaseMeta";

const NODE = {
  approved: "bg-emerald-500 text-white",
  active: "bg-emerald-500 text-white",
  draft: "bg-amber-400 text-white",
  generating: "bg-sky-500 text-white animate-pulse",
  ready: "bg-white text-[#185fa5] border-2 border-[#185fa5]",
  not_started: "bg-white text-slate-500 border-2 border-slate-300",
  locked: "bg-slate-100 text-slate-400",
};
const done = (p) => p?.status === "approved" || p?.status === "active";

/** Height of the pinned pipeline in px. Phase tab rows stick right below it (header 59 + this). */
export const PIPELINE_HEIGHT = 56;

/**
 * The six phases as a connected pipeline, pinned under the header. Node colour shows each
 * phase's status (hover for details); the phase being viewed is highlighted, the others dimmed.
 */
const LifecyclePipeline = ({ project, active }) => (
  <nav
    aria-label="Lifecycle progress"
    className="sticky top-[59px] z-30 h-14 overflow-x-auto overflow-y-hidden border-b border-slate-200 bg-white/95 backdrop-blur"
  >
    <ol className="mx-auto flex h-full min-w-[880px] max-w-7xl items-center px-3 sm:px-6">
      {PHASES.map((meta, i) => {
        const phase = project.phases.find((p) => p.key === meta.key);
        const open = isPhaseOpen(phase);
        const Icon = meta.icon;
        const isActive = active === meta.key;
        const node = (
          <span
            className={`relative flex items-center gap-2 rounded-xl px-2.5 py-1.5 transition ${
              isActive ? "bg-[#185fa5] shadow-md shadow-[#185fa5]/30" : "opacity-60 group-hover:bg-slate-100 group-hover:opacity-100"
            }`}
          >
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                isActive ? "bg-white text-[#185fa5]" : NODE[phase?.status] || NODE.locked
              }`}
              title={`${meta.label}: ${phaseStatusLabel(phase)}`}
            >
              {open ? <Icon size={16} /> : <Lock size={14} />}
            </span>
            <span className="flex flex-col items-start leading-tight">
              <span className={`whitespace-nowrap text-sm font-semibold ${isActive ? "text-white" : open ? "text-slate-700" : "text-slate-400"}`}>
                {meta.label}
              </span>
            </span>
            {isActive ? (
              <span className="absolute -bottom-[9px] left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 bg-[#185fa5]" aria-hidden="true" />
            ) : null}
          </span>
        );
        return (
          <li key={meta.key} className="flex flex-1 items-center last:flex-none">
            {open ? (
              <NavLink
                to={`/projects/${project.id}/${meta.key}`}
                aria-current={isActive ? "page" : undefined}
                className="group flex-none rounded-xl no-underline"
              >
                {node}
              </NavLink>
            ) : (
              <span className="group flex-none">{node}</span>
            )}
            {i < PHASES.length - 1 ? (
              <span className="relative mx-2 h-1 min-w-[16px] flex-1 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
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
