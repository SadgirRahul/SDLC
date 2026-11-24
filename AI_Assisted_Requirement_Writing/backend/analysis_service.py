"""
Smart SDLC analysis service (Phase 3: Development).

The Node.js platform downloads a repository snapshot into WORK_ROOT and asks this service to
analyse it. The service runs the static analysis tools that fit the repository's languages
(Semgrep, ESLint, Pylint, Bandit, Radon) and returns normalised findings.

Run (from AI_Assisted_Requirement_Writing/backend):
    ..\\..\\.venv\\Scripts\\python.exe -m uvicorn analysis_service:app --host 127.0.0.1 --port 8001
"""
from __future__ import annotations

import os
import tempfile
from pathlib import Path

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from analysis.tools import analyze, tool_versions

# Only repositories inside this folder may be analysed (the Node server writes snapshots here).
WORK_ROOT = Path(os.environ.get("ANALYSIS_WORK_ROOT") or Path(tempfile.gettempdir()) / "smart-sdlc-repos").resolve()

app = FastAPI(title="Smart SDLC Analysis Service", version="1.0.0")


class AnalyzeRequest(BaseModel):
    path: str


@app.get("/health")
def health():
    return {"status": "ok", "workRoot": str(WORK_ROOT), "tools": tool_versions()}


@app.post("/analyze")
def analyze_repo(req: AnalyzeRequest):
    target = Path(req.path).resolve()
    if WORK_ROOT not in target.parents:
        raise HTTPException(status_code=400, detail=f"Path must be inside the analysis work folder ({WORK_ROOT}).")
    if not target.is_dir():
        raise HTTPException(status_code=404, detail="Repository folder not found.")
    return analyze(target)
