import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ArrowRight, CheckSquare, ChevronDown, ChevronRight, Loader2, Plus, Radar, X } from "lucide-react";
import { PHASES, phaseVar } from "../pages/phases/phaseMeta";
import { apiErrorMessage, getRequirementsImpact } from "../services/projectsApi";
import { S } from "../theme";
import CountUp from "./visual/CountUp";

/*
 * "Before you approve vN": what a requirements change touches in every later phase.
 * Opened from the Approve button; the server joins the stored phase results (no AI).
 */

const META = Object.fromEntries(PHASES.map((p) => [p.key, p]));
const color = (key, alpha) => (alpha == null ? `rgb(${phaseVar(key)})` : `rgb(${phaseVar(key)} / ${alpha})`);
const FIELD_LABEL = { description: "wording", priority: "priority", category: "category", subcategory: "subcategory" };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ─── word diff (LCS over words) ─────────────────────────────────────────
const wordDiff = (before, after) => {
  const a = before.split(/\s+/).filter(Boolean);
  const b = after.split(/\s+/).filter(Boolean);
  if (a.length * b.length > 40000) return null;
  const dp = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = [];
  const push = (type, word) => (out.length && out[out.length - 1][0] === type ? (out[out.length - 1][1] += ` ${word}`) : out.push([type, word]));
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push("same", a[i]);
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) push("del", a[i++]);
    else push("add", b[j++]);
  }
  while (i < a.length) push("del", a[i++]);
  while (j < b.length) push("add", b[j++]);
  return out;
};

const WordDiff = ({ before, after }) => {
  const parts = wordDiff(before, after);
  if (!parts) {
    return (
      <div className="flex flex-col gap-1 text-sm">
        <p className="text-[#fca5a5] line-through decoration-[#ef4444]/60">{before}</p>
        <p className="text-[#86efac]">{after}</p>
      </div>
    );
  }
  return (
    <p className="text-sm leading-relaxed text-fg-2">
      {parts.map(([type, words], n) => (
        <React.Fragment key={n}>
          {n ? " " : ""}
          {type === "same" ? (
            words
          ) : type === "del" ? (
            <del className="rounded bg-[#ef4444]/15 px-0.5 text-[#fca5a5] decoration-[#ef4444]/70">{words}</del>
          ) : (
            <ins className="rounded bg-[#22c55e]/15 px-0.5 text-[#86efac] no-underline">{words}</ins>
          )}
        </React.Fragment>
      ))}
    </p>
  );
};

// ─── pieces ─────────────────────────────────────────────────────────────
const EFFECT_TEXT = {
  stale: "goes out of date",
  "already-stale": "already out of date",
  after: (p) => `out of date once ${META[p.after]?.label} is redone`,
  issues: (p) => `${plural(p.count, "open issue")} linked`,
};

const Ripple = ({ impact }) => {
  const steps = [{ key: "requirements", version: impact.nextVersion, text: "approved" }, ...impact.phases];
  return (
    <div className="flex flex-wrap items-stretch gap-1.5">
      {steps.map((p, i) => {
        const t = p.text || (typeof EFFECT_TEXT[p.effect] === "function" ? EFFECT_TEXT[p.effect](p) : EFFECT_TEXT[p.effect]);
        const hot = p.effect === "stale" || p.key === "requirements";
        return (
          <React.Fragment key={p.key}>
            {i ? <ArrowRight size={14} className="mt-4 flex-none text-ghost" aria-hidden="true" /> : null}
            <div
              className="min-w-[118px] flex-1 animate-rise-in rounded-lg border border-line bg-subtle px-3 py-2"
              style={{ borderTopColor: color(p.key), borderTopWidth: 2, animationDelay: `${i * 70}ms`, background: hot ? color(p.key, 0.08) : undefined }}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-fg">
                <span className="h-2 w-2 rounded-full" style={{ background: color(p.key) }} />
                {META[p.key]?.label}
                {p.version ? <span className="font-mono text-[11px] font-normal text-faint">v{p.version}</span> : null}
              </div>
              <p className={`mt-0.5 text-[11px] leading-snug ${p.effect === "stale" ? "font-semibold text-fg" : "text-dim"}`}>{t}</p>
            </div>
          </React.Fragment>
        );
      })}
      {!impact.phases.length ? <p className="self-center text-xs text-dim">No later phase uses these requirements yet.</p> : null}
    </div>
  );
};

const Tile = ({ phase, label, value, hint }) => (
  <div className="rounded-lg border border-line bg-subtle px-3 py-2.5" style={{ borderLeftColor: color(phase), borderLeftWidth: 3 }}>
    <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">{label}</p>
    <p className="text-2xl font-bold tabular-nums text-fg">
      <CountUp value={value} />
    </p>
    {hint ? <p className="text-[11px] text-dim">{hint}</p> : null}
  </div>
);

const Lane = ({ phase, title, items, more = 0, empty }) => (
  <div className="flex min-w-0 flex-col gap-1">
    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide" style={{ color: color(phase) }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color(phase) }} />
      {title}
    </p>
    {items.length ? (
      <ul className="flex flex-col gap-0.5 text-xs text-fg-3">
        {items.map((item, n) => (
          <li key={n} className="truncate" title={typeof item === "string" ? item : item.title}>
            {typeof item === "string" ? item : item.node}
          </li>
        ))}
        {more > 0 ? <li className="text-faint">+{more} more</li> : null}
      </ul>
    ) : (
      <p className="text-xs text-ghost">{empty}</p>
    )}
  </div>
);

const take = (list, n) => [list.slice(0, n), Math.max(0, list.length - n)];

const linkCounts = (r) =>
  [
    r.design && ["design", plural(r.design.elements.length, "design element")],
    r.code && ["development", plural(r.code.files.length, "file")],
    r.findings?.length && ["development", plural(r.findings.length, "finding")],
    r.tests && ["testing", plural(r.tests.automated.length, "test")],
    r.blockers?.length && ["deployment", plural(r.blockers.length, "blocker")],
    r.issues.length && ["maintenance", plural(r.issues.length, "issue")],
  ].filter(Boolean);

const RequirementImpact = ({ row, open, onToggle }) => {
  const removed = row.change === "removed";
  const [elements, moreElements] = take(row.design?.elements || [], 5);
  const [files, moreFiles] = take(row.code?.files || [], 4);
  const [cases, moreCases] = take(row.tests?.cases || [], 3);
  const [issues, moreIssues] = take(row.issues, 3);
  const nothing = !linkCounts(row).some(([, text]) => !text.startsWith("0 "));
  return (
    <div className="rounded-xl border border-line bg-surface">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-2 px-4 py-3 text-left hover:bg-subtle/60">
        {open ? <ChevronDown size={15} className="flex-none text-dim" /> : <ChevronRight size={15} className="flex-none text-dim" />}
        <span className="font-mono text-sm font-semibold text-fg">{row.id}</span>
        <span
          className={`rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${
            removed ? "border-[#ef4444]/45 bg-[#ef4444]/15 text-[#fca5a5]" : "border-[#fbbf24]/45 bg-[#fbbf24]/15 text-[#fde68a]"
          }`}
        >
          {removed ? "Removed" : `Changed: ${row.fields.map((f) => FIELD_LABEL[f] || f).join(", ")}`}
        </span>
        <span className="ml-auto hidden flex-wrap justify-end gap-x-3 gap-y-0.5 text-[11px] text-dim sm:flex">
          {nothing ? (
            <span>nothing linked yet</span>
          ) : (
            linkCounts(row).map(([phase, text]) => (
              <span key={text} className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: color(phase) }} />
                {text}
              </span>
            ))
          )}
        </span>
      </button>

      {open ? (
        <div className="flex flex-col gap-3 border-t border-line-soft px-4 py-3">
          {removed ? (
            <p className="text-sm text-dim line-through decoration-[#ef4444]/60">{row.description}</p>
          ) : row.fields.includes("description") ? (
            <WordDiff before={row.before.description} after={row.description} />
          ) : (
            <p className="text-sm text-fg-2">{row.description}</p>
          )}
          {row.fields
            ?.filter((f) => f !== "description")
            .map((f) => (
              <p key={f} className="text-xs text-dim">
                <span className="capitalize">{FIELD_LABEL[f]}</span>: <del className="text-[#fca5a5]">{row.before[f] || "none"}</del>{" "}
                <ArrowRight size={11} className="inline" /> <span className="font-semibold text-[#86efac]">{row[f] || "none"}</span>
              </p>
            ))}

          {nothing ? (
            <p className="text-xs text-dim">Nothing in a later phase is linked to {row.id} yet, so approving changes only the requirements.</p>
          ) : (
            <div className="grid gap-4 rounded-lg border border-line-soft bg-subtle/60 p-3 sm:grid-cols-2 lg:grid-cols-4">
              {row.design ? <Lane phase="design" title="Design" items={elements} more={moreElements} empty="No design element" /> : null}
              {row.code ? (
                <Lane
                  phase="development"
                  title={`Code · ${row.code.status}`}
                  items={[
                    ...files.map((f) => ({ title: f, node: <span className="font-mono">{f}</span> })),
                    ...row.findings.slice(0, 3).map((f) => ({
                      title: `${f.severity}: ${f.title}`,
                      node: (
                        <span>
                          <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: S[f.severity] || S.low }} />
                          {f.title}
                        </span>
                      ),
                    })),
                  ]}
                  more={moreFiles + Math.max(0, row.findings.length - 3)}
                  empty="No code mapped"
                />
              ) : null}
              {row.tests ? (
                <Lane
                  phase="testing"
                  title="Tests"
                  items={[
                    ...(row.tests.automated.length
                      ? [
                          {
                            title: `${row.tests.passed} passing, ${row.tests.failed} failing`,
                            node: (
                              <span>
                                {plural(row.tests.automated.length, "automated test")}:{" "}
                                <span className="text-[#86efac]">{row.tests.passed} pass</span>
                                {row.tests.failed ? <span className="text-[#fca5a5]"> · {row.tests.failed} fail</span> : null}
                              </span>
                            ),
                          },
                        ]
                      : []),
                    ...cases.map((c) => ({
                      title: `${c.id} ${c.title}`,
                      node: (
                        <span>
                          <span className="font-mono text-faint">{c.id}</span> {c.title}
                        </span>
                      ),
                    })),
                  ]}
                  more={moreCases}
                  empty="Not tested yet"
                />
              ) : null}
              {row.blockers?.length || row.issues.length ? (
                <div className="flex flex-col gap-3">
                  {row.blockers?.length ? <Lane phase="deployment" title="Deployment blockers" items={row.blockers} empty="" /> : null}
                  {row.issues.length ? <Lane phase="maintenance" title="Open issues" items={issues.map((i) => i.title)} more={moreIssues} empty="" /> : null}
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
};

// ─── dialog ─────────────────────────────────────────────────────────────
const ImpactPreview = ({ projectId, onClose, onApprove, approving }) => {
  const [impact, setImpact] = useState(null);
  const [error, setError] = useState("");
  const [openRows, setOpenRows] = useState(() => new Set());
  const panel = useRef(null);

  useEffect(() => {
    let live = true;
    getRequirementsImpact(projectId)
      .then((data) => {
        if (!live) return;
        setImpact(data);
        if (data.rows[0]) setOpenRows(new Set([data.rows[0].id]));
      })
      .catch((err) => live && setError(apiErrorMessage(err, "Could not work out the impact.")));
    return () => {
      live = false;
    };
  }, [projectId]);

  // Focus the dialog while it is open; give focus back to the Approve button afterwards.
  useEffect(() => {
    const previous = document.activeElement;
    panel.current?.focus();
    return () => previous?.focus?.();
  }, []);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !approving && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, approving]);

  const toggle = (id) =>
    setOpenRows((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const t = impact?.totals;
  const c = impact?.changes;
  const staleNow = (impact?.phases || []).filter((p) => p.effect === "stale").map((p) => META[p.key].label);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm sm:p-8" onMouseDown={(e) => e.target === e.currentTarget && !approving && onClose()}>
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="impact-title"
        className="flex w-full max-w-5xl animate-rise-in flex-col rounded-2xl border border-line bg-canvas shadow-2xl outline-none"
      >
        <header className="flex items-start gap-3 border-b border-line px-5 py-4">
          <span className="mt-0.5 rounded-lg p-2" style={{ background: color("requirements", 0.14), color: color("requirements") }}>
            <Radar size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="impact-title" className="text-lg font-semibold text-fg">
              {impact ? `Before you approve v${impact.nextVersion}` : "Change impact"}
            </h2>
            <p className="text-sm text-dim">
              {impact
                ? `Changes since v${impact.basedOnVersion}: ${c.changed.length} changed · ${c.removed.length} removed · ${c.added.length} added. Everything below is linked to them in later phases.`
                : "Checking what this change touches in design, code, tests, deployment and maintenance…"}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={approving} aria-label="Close" className="rounded-md p-1.5 text-dim hover:bg-muted hover:text-fg disabled:opacity-50">
            <X size={18} />
          </button>
        </header>

        <div className="flex flex-col gap-5 px-5 py-4">
          {error ? (
            <p className="flex items-center gap-2 rounded-lg border border-[#ef4444]/40 bg-[#ef4444]/10 px-3 py-2 text-sm text-[#fca5a5]">
              <AlertTriangle size={15} /> {error} You can still approve.
            </p>
          ) : !impact ? (
            <div className="flex items-center gap-2 py-10 text-sm text-dim">
              <Loader2 size={16} className="animate-spin" /> Tracing links across the lifecycle…
            </div>
          ) : (
            <>
              <section className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-faint">When you approve</h3>
                <Ripple impact={impact} />
              </section>

              {impact.rows.length ? (
                <section className="flex flex-wrap gap-2 [&>*]:min-w-[132px] [&>*]:flex-1">
                  <Tile phase="design" label="Design elements" value={t.designElements} />
                  <Tile phase="development" label="Code files" value={t.files} />
                  <Tile phase="development" label="Open findings" value={t.findings} />
                  <Tile phase="testing" label="Automated tests" value={t.tests} hint={t.tests ? `${t.failingTests} failing now` : "none linked"} />
                  <Tile phase="testing" label="Test cases" value={t.cases} />
                  {t.blockers ? <Tile phase="deployment" label="Deploy blockers" value={t.blockers} /> : null}
                  <Tile phase="maintenance" label="Open issues" value={t.issues} />
                </section>
              ) : null}

              {impact.rows.length ? (
                <section className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-faint">
                    Changed and removed requirements ({impact.rows.length})
                  </h3>
                  {impact.rows.map((row) => (
                    <RequirementImpact key={row.id} row={row} open={openRows.has(row.id)} onToggle={() => toggle(row.id)} />
                  ))}
                </section>
              ) : null}

              {c.added.length ? (
                <section className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-faint">New requirements ({c.added.length})</h3>
                  <div className="flex flex-col divide-y divide-line-soft rounded-xl border border-line bg-surface">
                    {c.added.map((r) => (
                      <div key={r.id} className="flex items-start gap-2 px-4 py-2.5">
                        <Plus size={14} className="mt-0.5 flex-none text-[#86efac]" />
                        <span className="font-mono text-sm font-semibold text-fg">{r.id}</span>
                        <p className="min-w-0 flex-1 text-sm text-fg-2">{r.description}</p>
                        <span className="hidden flex-none text-[11px] text-dim sm:block">not designed, built or tested yet</span>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              {!impact.rows.length && !c.added.length ? (
                <p className="text-sm text-dim">No requirement wording, priority or category changed, so nothing downstream is affected.</p>
              ) : null}
            </>
          )}
        </div>

        <footer className="flex flex-col gap-3 border-t border-line px-5 py-4 sm:flex-row sm:items-center">
          <p className="flex-1 text-xs text-dim">
            {impact && staleNow.length
              ? `Approving freezes v${impact.nextVersion}. ${staleNow.join(" and ")} ${staleNow.length > 1 ? "are" : "is"} then marked out of date until redone.`
              : "Approving freezes this version. The Design phase then uses it as input."}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} disabled={approving} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-fg-2 hover:bg-muted disabled:opacity-50">
              Keep editing
            </button>
            <button
              type="button"
              onClick={onApprove}
              disabled={approving || (!impact && !error)}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-on-accent hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {approving ? <Loader2 size={15} className="animate-spin" /> : <CheckSquare size={15} />}
              {impact ? `Approve as v${impact.nextVersion}` : "Approve"}
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body
  );
};

export default ImpactPreview;
