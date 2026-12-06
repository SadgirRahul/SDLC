import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, FileDown, FileSpreadsheet, FileText, Files, Loader2 } from "lucide-react";

const ITEMS = [
  { kind: "all", label: "Project documentation", hint: "SRS + SDD + Test report + Maintenance in one Word file", Icon: Files },
  { kind: "srs", label: "SRS", hint: "Software Requirements Specification (IEEE 830 structure)", Icon: FileText },
  { kind: "sdd", label: "SDD", hint: "Software Design Document with all diagrams (IEEE 1016)", Icon: FileText },
  { kind: "test", label: "Test report", hint: "Test plan, cases, results, failure analysis, release readiness", Icon: FileText },
  { kind: "rtm", label: "Traceability matrix", hint: "Requirement → design → code → tests, as a spreadsheet (CSV)", Icon: FileSpreadsheet },
];

/**
 * "Documents" menu in the project header: generates Word / CSV documents from the latest
 * approved version of each phase. The generator is loaded on first use to keep the app light.
 */
const ExportMenu = ({ projectId }) => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(null); // { kind, message }
  const [error, setError] = useState("");
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const run = async (kind) => {
    setError("");
    setBusy({ kind, message: "Preparing…" });
    try {
      const { exportDocument } = await import("../docs/projectDocs");
      await exportDocument(projectId, kind, (message) => setBusy({ kind, message }));
      setOpen(false);
    } catch (e) {
      setError(e?.response?.data?.error || e?.message || "Could not create the document");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-3 py-1.5 text-sm font-medium text-white hover:bg-white/20"
      >
        {busy ? <Loader2 size={15} className="animate-spin" /> : <FileDown size={15} />}
        <span className="hidden sm:inline">{busy ? "Creating…" : "Documents"}</span>
        <ChevronDown size={14} className={`transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 z-50 mt-2 w-[340px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
          <p className="border-b border-slate-100 px-4 py-2.5 text-xs text-slate-500">Generated from the latest approved version of each phase.</p>
          {ITEMS.map(({ kind, label, hint, Icon }) => (
            <button
              key={kind}
              type="button"
              role="menuitem"
              disabled={!!busy}
              onClick={() => run(kind)}
              className={`flex w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-slate-50 disabled:cursor-wait ${kind === "all" ? "bg-[#185fa5]/5" : ""}`}
            >
              <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${kind === "all" ? "bg-[#185fa5] text-white" : "bg-slate-100 text-slate-600"}`}>
                {busy?.kind === kind ? <Loader2 size={15} className="animate-spin" /> : <Icon size={15} />}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-slate-900">{label}</span>
                <span className="block text-xs text-slate-500">{busy?.kind === kind ? busy.message : hint}</span>
              </span>
            </button>
          ))}
          {error ? (
            <p className="flex items-start gap-1.5 border-t border-slate-100 px-4 py-2 text-xs text-red-700" role="alert">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export default ExportMenu;
