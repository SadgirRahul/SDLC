import React, { useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import { Lock, Network, Pencil, RefreshCw } from "lucide-react";
import { PHASES, isPhaseOpen, phaseStatusLabel, phaseVar } from "../../pages/phases/phaseMeta";

/** Height of the app header in px; the rail and the phase tab rows stick right below it. */
export const HEADER_HEIGHT = 56;

const done = (p) => (p?.status === "approved" || p?.status === "active") && !p?.stale;

/** Short status on the right of a rail item. */
const meta = (phase) => {
  if (!phase || phase.status === "locked") return null;
  if (phase.generating || phase.status === "generating") return { spin: true, label: "Running now" };
  if (phase.stale) return { tag: "stale", cls: "border-orange-200 text-orange-600", label: "Out of date: an earlier phase changed. Re-run and approve this phase." };
  if (phase.status === "active" && phase.openIssues) return { count: phase.openIssues, label: `${phase.openIssues} open issues` };
  if (phase.status === "approved" && phase.hasDraft) return { Icon: Pencil, text: `v${phase.approvedVersion}`, label: "Draft open: approve or discard it" };
  if (phase.status === "approved" && phase.approvedVersion) return { text: `v${phase.approvedVersion}` };
  if (phase.status === "draft") return { text: "draft" };
  if (phase.status === "ready" || phase.status === "not_started") return { text: "ready" };
  return null;
};

const Meta = ({ m }) => {
  if (!m) return null;
  if (m.spin) return <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-accent border-r-transparent" aria-label={m.label} />;
  if (m.count) {
    return (
      <span className="rounded bg-violet-100 px-1.5 font-mono text-[11px] font-medium text-violet-800" aria-label={m.label}>
        {m.count > 99 ? "99+" : m.count}
      </span>
    );
  }
  if (m.tag) {
    return (
      <span className={`rounded border px-1.5 font-mono text-[11px] font-medium ${m.cls}`} aria-label={m.label} title={m.label}>
        {m.tag}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 font-mono text-xs text-dim" title={m.label}>
      {m.Icon ? <m.Icon size={11} className="text-amber-600" aria-label={m.label} /> : null}
      {m.text}
    </span>
  );
};

/**
 * Project navigation: Overview plus the six phases, each with its own colour. A vertical rail
 * on wide screens, a scrolling strip on narrow ones. The phase you are on has a pulsing dot.
 */
const LifecyclePipeline = ({ project, active }) => {
  const overviewOpen = project.phases.find((p) => p.key === "requirements")?.status === "approved";
  const navRef = useRef(null);
  const current = project.phases.filter(done).length;

  // On narrow screens the strip scrolls sideways: keep the current phase in view.
  useEffect(() => {
    const nav = navRef.current;
    const cur = nav?.querySelector('[aria-current="page"]');
    if (nav && cur && nav.scrollWidth > nav.clientWidth) {
      nav.scrollTo({ left: cur.offsetLeft - nav.clientWidth / 2 + cur.offsetWidth / 2, behavior: "smooth" });
    }
  }, [active]);

  const item = (isActive, open) =>
    `group flex flex-none items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm no-underline transition lg:flex-auto ${
      isActive ? "bg-muted text-fg" : open ? "text-fg-2 hover:bg-subtle hover:text-fg" : "cursor-not-allowed text-faint"
    }`;

  return (
    <aside
      className="z-30 border-b border-line bg-canvas lg:sticky lg:top-14 lg:h-[calc(100vh-56px)] lg:w-60 lg:flex-none lg:overflow-y-auto lg:border-b-0 lg:border-r"
      aria-label="Project navigation"
    >
      <nav ref={navRef} className="relative flex gap-1 overflow-x-auto px-3 py-2 lg:flex-col lg:overflow-visible lg:px-3 lg:py-5">
        <p className="hidden px-2.5 pb-2 font-mono text-[11px] font-medium uppercase tracking-widest text-faint lg:block">Lifecycle</p>
        {overviewOpen ? (
          <NavLink
            to={`/projects/${project.id}/overview`}
            aria-current={active === "overview" ? "page" : undefined}
            title="Overview: traceability of every requirement across all phases"
            className={item(active === "overview", true)}
          >
            <Network size={15} className="text-phase-overview" aria-hidden="true" />
            <span className={`flex-1 whitespace-nowrap ${active === "overview" ? "font-semibold" : ""}`}>Overview</span>
          </NavLink>
        ) : null}
        {overviewOpen ? <span className="mx-2.5 hidden h-px bg-line lg:my-2 lg:block" aria-hidden="true" /> : null}

        {PHASES.map((m, i) => {
          const phase = project.phases.find((p) => p.key === m.key);
          const open = isPhaseOpen(phase);
          const isActive = active === m.key;
          const status = phaseStatusLabel(phase);
          const prev = PHASES[i - 1];
          const tip = open ? `${i + 1}. ${m.label}: ${status}` : `${m.label}: locked. Approve ${prev?.label || "the previous phase"} to unlock.`;
          const body = (
            <>
              {open ? (
                <span
                  className={`h-2 w-2 flex-none rounded-full ${m.dot} ${isActive ? "animate-phase-pulse" : ""}`}
                  style={isActive ? { "--pulse": `var(--c-ph-${m.key})` } : undefined}
                  aria-hidden="true"
                />
              ) : (
                <Lock size={13} className="flex-none text-ghost" aria-hidden="true" />
              )}
              <span className={`flex-1 whitespace-nowrap ${isActive ? "font-semibold" : ""}`}>{m.label}</span>
              <span className="hidden lg:inline-flex">
                <Meta m={meta(phase)} />
              </span>
              <span className="sr-only">({status})</span>
            </>
          );
          return open ? (
            <NavLink key={m.key} to={`/projects/${project.id}/${m.key}`} aria-current={isActive ? "page" : undefined} title={tip} className={item(isActive, true)}>
              {body}
            </NavLink>
          ) : (
            <span key={m.key} className={item(false, false)} title={tip} aria-disabled="true">
              {body}
            </span>
          );
        })}

        <div className="mx-1 mt-5 hidden flex-col gap-2.5 rounded-xl border border-line p-3 lg:flex">
          <span className="font-mono text-[11px] font-medium uppercase tracking-widest text-faint">Pipeline</span>
          <div className="flex gap-1" aria-hidden="true">
            {PHASES.map((m, i) => {
              const phase = project.phases.find((p) => p.key === m.key);
              return (
                <span
                  key={m.key}
                  className={`h-1.5 flex-1 origin-left rounded-full animate-bar-grow ${done(phase) ? m.dot : "bg-muted"}`}
                  style={{ animationDelay: `${i * 70}ms`, ...(phase?.stale ? { background: `rgb(${phaseVar(m.key)} / 0.3)` } : null) }}
                />
              );
            })}
          </div>
          <span className="text-xs text-dim">
            {current} of {PHASES.length} phases current
          </span>
        </div>
      </nav>
    </aside>
  );
};

export default LifecyclePipeline;
