/*
 * Client for the Python analysis service (backend/analysis_service.py).
 */
const BASE = (process.env.ANALYSIS_SERVICE_URL || "http://127.0.0.1:8001").replace(/\/$/, "");
const START_HINT =
  "The Node server starts it automatically on launch (restart the server), or start it from AI_Assisted_Requirement_Writing/backend with: " +
  "..\\..\\.venv\\Scripts\\python.exe -m uvicorn analysis_service:app --host 127.0.0.1 --port 8001";

const call = async (urlPath, options = {}, timeoutMs = 15000) => {
  let res;
  try {
    res = await fetch(`${BASE}${urlPath}`, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const reason = e.name === "TimeoutError" ? "timed out" : "is not running";
    throw Object.assign(new Error(`The analysis service ${reason} (${BASE}). ${START_HINT}`), { status: 503 });
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(`Analysis service error: ${body.detail || res.status}`), { status: 502 });
  }
  return body;
};

const health = () => call("/health");

/** Run every applicable static analysis tool on a local snapshot folder. */
const analyze = (folder) =>
  call(
    "/analyze",
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: folder }) },
    15 * 60 * 1000
  );

module.exports = { health, analyze, BASE };
