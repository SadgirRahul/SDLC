import { Bug, ClipboardList, Code2, FlaskConical, PenTool, Rocket } from "lucide-react";

/**
 * The six SDLC phases, in order. Each phase reads the approved output of the one before it.
 * Each has its own colour (CSS variable --c-ph-<key> in index.css); `dot` / `text` / `soft` are the
 * full Tailwind class names, written out so the build keeps them.
 */
export const PHASES = [
  { key: "requirements", label: "Requirements", icon: ClipboardList, input: "Document or text", output: "Approved FR / NFR set", dot: "bg-phase-requirements", text: "text-phase-requirements", soft: "bg-phase-requirements/10" },
  { key: "design", label: "Design", icon: PenTool, input: "Approved requirements", output: "Architecture, diagrams, tech stack", dot: "bg-phase-design", text: "text-phase-design", soft: "bg-phase-design/10" },
  { key: "development", label: "Development", icon: Code2, input: "Requirements, design, GitHub repo", output: "Code review findings, code map", dot: "bg-phase-development", text: "text-phase-development", soft: "bg-phase-development/10" },
  { key: "testing", label: "Testing", icon: FlaskConical, input: "Requirements, code map", output: "Test cases and run results", dot: "bg-phase-testing", text: "text-phase-testing", soft: "bg-phase-testing/10" },
  { key: "deployment", label: "Deployment", icon: Rocket, input: "Code, test results", output: "Readiness report", dot: "bg-phase-deployment", text: "text-phase-deployment", soft: "bg-phase-deployment/10" },
  { key: "maintenance", label: "Maintenance", icon: Bug, input: "Everything, GitHub Issues", output: "Prioritised bugs, improvements", dot: "bg-phase-maintenance", text: "text-phase-maintenance", soft: "bg-phase-maintenance/10" },
];

/** CSS variable holding a phase's colour, for inline styles (e.g. the tab underline). */
export const phaseVar = (key) => `var(--c-ph-${key})`;

export const phaseStatusLabel = (phase) => {
  if (!phase) return "Locked";
  switch (phase.status) {
    case "approved": {
      if (!phase.approvedVersion) return "Approved";
      const extra = phase.stale ? " · out of date" : phase.generating ? " · generating" : phase.hasDraft ? " · draft open" : "";
      return `v${phase.approvedVersion} approved${extra}`;
    }
    case "generating":
      return "Generating…";
    case "active":
      return phase.openIssues != null ? `${phase.openIssues} open · ${phase.totalIssues} issues` : "Active";
    case "draft":
      return "Draft";
    case "not_started":
      return "Not started";
    case "ready":
      return "Ready";
    default:
      return "Locked";
  }
};

export const isPhaseOpen = (phase) => !!phase && phase.status !== "locked";
