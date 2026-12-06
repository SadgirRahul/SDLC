import React, { useEffect, useState } from "react";
import { explainError } from "./ErrorNotice";
import { CheckCircle2, Circle, Loader2, XCircle } from "lucide-react";

const StepIcon = ({ status }) => {
  if (status === "done") return <CheckCircle2 size={16} className="text-emerald-600" />;
  if (status === "running") return <Loader2 size={16} className="animate-spin text-[#185fa5]" />;
  if (status === "failed") return <XCircle size={16} className="text-red-600" />;
  if (status === "skipped") return <XCircle size={16} className="text-slate-400" />;
  return <Circle size={16} className="text-slate-300" />;
};

const Elapsed = ({ since }) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.round((now - new Date(since).getTime()) / 1000));
  return (
    <span className="tabular-nums">
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
    </span>
  );
};

const Overall = ({ steps }) => {
  const total = steps.length || 1;
  const done = steps.filter((s) => s.status === "done" || s.status === "skipped").length;
  const running = steps.find((s) => s.status === "running");
  return (
    <div className="mt-3">
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span>{running ? <>Now: <strong className="font-semibold text-slate-800">{running.label}</strong></> : "Waiting for the next step…"}</span>
        <span className="tabular-nums">Step {Math.min(done + (running ? 1 : 0), total)} of {total}</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
        <div className="h-full rounded-full bg-[#185fa5] transition-all duration-500" style={{ width: `${Math.round(((done + (running ? 0.4 : 0)) / total) * 100)}%` }} />
      </div>
    </div>
  );
};

/** Live step list for a background job (design generation, code analysis, ...). */
const GenerationProgress = ({ title, generation, estimate }) => (
  <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-center gap-2">
      <Loader2 size={18} className="animate-spin text-[#185fa5]" />
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      <span className="ml-auto text-xs text-slate-500">
        Elapsed {generation.startedAt ? <Elapsed since={generation.startedAt} /> : "0:00"}
        {estimate ? ` · usually ${estimate}` : ""}
      </span>
    </div>
    <Overall steps={generation.steps} />
    <p className="mt-1 text-xs text-slate-500">You can leave this page; the job continues on the server.</p>
    <ol className="mt-4 flex flex-col gap-2">
      {generation.steps.map((s) => (
        <li key={s.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <StepIcon status={s.status} />
          <span className={s.status === "pending" ? "text-slate-400" : "text-slate-800"}>{s.label}</span>
          {s.durationMs ? <span className="text-xs text-slate-400">{Math.round(s.durationMs / 1000)}s</span> : null}
          {s.detail && s.status === "done" ? <span className="text-xs text-slate-500">{s.detail}</span> : null}
          {s.error ? <span className="text-xs text-red-600">{explainError(s.error).summary}</span> : null}
        </li>
      ))}
    </ol>
  </section>
);

export default GenerationProgress;
