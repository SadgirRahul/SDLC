"""
Runs static analysis tools on a checked-out repository and normalises their output.

Every tool returns a ToolRun with findings in one shape:
    {id, tool, ruleId, severity, category, file, line, endLine, message, cwe, snippet}
severity: critical | high | medium | low | info
category: security | bug | quality | complexity
File paths are POSIX-style and relative to the repository root.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
RULES_JS = HERE / "rules" / "smart-sdlc-js.yml"
ESLINT_DIR = HERE / "eslint"
ESLINT_BIN = ESLINT_DIR / "node_modules" / "eslint" / "bin" / "eslint.js"
ESLINT_CONFIG = ESLINT_DIR / "smart-sdlc.eslintrc.json"

SKIP_DIRS = {
    "node_modules", ".git", "dist", "build", "coverage", ".next", "out", "vendor",
    "venv", ".venv", "env", "__pycache__", ".pytest_cache", ".mypy_cache", ".idea", ".vscode",
}
LANGUAGES = {
    ".js": "javascript", ".jsx": "javascript", ".mjs": "javascript", ".cjs": "javascript",
    ".ts": "typescript", ".tsx": "typescript",
    ".py": "python",
}
MAX_FILES = 2000
TOOL_TIMEOUT = 240  # seconds per tool


# ─── helpers ──────────────────────────────────────────────────────────────
def _scripts_dir() -> Path:
    return Path(sys.executable).parent


def _which(name: str) -> str | None:
    """Prefer executables next to this Python (the venv), then PATH."""
    for candidate in (_scripts_dir() / f"{name}.exe", _scripts_dir() / name):
        if candidate.exists():
            return str(candidate)
    return shutil.which(name)


def _env() -> dict[str, str]:
    env = dict(os.environ)
    env["PYTHONUTF8"] = "1"
    env["PYTHONIOENCODING"] = "utf-8"
    return env


def _run(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess:
    return subprocess.run(
        cmd, cwd=str(cwd), capture_output=True, text=True, encoding="utf-8",
        errors="replace", timeout=TOOL_TIMEOUT, env=_env(),
    )


def _rel(root: Path, path: str | Path) -> str:
    p = Path(path)
    if not p.is_absolute():
        p = (root / p)
    try:
        return p.resolve().relative_to(root.resolve()).as_posix()
    except ValueError:
        return Path(path).as_posix()


def _snippet(root: Path, rel_file: str, line: int, context: int = 2) -> str:
    try:
        lines = (root / rel_file).read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return ""
    if not line or line < 1:
        return ""
    start = max(1, line - context)
    end = min(len(lines), line + context)
    return "\n".join(f"{n:>4} | {lines[n - 1]}" for n in range(start, end + 1))


def _finding(root: Path, tool: str, rule: str, severity: str, category: str, file: str,
             line: int, message: str, end_line: int | None = None, cwe: str = "") -> dict[str, Any]:
    rel = _rel(root, file)
    line = int(line or 0)
    return {
        "id": f"{tool}:{rule}:{rel}:{line}",
        "tool": tool,
        "ruleId": rule,
        "severity": severity,
        "category": category,
        "file": rel,
        "line": line,
        "endLine": int(end_line or line),
        "message": " ".join(str(message).split()),
        "cwe": cwe,
        "snippet": _snippet(root, rel, line),
    }


def _tool_run(tool: str, fn, *args) -> dict[str, Any]:
    started = time.time()
    try:
        findings, version, note = fn(*args)
        return {"tool": tool, "status": "ok", "version": version, "note": note,
                "findings": findings, "durationMs": int((time.time() - started) * 1000), "error": ""}
    except FileNotFoundError as e:
        return {"tool": tool, "status": "unavailable", "version": None, "note": "", "findings": [],
                "durationMs": 0, "error": f"Not installed: {e}"}
    except subprocess.TimeoutExpired:
        return {"tool": tool, "status": "failed", "version": None, "note": "", "findings": [],
                "durationMs": int((time.time() - started) * 1000), "error": f"Timed out after {TOOL_TIMEOUT}s"}
    except Exception as e:  # noqa: BLE001 - one broken tool must not fail the whole analysis
        return {"tool": tool, "status": "failed", "version": None, "note": "", "findings": [],
                "durationMs": int((time.time() - started) * 1000), "error": str(e)[:500]}


# ─── repository inventory ─────────────────────────────────────────────────
def inventory(root: Path) -> dict[str, Any]:
    files = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS and not d.startswith(".")]
        for name in filenames:
            lang = LANGUAGES.get(Path(name).suffix.lower())
            if not lang:
                continue
            full = Path(dirpath) / name
            try:
                text = full.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            files.append({
                "path": _rel(root, full),
                "language": lang,
                "lines": text.count("\n") + (0 if text.endswith("\n") or not text else 1),
                "bytes": full.stat().st_size,
            })
            if len(files) >= MAX_FILES:
                break
    by_lang: dict[str, dict[str, int]] = {}
    for f in files:
        s = by_lang.setdefault(f["language"], {"files": 0, "lines": 0})
        s["files"] += 1
        s["lines"] += f["lines"]
    files.sort(key=lambda f: f["path"])
    return {"files": files, "languages": by_lang, "totalFiles": len(files),
            "totalLines": sum(f["lines"] for f in files)}


# ─── Semgrep ──────────────────────────────────────────────────────────────
SEMGREP_SEVERITY = {"ERROR": "high", "WARNING": "medium", "INFO": "low"}


def run_semgrep(root: Path, languages: set[str]) -> tuple[list, str, str]:
    exe = _which("semgrep")
    if not exe:
        raise FileNotFoundError("semgrep")
    version = _run([exe, "--version"], root).stdout.strip().splitlines()[-1]

    configs: list[str] = []
    if languages & {"javascript", "typescript"}:
        configs += [str(RULES_JS), "p/javascript", "p/nodejs", "p/sql-injection", "p/secrets"]
        if "typescript" in languages:
            configs.append("p/typescript")
    if "python" in languages:
        configs += ["p/python", "p/secrets"]
    configs = list(dict.fromkeys(configs))

    excludes: list[str] = []
    for d in sorted(SKIP_DIRS):
        excludes += ["--exclude", d]

    def scan(cfgs: list[str]):
        cmd = [exe, "scan", "--metrics=off", "--json", "--quiet", "--timeout", "30", *excludes]
        for c in cfgs:
            cmd += ["--config", c]
        cmd.append(".")
        return _run(cmd, root)

    note = ""
    proc = scan(configs)
    data = _parse_json(proc.stdout)
    if data is None:
        # Registry packs need network access; fall back to the bundled rules.
        local = [c for c in configs if not c.startswith("p/")]
        if not local:
            raise RuntimeError((proc.stderr or "Semgrep failed")[-400:])
        proc = scan(local)
        data = _parse_json(proc.stdout)
        if data is None:
            raise RuntimeError((proc.stderr or "Semgrep failed")[-400:])
        note = "Registry rule packs unavailable (offline?); ran bundled Smart SDLC rules only."

    findings = []
    for r in data.get("results", []):
        meta = r.get("extra", {}).get("metadata", {}) or {}
        rule = r.get("check_id", "semgrep").split(".")[-1]
        severity = meta.get("smart_sdlc_severity") or SEMGREP_SEVERITY.get(r.get("extra", {}).get("severity"), "medium")
        cat = meta.get("category", "security")
        category = "security" if cat in ("security", "secrets") else ("bug" if cat == "correctness" else "quality")
        cwe = meta.get("cwe", "")
        if isinstance(cwe, list):
            cwe = cwe[0] if cwe else ""
        findings.append(_finding(root, "semgrep", rule, severity, category, r.get("path", ""),
                                 r.get("start", {}).get("line", 0), r.get("extra", {}).get("message", ""),
                                 r.get("end", {}).get("line"), cwe))
    return findings, version, note


def _parse_json(text: str):
    try:
        return json.loads(text) if text and text.strip() else None
    except json.JSONDecodeError:
        return None


# ─── ESLint ───────────────────────────────────────────────────────────────
ESLINT_SECURITY = {"no-eval", "no-implied-eval", "no-new-func"}
ESLINT_BUG = {
    "no-undef", "no-unreachable", "no-dupe-keys", "no-cond-assign", "no-constant-condition",
    "no-fallthrough", "no-self-assign", "use-isnan", "valid-typeof", "no-unsafe-finally",
    "no-await-in-loop", "eqeqeq", "no-unsafe-negation", "getter-return", "no-dupe-else-if",
}
ESLINT_COMPLEXITY = {"complexity", "max-depth"}


def run_eslint(root: Path) -> tuple[list, str, str]:
    node = shutil.which("node")
    if not node:
        raise FileNotFoundError("node")
    if not ESLINT_BIN.exists():
        raise FileNotFoundError(f"eslint (run npm install in {ESLINT_DIR})")
    version = _run([node, str(ESLINT_BIN), "--version"], root).stdout.strip()
    # Plugins (eslint-plugin-react) come from this service's install, not from the analysed repo.
    cmd = [node, str(ESLINT_BIN), "--no-eslintrc", "-c", str(ESLINT_CONFIG), "--format", "json",
           "--resolve-plugins-relative-to", str(ESLINT_DIR),
           "--ext", ".js,.jsx,.mjs,.cjs", "--no-error-on-unmatched-pattern"]
    for d in sorted(SKIP_DIRS):
        cmd += ["--ignore-pattern", f"**/{d}/**"]
    cmd.append(".")
    proc = _run(cmd, root)
    data = _parse_json(proc.stdout)
    if data is None:
        raise RuntimeError((proc.stderr or "ESLint failed")[-400:])

    findings, parse_errors = [], 0
    for f in data:
        for m in f.get("messages", []):
            if m.get("fatal"):
                parse_errors += 1
                continue
            rule = m.get("ruleId") or "eslint"
            if rule in ESLINT_SECURITY:
                severity, category = "high", "security"
            elif rule in ESLINT_BUG:
                severity, category = "medium", "bug"
            elif rule in ESLINT_COMPLEXITY:
                severity, category = "low", "complexity"
            else:
                severity, category = "low", "quality"
            findings.append(_finding(root, "eslint", rule, severity, category, f.get("filePath", ""),
                                     m.get("line", 0), m.get("message", ""), m.get("endLine")))
    note = f"{parse_errors} file(s) could not be parsed by ESLint." if parse_errors else ""
    return findings, version, note


# ─── Python tools ─────────────────────────────────────────────────────────
PYLINT_TYPES = {
    "fatal": ("high", "bug"), "error": ("high", "bug"), "warning": ("medium", "bug"),
    "refactor": ("low", "quality"), "convention": ("low", "quality"), "info": ("info", "quality"),
}


def run_pylint(root: Path) -> tuple[list, str, str]:
    # E0401 (import-error) is disabled: the analysed project's dependencies are not installed here,
    # so every third-party import would otherwise be reported as an error.
    py = sys.executable
    version = _run([py, "-m", "pylint", "--version"], root).stdout.strip().splitlines()[0]
    ignore = ",".join(sorted(SKIP_DIRS))
    proc = _run([py, "-m", "pylint", "--output-format=json", "--recursive=y", f"--ignore={ignore}",
                 "--disable=C0114,C0115,C0116,C0301,R0903,E0401", "--score=n", "."], root)
    data = _parse_json(proc.stdout)
    if data is None:
        if not proc.stdout.strip():
            return [], version, ""
        raise RuntimeError((proc.stderr or "Pylint failed")[-400:])
    findings = []
    for m in data:
        severity, category = PYLINT_TYPES.get(m.get("type"), ("low", "quality"))
        findings.append(_finding(root, "pylint", m.get("symbol") or m.get("message-id", "pylint"), severity,
                                 category, m.get("path", ""), m.get("line", 0), m.get("message", ""),
                                 m.get("endLine")))
    return findings, version, ""


BANDIT_SEVERITY = {"HIGH": "high", "MEDIUM": "medium", "LOW": "low"}


def run_bandit(root: Path) -> tuple[list, str, str]:
    py = sys.executable
    version = _run([py, "-m", "bandit", "--version"], root).stdout.strip().splitlines()[0]
    excludes = ",".join(f"./{d}" for d in sorted(SKIP_DIRS))
    proc = _run([py, "-m", "bandit", "-r", ".", "-f", "json", "-q", "-x", excludes], root)
    data = _parse_json(proc.stdout)
    if data is None:
        raise RuntimeError((proc.stderr or "Bandit failed")[-400:])
    findings = []
    for r in data.get("results", []):
        cwe = r.get("issue_cwe", {}) or {}
        findings.append(_finding(root, "bandit", r.get("test_id", "bandit"),
                                 BANDIT_SEVERITY.get(r.get("issue_severity"), "medium"), "security",
                                 r.get("filename", ""), r.get("line_number", 0), r.get("issue_text", ""),
                                 None, f"CWE-{cwe['id']}" if cwe.get("id") else ""))
    return findings, version, ""


RADON_RANK = {"C": "low", "D": "medium", "E": "medium", "F": "high"}


def run_radon(root: Path) -> tuple[list, str, str]:
    py = sys.executable
    version = _run([py, "-m", "radon", "--version"], root).stdout.strip()
    proc = _run([py, "-m", "radon", "cc", "-j", "-n", "C", "-e", ",".join(f"*/{d}/*" for d in SKIP_DIRS), "."], root)
    data = _parse_json(proc.stdout)
    if data is None:
        raise RuntimeError((proc.stderr or "Radon failed")[-400:])
    findings = []
    for file, blocks in data.items():
        if not isinstance(blocks, list):
            continue
        for b in blocks:
            findings.append(_finding(root, "radon", f"cyclomatic-complexity-{b.get('rank')}",
                                     RADON_RANK.get(b.get("rank"), "low"), "complexity", file,
                                     b.get("lineno", 0),
                                     f"{b.get('type', 'block')} '{b.get('name')}' has cyclomatic complexity "
                                     f"{b.get('complexity')} (rank {b.get('rank')}). Consider splitting it.",
                                     b.get("endline")))
    return findings, version, ""


# ─── orchestration ────────────────────────────────────────────────────────
SEVERITY_ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3, "info": 4}


def analyze(root: Path) -> dict[str, Any]:
    started = time.time()
    inv = inventory(root)
    langs = set(inv["languages"])

    jobs: list[tuple[str, Any, tuple]] = []
    if langs:
        jobs.append(("semgrep", run_semgrep, (root, langs)))
    if "javascript" in langs:
        jobs.append(("eslint", run_eslint, (root,)))
    if "python" in langs:
        jobs += [("pylint", run_pylint, (root,)), ("bandit", run_bandit, (root,)), ("radon", run_radon, (root,))]

    with ThreadPoolExecutor(max_workers=max(1, len(jobs))) as pool:
        runs = list(pool.map(lambda j: _tool_run(j[0], j[1], *j[2]), jobs))

    findings: list[dict] = []
    seen: dict[str, int] = {}
    for run in runs:
        for f in run.pop("findings"):
            # Same rule, file and line but a different message (e.g. two unused imports on one
            # line) is a separate finding; an identical message is a true duplicate.
            key = f"{f['id']}|{f['message']}"
            if key in seen:
                continue
            count = sum(1 for k in seen if k.startswith(f"{f['id']}|"))
            seen[key] = 1
            if count:
                f["id"] = f"{f['id']}#{count + 1}"
            findings.append(f)
        run["findingCount"] = sum(1 for f in findings if f["tool"] == run["tool"])
    findings.sort(key=lambda f: (SEVERITY_ORDER.get(f["severity"], 9), f["file"], f["line"]))

    return {
        "inventory": inv,
        "toolRuns": runs,
        "findings": findings,
        "durationMs": int((time.time() - started) * 1000),
    }


def tool_versions() -> dict[str, str | None]:
    root = HERE

    def safe(fn):
        try:
            return fn()
        except Exception:  # noqa: BLE001
            return None

    semgrep = _which("semgrep")
    node = shutil.which("node")
    return {
        "semgrep": safe(lambda: _run([semgrep, "--version"], root).stdout.strip().splitlines()[-1]) if semgrep else None,
        "eslint": safe(lambda: _run([node, str(ESLINT_BIN), "--version"], root).stdout.strip()) if node and ESLINT_BIN.exists() else None,
        "pylint": safe(lambda: _run([sys.executable, "-m", "pylint", "--version"], root).stdout.splitlines()[0]),
        "bandit": safe(lambda: _run([sys.executable, "-m", "bandit", "--version"], root).stdout.splitlines()[0]),
        "radon": safe(lambda: _run([sys.executable, "-m", "radon", "--version"], root).stdout.strip()),
    }
