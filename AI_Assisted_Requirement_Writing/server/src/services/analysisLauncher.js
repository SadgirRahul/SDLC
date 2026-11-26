const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");

/*
 * Starts the Python analysis service (backend/analysis_service.py) together with the Node server,
 * so code review never fails just because a second terminal was forgotten.
 *
 * Only for a local service: skipped when ANALYSIS_SERVICE_URL points elsewhere or
 * ANALYSIS_AUTOSTART=false. If the service is already running (started by hand), it is left alone.
 */

const ROOT = path.resolve(__dirname, "..", "..", ".."); // AI_Assisted_Requirement_Writing
const BACKEND = path.join(ROOT, "backend");

/** First Python that exists: ANALYSIS_PYTHON, then the repo virtualenv, then python on PATH. */
const findPython = () => {
  const candidates = [
    process.env.ANALYSIS_PYTHON,
    path.join(ROOT, "..", ".venv", "Scripts", "python.exe"),
    path.join(ROOT, "..", ".venv", "bin", "python"),
    path.join(ROOT, ".venv", "Scripts", "python.exe"),
    path.join(ROOT, ".venv", "bin", "python"),
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || (process.platform === "win32" ? "python" : "python3");
};

const isUp = async (base) => {
  try {
    const res = await fetch(`${base}/health`, { signal: AbortSignal.timeout(20000) });
    return res.ok;
  } catch {
    return false;
  }
};

let child = null;

const stop = () => {
  if (child && !child.killed) child.kill();
  child = null;
};

/** Start the service if it is local, enabled and not already running. Never throws. */
const ensureAnalysisService = async (base) => {
  if (String(process.env.ANALYSIS_AUTOSTART || "true").toLowerCase() === "false") return;
  let url;
  try {
    url = new URL(base);
  } catch {
    return;
  }
  if (!["127.0.0.1", "localhost"].includes(url.hostname)) return;
  if (!fs.existsSync(path.join(BACKEND, "analysis_service.py"))) return;
  if (await isUp(base)) {
    console.log(`[analysis] service already running at ${base}`);
    return;
  }

  const python = findPython();
  const port = url.port || "8001";
  console.log(`[analysis] starting service: ${python} -m uvicorn analysis_service:app --port ${port}`);
  child = spawn(python, ["-m", "uvicorn", "analysis_service:app", "--host", url.hostname, "--port", port], {
    cwd: BACKEND,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  const log = (data) =>
    String(data)
      .split(/\r?\n/)
      .filter(Boolean)
      .forEach((line) => console.log(`[analysis] ${line}`));
  child.stdout.on("data", log);
  child.stderr.on("data", log);
  child.on("error", (e) => console.error(`[analysis] could not start the service: ${e.message}`));
  child.on("exit", (code) => {
    if (code) console.error(`[analysis] service exited with code ${code}`);
    child = null;
  });

  process.once("exit", stop);
  ["SIGINT", "SIGTERM"].forEach((sig) =>
    process.once(sig, () => {
      stop();
      process.exit(0);
    })
  );
};

module.exports = { ensureAnalysisService, findPython };
