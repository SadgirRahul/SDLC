import React, { useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, Code2, Download, Image as ImageIcon, Loader2, Maximize2, Minus, Plus, RotateCcw, Save, Scan, Sparkles, X } from "lucide-react";
import ReqChips from "./ReqChips";
import AiEditPanel from "./AiEditPanel";

// Mermaid is large; load it only when a diagram is first shown.
let mermaidPromise = null;
const loadMermaid = () => {
  if (!mermaidPromise) {
    mermaidPromise = import("mermaid").then(({ default: mermaid }) => {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "default",
        fontFamily: "Inter, 'Segoe UI', sans-serif",
        // Plain SVG text labels (no <foreignObject>) so PNG export works.
        htmlLabels: false,
        flowchart: { htmlLabels: false, curve: "basis", useMaxWidth: true },
        class: { htmlLabels: false, useMaxWidth: true },
        er: { useMaxWidth: true },
        sequence: { useMaxWidth: true, showSequenceNumbers: true },
      });
      return mermaid;
    });
  }
  return mermaidPromise;
};

let renderCounter = 0;

// With htmlLabels off, Mermaid escapes flowchart and class labels twice, so "Cart & Order" would be
// drawn as "Cart &amp; Order". Undo one level; what is left is still escaped, so text stays text.
const fixDoubleEscapes = (svg) => svg.replace(/&amp;(amp|lt|gt|quot|#39);/g, "&$1;");

/*
 * On screen, diagrams use a dark theme that matches the app. Exports (PNG, SVG, Word documents)
 * keep the default light theme on white, so reports print well. Both come from the same code:
 * the dark theme is a Mermaid init directive added in front, and the light colour classes the
 * server writes into generated diagrams are swapped for dark ones.
 */
const DARK_VARS = {
  darkMode: true,
  background: "#12151c",
  // No quotes in values: Mermaid discards the whole directive if a value contains them.
  fontFamily: "Geist Variable, Segoe UI, sans-serif",
  primaryColor: "#1d222d",
  primaryTextColor: "#e6e8ee",
  primaryBorderColor: "#38bdf8",
  secondaryColor: "#161a23",
  secondaryTextColor: "#e6e8ee",
  secondaryBorderColor: "#2e3546",
  tertiaryColor: "#161a23",
  tertiaryTextColor: "#e6e8ee",
  tertiaryBorderColor: "#2e3546",
  mainBkg: "#1d222d",
  nodeBorder: "#38bdf8",
  clusterBkg: "#161a23",
  clusterBorder: "#2e3546",
  lineColor: "#8b93a7",
  textColor: "#e6e8ee",
  titleColor: "#e6e8ee",
  edgeLabelBackground: "#12151c",
  actorBkg: "#1d222d",
  actorBorder: "#38bdf8",
  actorTextColor: "#e6e8ee",
  actorLineColor: "#4b5468",
  signalColor: "#c4cad6",
  signalTextColor: "#e6e8ee",
  labelBoxBkgColor: "#1d222d",
  labelBoxBorderColor: "#2e3546",
  labelTextColor: "#e6e8ee",
  loopTextColor: "#e6e8ee",
  noteBkgColor: "#2a2147",
  noteTextColor: "#e6e8ee",
  noteBorderColor: "#a78bfa",
  activationBkgColor: "#16202e",
  activationBorderColor: "#38bdf8",
  attributeBackgroundColorOdd: "#161a23",
  attributeBackgroundColorEven: "#1d222d",
};
const DARK_INIT = `%%{init: ${JSON.stringify({ theme: "base", themeVariables: DARK_VARS })}}%%\n`;
const DARK_CLASSES = [
  ["fill:#e8f0fe,stroke:#185fa5,color:#0f2040", "fill:#16202e,stroke:#38bdf8,color:#e6e8ee"],
  ["fill:#0f2040,stroke:#0f2040,color:#ffffff", "fill:#38bdf8,stroke:#38bdf8,color:#0b0d12"],
];
const toDark = (code) => {
  if (/^\s*%%\{\s*init/.test(code)) return code; // the author chose a theme: keep it
  let out = code;
  DARK_CLASSES.forEach(([light, dark]) => (out = out.split(light).join(dark)));
  return DARK_INIT + out;
};

/**
 * Render Mermaid code to an SVG string, or throw with a readable message.
 * @param {string} code
 * @param {{ dark?: boolean }} [options]  dark: the on-screen theme; leave off for exports
 */
export const renderSvg = async (code, { dark = false } = {}) => {
  const mermaid = await loadMermaid();
  await mermaid.parse(code); // throws on syntax errors without touching the DOM
  if (dark) code = toDark(code);
  const id = `mmd-${Date.now()}-${renderCounter++}`;
  try {
    const { svg } = await mermaid.render(id, code);
    return fixDoubleEscapes(svg);
  } finally {
    // Mermaid leaves a temporary node behind when rendering fails.
    document.getElementById(`d${id}`)?.remove();
  }
};

const errorText = (e) => String(e?.message || e || "Diagram could not be drawn").split("\n").slice(0, 4).join("\n");

const download = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const fileBase = (title) => String(title || "diagram").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Rasterise a Mermaid SVG to PNG bytes (for documents). Returns { data, width, height } at 1x size. */
export const svgToPng = (svg, scale = 2) =>
  new Promise((resolve, reject) => {
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    const el = doc.documentElement;
    const vb = (el.getAttribute("viewBox") || "").split(/\s+/).map(Number);
    const width = vb[2] || parseFloat(el.getAttribute("width")) || 1200;
    const height = vb[3] || parseFloat(el.getAttribute("height")) || 800;
    el.setAttribute("width", width);
    el.setAttribute("height", height);
    el.removeAttribute("style");
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(async (blob) => {
        if (!blob) return reject(new Error("Could not rasterise diagram"));
        resolve({ data: new Uint8Array(await blob.arrayBuffer()), width, height });
      }, "image/png");
    };
    img.onerror = () => reject(new Error("Could not rasterise diagram"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(el))}`;
  });

const exportPng = (svg, title) =>
  new Promise((resolve, reject) => {
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    const el = doc.documentElement;
    const vb = (el.getAttribute("viewBox") || "").split(/\s+/).map(Number);
    const width = vb[2] || parseFloat(el.getAttribute("width")) || 1200;
    const height = vb[3] || parseFloat(el.getAttribute("height")) || 800;
    el.setAttribute("width", width);
    el.setAttribute("height", height);
    el.removeAttribute("style");
    const data = new XMLSerializer().serializeToString(el);
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => (blob ? resolve(download(blob, `${fileBase(title)}.png`)) : reject(new Error("PNG export failed"))), "image/png");
    };
    img.onerror = () => reject(new Error("PNG export failed"));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(data)}`;
  });

/** Live SVG preview of some Mermaid code. */
export const Preview = ({ code, fit, onSvg, maxHeight = 420 }) => {
  const [state, setState] = useState({ svg: "", error: "", loading: true });

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true }));
    const timer = setTimeout(() => {
      renderSvg(code, { dark: true })
        .then((svg) => {
          if (cancelled) return;
          setState({ svg, error: "", loading: false });
          onSvg?.(svg);
        })
        .catch((e) => {
          if (cancelled) return;
          setState({ svg: "", error: errorText(e), loading: false });
          onSvg?.("");
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  if (state.error) {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700" role="alert">
        <AlertTriangle size={14} className="mt-0.5 shrink-0" />
        <pre className="whitespace-pre-wrap font-mono">{state.error}</pre>
      </div>
    );
  }
  if (state.loading && !state.svg) {
    return (
      <div className="flex min-h-[160px] items-center justify-center gap-2 text-sm text-dim">
        <Loader2 size={16} className="animate-spin" /> Drawing diagram…
      </div>
    );
  }
  return (
    <div
      className={`mermaid-view ${fit ? "flex justify-center [&_svg]:h-auto [&_svg]:max-w-full" : "[&_svg]:!max-w-none"} overflow-auto`}
      style={fit ? { "--mmd-max-h": `${maxHeight}px` } : undefined}
      // Mermaid output is generated locally from our own code with securityLevel "strict".
      dangerouslySetInnerHTML={{ __html: state.svg }}
    />
  );
};

/** Full-screen viewer: zoom in/out, 100 %, fit, scroll to pan. */
const DiagramLightbox = ({ title, svg, onClose }) => {
  const [zoom, setZoom] = useState(null); // null = fit the whole diagram; otherwise share of the window width
  const step = (d) => setZoom((z) => Math.min(4, Math.max(0.25, +((z ?? 1) + d).toFixed(2))));
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "+" || e.key === "=") step(0.25);
      if (e.key === "-") step(-0.25);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]); // eslint-disable-line react-hooks/exhaustive-deps
  const btn = "inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-1 text-xs font-medium text-fg-2 hover:bg-subtle";
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/70 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={`${title} (full screen)`}>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl bg-surface shadow-2xl">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
          <h2 className="mr-auto text-sm font-semibold text-fg">{title}</h2>
          <button type="button" className={btn} onClick={() => step(-0.25)} aria-label="Zoom out">
            <Minus size={13} />
          </button>
          <span className="w-12 text-center text-xs tabular-nums text-fg-3">{zoom == null ? "Fit" : `${Math.round(zoom * 100)}%`}</span>
          <button type="button" className={btn} onClick={() => step(0.25)} aria-label="Zoom in">
            <Plus size={13} />
          </button>
          <button type="button" className={btn} onClick={() => setZoom(null)}>
            <Scan size={12} /> Fit
          </button>
          <button type="button" onClick={onClose} className="ml-1 rounded-md p-1.5 text-dim hover:bg-muted" aria-label="Close full screen">
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-[radial-gradient(#2e3546_1px,transparent_1px)] p-4 [background-size:18px_18px]">
          <div
            className={
              zoom == null
                ? "h-full w-full [&_svg]:!h-full [&_svg]:!w-full [&_svg]:!max-w-none"
                : "mx-auto [&_svg]:!h-auto [&_svg]:!w-full [&_svg]:!max-w-none"
            }
            style={zoom == null ? undefined : { width: `${zoom * 100}%` }}
            // Mermaid output is generated locally from our own code with securityLevel "strict".
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>
      </div>
    </div>
  );
};

/**
 * A diagram card: rendered view, code view with live preview, SVG/PNG export, and
 * (for drafts) editing with save / reset-to-generated.
 */
const MermaidDiagram = ({ title, description, diagram, diagramKey, covers, reqLookup, editable, onSave, onReset, onAiPropose, onAiAccept, onStartEdit, editInfo, actions }) => {
  const code = diagram?.code || "";
  const [tab, setTab] = useState("diagram");
  const [expanded, setExpanded] = useState(false);
  const [svgReady, setSvgReady] = useState(false);
  const [draftCode, setDraftCode] = useState(code);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [aiOpen, setAiOpen] = useState(false);
  const svgRef = useRef("");
  const textareaId = useId();

  useEffect(() => {
    setDraftCode(code);
  }, [code]);

  const dirty = draftCode !== code;

  const run = async (name, fn) => {
    setBusy(name);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage(e?.response?.data?.error || e?.message || "Something went wrong");
    } finally {
      setBusy("");
    }
  };

  if (!code) {
    return (
      <section className="rounded-xl border border-dashed border-line-strong bg-surface p-5 text-sm text-dim">
        <h3 className="font-semibold text-fg-2">{title}</h3>
        <p className="mt-1">Not generated. Regenerate this section to create it.</p>
        {actions ? <div className="mt-3">{actions}</div> : null}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-fg">
            {title}
            {diagram?.edited ? (
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                Code edited by hand
              </span>
            ) : editInfo?.by === "ai" ? (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700"
                title={editInfo.instruction ? `"${editInfo.instruction}"` : undefined}
              >
                <Sparkles size={10} /> Edited with AI
              </span>
            ) : editInfo?.by === "manual" ? (
              <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">Edited</span>
            ) : null}
          </h3>
          {description ? <p className="mt-0.5 text-xs text-dim">{description}</p> : null}
          {covers?.length ? <ReqChips ids={covers} lookup={reqLookup} className="mt-2" /> : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {onAiPropose && (editable || onStartEdit) ? (
            <button
              type="button"
              disabled={!!busy}
              onClick={() =>
                editable
                  ? setAiOpen((o) => !o)
                  : run("start", async () => {
                      await onStartEdit();
                      setAiOpen(true);
                    })
              }
              title={editable ? "Describe a change and let the AI redraw this diagram" : "Opens a revision draft, then lets you describe a change"}
              aria-expanded={aiOpen}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                aiOpen ? "bg-violet-600 text-on-accent" : "border border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100"
              }`}
            >
              {busy === "start" ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />} Ask AI
            </button>
          ) : null}
          <div className="flex rounded-md border border-line p-0.5 text-xs" role="tablist" aria-label={`${title} view`}>
            {[
              ["diagram", "Diagram"],
              ["code", editable || onStartEdit ? "Edit code" : "Code"],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`rounded px-2.5 py-1 font-medium ${tab === key ? "bg-accent text-on-accent" : "text-fg-3 hover:bg-muted"}`}
              >
                {key === "code" ? <Code2 size={12} className="mr-1 inline" /> : null}
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => svgRef.current && setExpanded(true)}
            disabled={!svgReady}
            title="Open full screen (zoom and pan)"
            aria-label="Open full screen"
            className="rounded-md border border-line p-1.5 text-fg-3 hover:bg-subtle"
          >
            <Maximize2 size={13} />
          </button>
          <button
            type="button"
            onClick={() => run("svg", async () => download(new Blob([await renderSvg(tab === "code" ? draftCode : code)], { type: "image/svg+xml" }), `${fileBase(title)}.svg`))}
            className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs font-medium text-fg-3 hover:bg-subtle"
          >
            <Download size={12} /> SVG
          </button>
          <button
            type="button"
            onClick={() => run("png", async () => exportPng(await renderSvg(tab === "code" ? draftCode : code), title))}
            className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs font-medium text-fg-3 hover:bg-subtle"
          >
            <ImageIcon size={12} /> PNG
          </button>
          {actions}
        </div>
      </div>

      {aiOpen && editable && onAiPropose ? (
        <AiEditPanel diagramKey={diagramKey} onPropose={onAiPropose} onAccept={onAiAccept} onClose={() => setAiOpen(false)} Preview={Preview} />
      ) : null}

      {tab === "diagram" ? (
        <div className="rounded-lg border border-line-soft bg-surface p-2">
          <button
            type="button"
            onClick={() => svgRef.current && setExpanded(true)}
            className="block w-full cursor-zoom-in rounded"
            title="Click to open full screen"
            aria-label={`Open ${title} full screen`}
          >
            <Preview
              code={code}
              fit
              onSvg={(svg) => {
                svgRef.current = svg;
                setSvgReady(!!svg);
              }}
            />
          </button>
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-2">
            <label htmlFor={textareaId} className="text-xs font-medium text-dim">
              Mermaid code {editable ? "(changes preview live; save to keep them)" : "(read-only)"}
            </label>
            {!editable && onStartEdit ? (
              <button
                type="button"
                disabled={!!busy}
                onClick={() => run("start", onStartEdit)}
                className="inline-flex items-center gap-1.5 self-start rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
              >
                {busy === "start" ? <Loader2 size={12} className="animate-spin" /> : <Code2 size={12} />} Start editing (opens a revision draft)
              </button>
            ) : null}
            <textarea
              id={textareaId}
              value={draftCode}
              readOnly={!editable}
              onChange={(e) => setDraftCode(e.target.value)}
              spellCheck={false}
              rows={18}
              className="w-full resize-y rounded-lg border border-line-strong bg-subtle p-3 font-mono text-xs leading-5 text-fg focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
            {editable ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!dirty || !!busy}
                  onClick={() => run("save", () => onSave(draftCode))}
                  className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-50"
                >
                  {busy === "save" ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />} Save diagram
                </button>
                {dirty ? (
                  <button
                    type="button"
                    onClick={() => setDraftCode(code)}
                    className="rounded-md border border-line px-3 py-1.5 text-xs font-medium text-fg-3 hover:bg-subtle"
                  >
                    Undo changes
                  </button>
                ) : null}
                {diagram?.edited && onReset ? (
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => run("reset", onReset)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-xs font-medium text-fg-3 hover:bg-subtle disabled:opacity-50"
                  >
                    <RotateCcw size={12} /> Reset to generated
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
          <div className="min-w-0 rounded-lg border border-line-soft p-2">
            <p className="mb-1 text-xs font-medium text-dim">Preview</p>
            <Preview code={draftCode} fit onSvg={(svg) => (svgRef.current = svg || svgRef.current)} />
          </div>
        </div>
      )}
      {message ? <p className="text-xs text-red-600">{message}</p> : null}
      {expanded && svgRef.current ? <DiagramLightbox title={title} svg={svgRef.current} onClose={() => setExpanded(false)} /> : null}
    </section>
  );
};

export default MermaidDiagram;
