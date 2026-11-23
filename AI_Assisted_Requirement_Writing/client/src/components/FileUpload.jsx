import React, { useRef, useState } from "react";
import { FileText, Loader2, Paperclip, X, Zap } from "lucide-react";
import axios from "axios";
import { DOMAIN_OPTIONS } from "./DomainSelect";
import "./FileUpload.css";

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

  return (
    <div className="file-upload-wrapper">
      {domainLabel ? (
        <p className="file-upload__domain">
          Domain: <strong>{domainLabel}</strong>
        </p>
      ) : null}

      <div className="domain-picker-row">
        <label htmlFor="domain-select">Domain</label>
        <select
          id="domain-select"
          value={selectedDomain || ""}
          onChange={(e) => onDomainChange && onDomainChange(e.target.value || null)}
          disabled={loading}
        >
          <option value="">Auto-detect / not selected</option>
          {DOMAIN_OPTIONS.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>

      {detectingDomain ? (
        <p className="domain-detecting">Detecting domain from document...</p>
      ) : null}

      {domainDetection?.detectedDomainId ? (
        <div className="domain-confidence-badge" role="status" aria-live="polite">
          <span className="badge-title">Auto-detected:</span>
          <span className="badge-domain">{domainDetection.detectedDomainLabel}</span>
          <span className="badge-confidence">{domainDetection.confidenceScore}% confident</span>
        </div>
      ) : null}

      {domainDetectionError ? <p className="domain-detect-error">{domainDetectionError}</p> : null}
      {/* Input mode */}
      <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-sm" role="tablist" aria-label="Input type">
        {[
          ["file", "Upload file"],
          ["text", "Paste text"],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={mode === key}
            disabled={loading}
            onClick={() => setMode(key)}
            className={`flex-1 rounded-md px-3 py-1.5 font-medium transition ${
              mode === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === "file" ? (
        <>
        {/* Drop zone */}
        <div
          className={`drop-zone ${
            dragOver ? "drag-over" : ""
          } ${loading ? "disabled" : ""}`}
          onClick={() => !loading && inputRef.current.click()}
          onDragOver={(e) => { e.preventDefault(); if (!loading) setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={!loading ? handleDrop : undefined}
        >
          <div className="drop-icon">{selectedFile ? <Paperclip size={22} /> : <FileText size={22} />}</div>
          <p>
            {selectedFile
              ? selectedFile.name
              : "Click or drag & drop your file here"}
          </p>
          <span className="file-hint">Supported: PDF, DOC, DOCX</span>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED_TYPES.join(",")}
            onChange={handleFileChange}
            style={{ display: "none" }}
            disabled={loading}
          />
        </div>

        {/* Selected file info bar */}
        {selectedFile && !loading && (
          <div className="selected-file-info">
            <span className="selected-file-name">
              <Paperclip size={14} />
              {selectedFile.name}
            </span>
            <span className="file-size">({(selectedFile.size / 1024).toFixed(1)} KB)</span>
            <button
              className="remove-btn"
              onClick={handleRemoveFile}
              title="Remove file"
            >
              <X size={14} />
            </button>
          </div>
        )}

        </>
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
            className="w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm leading-6 focus:border-[#185fa5] focus:outline-none focus:ring-2 focus:ring-[#185fa5]/20"
          />
          <span className={`text-xs ${text.trim().length < MIN_TEXT_LENGTH ? "text-slate-400" : "text-emerald-700"}`}>
            {text.trim().length < MIN_TEXT_LENGTH
              ? `${MIN_TEXT_LENGTH - text.trim().length} more characters needed`
              : `${text.trim().split(/\s+/).length} words`}
          </span>
        </div>
      )}

      {/* Loading spinner + progress */}
      {loading && (
        <div className="loading-section">
          <div className="spinner" />
          <div className="loading-info">
            <span className="loading-status">{status}</span>
            {uploadProgress > 0 && uploadProgress < 100 && (
              <div className="progress-bar-wrapper">
                <div
                  className="progress-bar"
                  style={{ width: `${uploadProgress}%` }}
                />
                <span className="progress-label">{uploadProgress}%</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Generate button */}
      <button
        className="generate-btn"
        onClick={handleGenerate}
        disabled={loading || (mode === "file" ? !selectedFile || detectingDomain : text.trim().length < MIN_TEXT_LENGTH)}
      >
        {loading ? (
          <span className="generate-label">
            <Loader2 size={16} />
            Processing…
          </span>
        ) : mode === "file" && detectingDomain ? (
          <span className="generate-label">
            <Loader2 size={16} />
            Detecting domain…
          </span>
        ) : (
          <span className="generate-label">
            <Zap size={16} />
            Generate Requirements
          </span>
        )}
      </button>

      {onBackToDomainSelect ? (
        <div className="file-upload-actions-row">
          <button type="button" className="back-to-domain-btn" onClick={onBackToDomainSelect}>
            Back to domain cards
          </button>
        </div>
      ) : null}
    </div>
  );
};

export default FileUpload;
