import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { getRequirements } from "../../services/projectsApi";

/**
 * Shown for phases that are unlocked but not built yet. It proves the hand-off:
 * it loads exactly the approved input this phase will consume.
 */
const PhasePlaceholder = ({ project, meta }) => {
  const [approved, setApproved] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getRequirements(project.id)
      .then((data) => !cancelled && setApproved(data.approved))
      .catch(() => !cancelled && setApproved(null))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [project.id]);

  const Icon = meta.icon;
  const fr = approved?.requirements?.functional_requirements || [];
  const nfr = approved?.requirements?.non_functional_requirements || [];

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8 sm:px-8">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-on-accent">
          <Icon size={20} />
        </span>
        <div>
          <h1 className="text-xl font-bold text-fg">{meta.label}</h1>
          <p className="text-sm text-dim">
            Reads: {meta.input} · Produces: {meta.output}
          </p>
        </div>
      </div>

      <section className="rounded-xl border border-line bg-surface p-5 shadow-sm">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-fg">
          <CheckCircle2 size={16} className="text-emerald-600" />
          Input ready from the Requirements phase
        </h2>
        {loading ? (
          <p className="mt-3 flex items-center gap-2 text-sm text-dim">
            <Loader2 size={14} className="animate-spin" /> Loading approved requirements…
          </p>
        ) : approved ? (
          <>
            <p className="mt-2 text-sm text-fg-3">
              This phase will use <strong>requirements v{approved.version}</strong>, approved{" "}
              {new Date(approved.approvedAt).toLocaleString()}: {fr.length} functional and {nfr.length} non-functional
              requirements.
            </p>
            <ul className="mt-4 grid gap-1.5 text-sm">
              {[...fr, ...nfr].slice(0, 8).map((r) => (
                <li key={r.id} className="flex gap-2">
                  <span className="shrink-0 rounded bg-blue-50 px-1.5 font-mono text-xs leading-5 text-blue-700">{r.id}</span>
                  <span className="text-fg-2">{r.description}</span>
                </li>
              ))}
            </ul>
            {fr.length + nfr.length > 8 ? (
              <p className="mt-2 text-xs text-faint">and {fr.length + nfr.length - 8} more</p>
            ) : null}
          </>
        ) : (
          <p className="mt-2 text-sm text-dim">No approved requirements found.</p>
        )}
      </section>

      <section className="rounded-xl border border-dashed border-line-strong bg-surface/60 p-5">
        <h2 className="text-sm font-semibold text-fg">{meta.label} generation is the next build step</h2>
        <p className="mt-1 text-sm text-dim">
          This phase is unlocked because its input is approved. Its AI tools are not built yet.
        </p>
        <Link
          to={`/projects/${project.id}/requirements`}
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-accent no-underline hover:underline"
        >
          Back to Requirements <ArrowRight size={14} />
        </Link>
      </section>
    </div>
  );
};

export default PhasePlaceholder;
