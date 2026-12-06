import React, { useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, FileText, Loader2, RefreshCw, Sparkles, UploadCloud, Wand2, X } from "lucide-react";
import axios from "axios";
import { DOMAIN_OPTIONS } from "./DomainSelect";

// Default `/api` uses Vite proxy in dev (same origin → no CORS). Override VITE_API_URL for production.
const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
const ACCEPTED_TYPES = (import.meta.env.VITE_ACCEPTED_FILE_TYPES || ".pdf,.doc,.docx").split(",");

/**
 * FileUpload component
 * Props:
 *   onResult(result)  — called with the API response on success
 *   onError(message)  — called with an error string on failure
 *   onLoading(name)   — called when generation starts (receives filename)
 *   selectedDomain    — optional domain id from DomainSelect
 *   onDomainChange(id) — optional: updates selected domain after mismatch detect
 *   onBackToDomainSelect() — optional: return to domain selection step
 *   generateUrl       — optional: endpoint that accepts multipart `file` or `text` (+ `domain`)
 */
const MIN_TEXT_LENGTH = 40;

const FileUpload = ({
  onResult,
  onError,
  onLoading,
  selectedDomain,
  onDomainChange,
  onBackToDomainSelect,
  generateUrl,
}) => {
  const domainLabel = DOMAIN_OPTIONS.find((d) => d.id === selectedDomain)?.name;
  const inputRef = useRef(null);
  const [mode, setMode] = useState("file"); // "file" | "text"
  const [text, setText] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [status, setStatus] = useState(""); // step label shown under spinner
  const [detectingDomain, setDetectingDomain] = useState(false);
  const [domainDetection, setDomainDetection] = useState(null);
  const [domainDetectionError, setDomainDetectionError] = useState("");

  const detectDomainFromFile = async (file) => {
    setDetectingDomain(true);
    setDomainDetection(null);
    setDomainDetectionError("");

    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await axios.post(`${API_BASE_URL}/api/detect-domain`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      const detected = response.data || {};
      setDomainDetection(detected);
      if (onDomainChange && detected.detectedDomainId && !selectedDomain) {
        onDomainChange(detected.detectedDomainId);
      }
    } catch (err) {
      const message =
        err.response?.data?.error || err.message || "Domain auto-detection failed.";
      setDomainDetectionError(message);
    } finally {
      setDetectingDomain(false);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setSelectedFile(file);
      if (onError) onError(null); // clear any previous error
      detectDomainFromFile(file);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) {
      setSelectedFile(file);
      if (onError) onError(null);
      detectDomainFromFile(file);
    }
  };

  const handleRemoveFile = (e) => {
    e.stopPropagation();
    setSelectedFile(null);
    setDomainDetection(null);
    setDomainDetectionError("");
    inputRef.current.value = "";
    if (onError) onError(null);
  };

  const submitGeneration = async ({ domainOverride } = {}) => {
    const useText = mode === "text";
    if (useText && text.trim().length < MIN_TEXT_LENGTH) {
      if (onError) onError(`Please enter at least ${MIN_TEXT_LENGTH} characters describing the project.`);
      return;
    }
    if (!useText && !selectedFile) {
      if (onError) onError("Please select a PDF or Word file first.");
      return;
    }

    setLoading(true);
    setUploadProgress(0);
    setStatus(useText ? "Sending text…" : "Uploading file…");
    if (onError) onError(null);
    if (onResult) onResult(null);
    if (onLoading) onLoading(useText ? "Typed text" : selectedFile.name);

    try {
      const formData = new FormData();
      if (useText) formData.append("text", text.trim());
      else formData.append("file", selectedFile);
      formData.append("domain", domainOverride ?? selectedDomain ?? "");

      setStatus(useText ? "Generating requirements with AI…" : "Extracting text…");
      const url = generateUrl || `${API_BASE_URL}/api/generate-requirements`;
      const response = await axios.post(url, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            setUploadProgress(percent);
            if (percent === 100) setStatus("Generating requirements with AI…");
          }
        },
      });
      setStatus("Done!");
      if (onResult) onResult(response.data);
    } catch (err) {
      const message =
        err.response?.data?.error ||
        err.message ||
        "Something went wrong. Please try again.";
      if (onError) onError(message);
    } finally {
      setLoading(false);
      setUploadProgress(0);
      setStatus("");
    }
  };

  const handleGenerate = async () => {
    await submitGeneration();
  };

  const detected = domainDetection?.detectedDomainId ? domainDetection : null;
  const detectedDiffers = detected && selectedDomain && detected.detectedDomainId !== selectedDomain;
  const ext = selectedFile ? (selectedFile.name.split(".").pop() || "").toUpperCase() : "";
  const sizeLabel = selectedFile
    ? selectedFile.size > 1024 * 1024
      ? `${(selectedFile.size / 1024 / 1024).toFixed(1)} MB`
      : `${Math.max(1, Math.round(selectedFile.size / 1024))} KB`
    : "";
  const steps = mode === "text" ? ["Send text", "Generate with AI"] : ["Upload", "Extract text", "Generate with AI"];
  const stepIndex = !loading ? -1 : /generat/i.test(status) ? steps.length - 1 : /extract/i.test(status) ? 1 : 0;
  const canGenerate = !loading && (mode === "file" ? !!selectedFile && !detectingDomain : text.trim().length >= MIN_TEXT_LENGTH);

  return (
    <div className="flex flex-col gap-4">
      {/* Domain */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="domain-select" className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Domain
          </label>
          {onBackToDomainSelect ? (
            <button type="button" onClick={onBackToDomainSelect} disabled={loading} className="inline-flex items-center gap-1 text-xs font-medium text-[#185fa5] hover:underline disabled:opacity-50">
              <ArrowLeft size={12} /> Choose from cards
            </button>
          ) : null}
        </div>
        <select
          id="domain-select"
          value={selectedDomain || ""}
          onChange={(e) => onDomainChange && onDomainChange(e.target.value || null)}
          disabled={loading}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#185fa5] focus:outline-none focus:ring-2 focus:ring-[#185fa5]/20"
        >
          <option value="">Detect automatically</option>
          {DOMAIN_OPTIONS.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        {detectingDomain ? (
          <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <Loader2 size={12} className="animate-spin" /> Detecting the domain from your document…
          </p>
        ) : detected ? (
          <p className="flex flex-wrap items-center gap-1.5 text-xs" role="status" aria-live="polite">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
              <Sparkles size={11} /> Detected: {detected.detectedDomainLabel} · {detected.confidenceScore}%
            </span>
            {detectedDiffers ? (
              <button type="button" onClick={() => onDomainChange?.(detected.detectedDomainId)} className="font-medium text-[#185fa5] hover:underline">
                Use {detected.detectedDomainLabel} instead of {domainLabel}
              </button>
            ) : null}
          </p>
        ) : domainDetectionError ? (
          <p className="text-xs text-amber-700">Could not detect the domain automatically. Choose one above.</p>
        ) : null}
      </div>

      {/* Input mode */}
      <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-sm" role="tablist" aria-label="Input type">
        {[
          ["file", "Upload document", UploadCloud],
          ["text", "Type or paste", FileText],
        ].map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={mode === key}
            disabled={loading}
            onClick={() => setMode(key)}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition ${
              mode === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
            }`}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      <input ref={inputRef} type="file" accept={ACCEPTED_TYPES.join(",")} onChange={handleFileChange} className="hidden" disabled={loading} />

      {mode === "file" ? (
        selectedFile ? (
          /* Selected file card */
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white ${ext === "PDF" ? "bg-red-500" : "bg-[#185fa5]"}`}>
              {ext || "DOC"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-slate-900" title={selectedFile.name}>
                {selectedFile.name}
              </span>
              <span className="flex items-center gap-1.5 text-xs text-slate-500">
                {sizeLabel}
                {!detectingDomain && !loading ? (
                  <span className="inline-flex items-center gap-0.5 text-emerald-700">
                    · <CheckCircle2 size={11} /> Ready
                  </span>
                ) : null}
              </span>
            </span>
            {!loading ? (
              <>
                <button type="button" onClick={() => inputRef.current.click()} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" title="Replace file" aria-label="Replace file">
                  <RefreshCw size={15} />
                </button>
                <button type="button" onClick={handleRemoveFile} className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600" title="Remove file" aria-label="Remove file">
                  <X size={15} />
                </button>
              </>
            ) : null}
          </div>
        ) : (
          /* Drop zone */
          <button
            type="button"
            className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${
              dragOver ? "border-[#185fa5] bg-[#185fa5]/5" : "border-slate-300 bg-slate-50/60 hover:border-[#185fa5] hover:bg-[#185fa5]/5"
            } ${loading ? "cursor-not-allowed opacity-60" : ""}`}
            onClick={() => !loading && inputRef.current.click()}
            onDragOver={(e) => {
              e.preventDefault();
              if (!loading) setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={!loading ? handleDrop : undefined}
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#185fa5]/10 text-[#185fa5]">
              <UploadCloud size={24} />
            </span>
            <span className="text-sm font-semibold text-slate-800">
              Drag & drop your document, or <span className="text-[#185fa5] underline">browse</span>
            </span>
            <span className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-slate-500">
              {["PDF", "DOC", "DOCX"].map((t) => (
                <span key={t} className="rounded bg-white px-1.5 py-0.5 font-semibold text-slate-600 ring-1 ring-slate-200">
                  {t}
                </span>
              ))}
              <span>· up to 10 MB</span>
            </span>
          </button>
        )
      ) : (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="project-text" className="sr-only">
            Project description
          </label>
          <textarea
            id="project-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={loading}
            rows={9}
            placeholder="Describe the software: who uses it, what they need to do, and any constraints such as speed, security or availability."
            className="w-full resize-y rounded-xl border border-slate-300 px-3 py-2.5 text-sm leading-6 focus:border-[#185fa5] focus:outline-none focus:ring-2 focus:ring-[#185fa5]/20"
          />
          <span className={`text-xs ${text.trim().length < MIN_TEXT_LENGTH ? "text-slate-400" : "text-emerald-700"}`}>
            {text.trim().length < MIN_TEXT_LENGTH ? `${MIN_TEXT_LENGTH - text.trim().length} more characters needed` : `${text.trim().split(/\s+/).length} words`}
          </span>
        </div>
      )}

      {/* Progress */}
      {loading ? (
        <div className="flex flex-col gap-2.5 rounded-xl border border-[#185fa5]/20 bg-[#185fa5]/5 p-3" role="status" aria-live="polite">
          <div className="flex items-center">
            {steps.map((label, i) => (
              <React.Fragment key={label}>
                <span className="flex flex-col items-center gap-1">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                      i < stepIndex ? "bg-emerald-500 text-white" : i === stepIndex ? "bg-[#185fa5] text-white" : "bg-white text-slate-400 ring-1 ring-slate-200"
                    }`}
                  >
                    {i < stepIndex ? <CheckCircle2 size={13} /> : i === stepIndex ? <Loader2 size={12} className="animate-spin" /> : i + 1}
                  </span>
                  <span className={`whitespace-nowrap text-[10px] font-medium ${i <= stepIndex ? "text-slate-700" : "text-slate-400"}`}>{label}</span>
                </span>
                {i < steps.length - 1 ? <span className={`mx-1 mb-4 h-0.5 flex-1 rounded ${i < stepIndex ? "bg-emerald-400" : "bg-slate-200"}`} /> : null}
              </React.Fragment>
            ))}
          </div>
          {uploadProgress > 0 && uploadProgress < 100 ? (
            <div className="h-1.5 overflow-hidden rounded-full bg-white">
              <div className="h-full rounded-full bg-[#185fa5] transition-all" style={{ width: `${uploadProgress}%` }} />
            </div>
          ) : null}
          <p className="text-xs text-slate-600">{status} The AI step usually takes 30–90 seconds.</p>
        </div>
      ) : null}

      {/* Generate */}
      <button
        type="button"
        onClick={handleGenerate}
        disabled={!canGenerate}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#185fa5] to-[#0f4d89] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:shadow-md disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none"
      >
        {loading ? (
          <>
            <Loader2 size={16} className="animate-spin" /> Generating…
          </>
        ) : mode === "file" && detectingDomain ? (
          <>
            <Loader2 size={16} className="animate-spin" /> Detecting domain…
          </>
        ) : (
          <>
            <Wand2 size={16} /> Generate requirements
          </>
        )}
      </button>
      {!canGenerate && !loading ? (
        <p className="-mt-2 text-center text-[11px] text-slate-400">
          {mode === "file" ? (selectedFile ? "Waiting for domain detection…" : "Add a document to continue") : "Describe the project to continue"}
        </p>
      ) : null}
    </div>
  );
};

export default FileUpload;
