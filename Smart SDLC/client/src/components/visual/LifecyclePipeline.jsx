import React, { useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import { Lock, Network, Pencil, RefreshCw } from "lucide-react";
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

/** Small marker on a phase circle: open draft, running job, out of date, or open issues. */
const marker = (phase) => {
  if (!phase) return null;
  if (phase.generating || phase.status === "generating") return { spin: true, label: "Running now" };
  if (phase.stale) return { Icon: RefreshCw, cls: "bg-red-500", label: "Out of date: an earlier phase changed. Re-run and approve this phase." };
  if (phase.status === "approved" && phase.hasDraft) return { Icon: Pencil, cls: "bg-amber-400", label: "Draft open: approve or discard it" };
  if (phase.status === "active" && phase.openIssues) return { count: phase.openIssues, label: `${phase.openIssues} open issues` };
  return null;
};

/** Height of the pinned pipeline in px. Phase tab rows stick right below it (header 59 + this). */
export const PIPELINE_HEIGHT = 56;

/**
 * The project's navigation: Overview plus the six phases as a connected pipeline, pinned under the
 * header. Node colour shows status, a small marker flags open drafts / issues, hover shows details.
 */
const LifecyclePipeline = ({ project, active }) => {
  const overviewOpen = project.phases.find((p) => p.key === "requirements")?.status === "approved";
  const overviewActive = active === "overview";
  const navRef = useRef(null);
  // On narrow screens the strip scrolls sideways: keep the current phase in view.
  useEffect(() => {
    const nav = navRef.current;
    const current = nav?.querySelector('[aria-current="page"]');
    if (nav && current && nav.scrollWidth > nav.clientWidth) {
      nav.scrollTo({ left: current.offsetLeft - nav.clientWidth / 2 + current.offsetWidth / 2, behavior: "smooth" });
    }
  }, [active]);
  return (
    <nav
      ref={navRef}
      aria-label="Project navigation"
      className="sticky top-[59px] z-30 h-14 overflow-x-auto overflow-y-hidden border-b border-slate-200 bg-white/95 backdrop-blur"
    >
      <ol className="mx-auto flex h-full min-w-[960px] max-w-7xl items-center px-3 sm:px-6">
        {overviewOpen ? (
          <li className="mr-3 flex flex-none items-center border-r border-slate-200 pr-3">
            <NavLink
              to={`/projects/${project.id}/overview`}
              aria-current={overviewActive ? "page" : undefined}
              title="Overview: traceability of every requirement across all phases"
              className={`group flex items-center gap-2 rounded-xl px-2 py-1.5 no-underline transition ${overviewActive ? "" : "opacity-70 hover:bg-slate-100 hover:opacity-100"}`}
            >
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-full text-white ${
                  overviewActive ? "bg-[#185fa5] ring-4 ring-[#185fa5]/20" : "bg-gradient-to-br from-[#185fa5] to-[#1d9e75]"
                }`}
              >
                <Network size={16} />
              </span>
              <span className={`whitespace-nowrap text-sm font-semibold ${overviewActive ? "text-[#185fa5]" : "text-slate-700"}`}>Overview</span>
            </NavLink>
          </li>
        ) : null}
        {PHASES.map((meta, i) => {
          const phase = project.phases.find((p) => p.key === meta.key);
          const open = isPhaseOpen(phase);
          const Icon = meta.icon;
          const isActive = active === meta.key;
          const mark = marker(phase);
          const status = phaseStatusLabel(phase);
          const prev = PHASES[i - 1];
          const tip = open ? `${i + 1}. ${meta.label}: ${status}${mark?.label ? `
${mark.label}` : ""}` : `${meta.label}: locked. Approve ${prev?.label || "the previous phase"} to unlock.`;
          const node = (
            <span
              className={`relative flex items-center gap-2 rounded-xl px-2.5 py-1.5 transition ${
                isActive ? "" : open ? "opacity-60 group-hover:bg-slate-100 group-hover:opacity-100" : "opacity-50"
              }`}
            >
              <span
                className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                  isActive ? "bg-[#185fa5] text-white ring-4 ring-[#185fa5]/20" : NODE[phase?.status] || NODE.locked
                }`}
              >
                {open ? <Icon size={16} /> : <Lock size={14} />}
                {mark?.spin ? (
                  <span className="pointer-events-none absolute -inset-1 animate-spin rounded-full border-2 border-sky-500 border-r-transparent border-t-transparent" aria-label={mark.label} />
                ) : null}
                {mark && !mark.spin ? (
                  mark.count ? (
                    <span className="absolute -right-2 -top-1.5 min-w-[18px] rounded-full bg-red-500 px-1 text-center text-[10px] font-bold leading-[18px] text-white ring-2 ring-white" aria-label={mark.label}>
                      {mark.count > 99 ? "99+" : mark.count}
                    </span>
                  ) : (
                    <span className={`absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full text-white ring-2 ring-white ${mark.cls}`} aria-label={mark.label}>
                      <mark.Icon size={9} strokeWidth={3} />
                    </span>
                  )
                ) : null}
              </span>
              <span className={`whitespace-nowrap text-sm font-semibold ${isActive ? "text-[#185fa5]" : open ? "text-slate-700" : "text-slate-400"}`}>{meta.label}</span>
              <span className="sr-only">({status})</span>
            </span>
          );
          return (
            <li key={meta.key} className="flex flex-1 items-center last:flex-none">
              {open ? (
                <NavLink to={`/projects/${project.id}/${meta.key}`} aria-current={isActive ? "page" : undefined} title={tip} className="group flex-none rounded-xl no-underline">
                  {node}
                </NavLink>
              ) : (
                <span className="flex-none cursor-not-allowed" title={tip} aria-disabled="true">
                  {node}
                </span>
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
};

export default LifecyclePipeline;
