import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Network } from "lucide-react";
import { PHASES } from "../pages/phases/phaseMeta";

const VERB = {
  design: "Generate the architecture and diagrams from the approved requirements.",
  development: "Connect the GitHub repository and review the code against the requirements.",
  testing: "Generate and run tests for the requirements.",
  deployment: "Check release readiness and get a GO / NO-GO.",
  maintenance: "Triage issues and plan fixes.",
};

/** One clear "what next" button once the phase you are on is approved. */
const NextStep = ({ project, phase }) => {
  const idx = PHASES.findIndex((p) => p.key === phase);
  if (idx < 0) return null;
  const state = project.phases.find((p) => p.key === phase);
  if (!state || state.status !== "approved") return null;
  const label = PHASES[idx].label;
  const next = PHASES[idx + 1];
  const nextState = next ? project.phases.find((p) => p.key === next.key) : null;
  const version = state.approvedVersion ? ` v${state.approvedVersion}` : "";

  if (state.stale) return null; // the phase's own banner already asks for a re-run
  if (!next) {
    return (
      <Bar tone="slate" icon={<CheckCircle2 size={16} />} text={`${label}${version} is up to date. The lifecycle is complete.`}>
        <Link to={`/projects/${project.id}/overview`} className="inline-flex items-center gap-1.5 rounded-lg bg-[#185fa5] px-4 py-2 text-sm font-semibold text-white no-underline hover:bg-[#0f4d89]">
          <Network size={14} /> See the traceability overview
        </Link>
      </Bar>
    );
  }
  if (!nextState || nextState.status === "locked") return null;
  const alreadyDone = nextState.status === "approved" && !nextState.stale;
  return (
    <Bar
      tone={alreadyDone ? "slate" : "emerald"}
      icon={<CheckCircle2 size={16} />}
      text={
        alreadyDone
          ? `${label}${version} is approved and ${next.label} is done.`
          : `${label}${version} is approved. ${VERB[next.key] || ""}`
      }
    >
      <Link
        to={`/projects/${project.id}/${next.key}`}
        className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold no-underline ${
          alreadyDone ? "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50" : "bg-emerald-600 text-white hover:bg-emerald-700"
        }`}
      >
        {alreadyDone ? `Go to ${next.label}` : `Continue to ${next.label}`} <ArrowRight size={14} />
      </Link>
    </Bar>
  );
};

const Bar = ({ tone, icon, text, children }) => (
  <div
    className={`flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2.5 text-sm sm:px-8 ${
      tone === "emerald" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-700"
    }`}
  >
    <span className="inline-flex items-center gap-2">
      {icon} {text}
    </span>
    <span className="ml-auto">{children}</span>
  </div>
);

export default NextStep;
