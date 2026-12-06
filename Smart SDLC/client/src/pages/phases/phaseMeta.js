import { Bug, ClipboardList, Code2, FlaskConical, PenTool, Rocket } from "lucide-react";

/** The six SDLC phases, in order. Each phase reads the approved output of the one before it. */
export const PHASES = [
  { key: "requirements", label: "Requirements", icon: ClipboardList, input: "Document or text", output: "Approved FR / NFR set" },
  { key: "design", label: "Design", icon: PenTool, input: "Approved requirements", output: "Architecture, diagrams, tech stack" },
  { key: "development", label: "Development", icon: Code2, input: "Requirements, design, GitHub repo", output: "Code review findings, code map" },
  { key: "testing", label: "Testing", icon: FlaskConical, input: "Requirements, code map", output: "Test cases and run results" },
  { key: "deployment", label: "Deployment", icon: Rocket, input: "Code, test results", output: "Readiness report" },
  { key: "maintenance", label: "Maintenance", icon: Bug, input: "Everything, GitHub Issues", output: "Prioritised bugs, improvements" },
];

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
