import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "pylib"))
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch

OUT = os.path.join(os.path.dirname(__file__), "figs")
os.makedirs(OUT, exist_ok=True)
plt.rcParams["font.family"] = "Times New Roman"
plt.rcParams["font.size"] = 11

INK = "#1f2937"
FILL = {"blue": "#dbeafe", "green": "#dcfce7", "amber": "#fef3c7", "grey": "#f3f4f6", "rose": "#ffe4e6", "violet": "#ede9fe"}


def box(ax, x, y, w, h, text, color="blue", size=10, bold=False):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.02,rounding_size=0.08",
                                fc=FILL[color], ec=INK, lw=1.1))
    ax.text(x + w / 2, y + h / 2, text, ha="center", va="center", fontsize=size,
            fontweight="bold" if bold else "normal", color=INK, wrap=True)


def arrow(ax, x1, y1, x2, y2, text="", style="-|>", dy=0.12, size=8.5):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle=style, mutation_scale=12, color=INK, lw=1.0))
    if text:
        ax.text((x1 + x2) / 2, (y1 + y2) / 2 + dy, text, ha="center", va="bottom", fontsize=size, color="#374151")


def canvas(w, h):
    fig, ax = plt.subplots(figsize=(w, h))
    ax.set_xlim(0, w); ax.set_ylim(0, h); ax.axis("off")
    return fig, ax


def save(fig, name):
    fig.savefig(os.path.join(OUT, name), dpi=200, bbox_inches="tight", facecolor="white")
    plt.close(fig)


# 3.1 Six-phase workflow
fig, ax = canvas(10, 4.0)
phases = [("1. Requirements", "Approved\nFR / NFR set"), ("2. Design", "Architecture,\ndiagrams, schema"),
          ("3. Development", "Code review,\ncode map"), ("4. Testing", "Tests, CI results,\ncoverage"),
          ("5. Deployment", "Readiness score,\nGO / NO-GO"), ("6. Maintenance", "Prioritised issues,\nimprovements")]
for i, (p, o) in enumerate(phases):
    x = 0.15 + i * 1.65
    box(ax, x, 2.0, 1.4, 0.8, p, "blue", 10, True)
    box(ax, x, 0.75, 1.4, 0.8, o, "grey", 8.5)
    arrow(ax, x + 0.7, 2.0, x + 0.7, 1.55)
    if i < 5:
        arrow(ax, x + 1.4, 2.4, x + 1.65, 2.4)
ax.add_patch(FancyArrowPatch((9.15, 2.8), (0.85, 2.8), connectionstyle="arc3,rad=0.18", arrowstyle="-|>",
                             mutation_scale=12, color="#6b7280", lw=1.0, ls="--"))
ax.text(5, 3.62, "feedback: maintenance findings become new requirement versions", ha="center", fontsize=9, color="#4b5563", style="italic")
ax.text(5, 0.3, "Every artifact is versioned (draft → approved v1, v2 …) and linked by requirement IDs (FR-n / NFR-n)",
        ha="center", fontsize=9, color="#4b5563")
save(fig, "fig_workflow.png")

# 3.2 System architecture
fig, ax = canvas(10, 6)
box(ax, 0.2, 4.6, 2.3, 1.0, "Web client\nReact 18 + Vite\nTailwind, Mermaid, Recharts", "violet", 9.5)
box(ax, 3.7, 2.6, 2.8, 3.0, "", "blue")
ax.text(5.1, 5.3, "Platform API", ha="center", fontsize=11, fontweight="bold")
ax.text(5.1, 5.0, "Node.js + Express", ha="center", fontsize=9.5)
for j, t in enumerate(["Project & version workflow", "Phase pipelines (1–6)", "LLM gateway (zod-validated)", "GitHub client", "Rule engines (quality, readiness)"]):
    box(ax, 3.85, 4.45 - j * 0.36, 2.5, 0.3, t, "grey", 8.5)
box(ax, 7.6, 4.6, 2.2, 1.0, "OpenRouter LLM API\n(hosted large\nlanguage models)", "amber", 9.5)
box(ax, 7.6, 2.6, 2.2, 1.4, "Analysis service\nPython FastAPI\nSemgrep · ESLint · Pylint\nBandit · Radon · TF-IDF", "green", 9)
box(ax, 3.9, 0.5, 2.4, 1.1, "MongoDB\nprojects + versioned\nphase artifacts", "grey", 9.5)
box(ax, 0.2, 1.6, 2.3, 1.6, "GitHub\nREST API (repo, issues)\nActions runners\n(test execution)", "rose", 9.5)
arrow(ax, 2.5, 5.1, 3.7, 5.1, "REST/JSON", size=8)
arrow(ax, 6.5, 5.1, 7.6, 5.1, "HTTPS", size=8)
arrow(ax, 6.5, 3.3, 7.6, 3.3, "/analyze", size=8)
arrow(ax, 5.1, 2.6, 5.1, 1.6, "", dy=0.0); ax.text(5.2, 2.05, "Mongoose", fontsize=8, color="#374151")
arrow(ax, 3.7, 2.8, 2.5, 2.4, "token (PAT)", dy=0.08, size=8)
save(fig, "fig_architecture.png")

# 3.3 Requirements pipeline
fig, ax = canvas(10, 2.6)
steps = [("Upload PDF / DOCX\nor paste text", "grey"), ("Text extraction\n(pdf-parse, mammoth)", "grey"), ("Domain detection\n(LLM)", "amber"),
         ("FR / NFR generation\n(LLM, JSON)", "amber"), ("Quality scoring +\nduplicate detection", "green"), ("Edit, merge,\napprove version", "blue")]
for i, (t, c) in enumerate(steps):
    x = 0.1 + i * 1.65
    box(ax, x, 0.8, 1.45, 1.0, t, c, 9)
    if i < 5:
        arrow(ax, x + 1.45, 1.3, x + 1.65, 1.3)
ax.text(5, 0.25, "amber = AI step   green = deterministic rules   blue = human decision", ha="center", fontsize=9, color="#4b5563")
save(fig, "fig_req_pipeline.png")

# 3.4 Design generation rounds
fig, ax = canvas(10, 3.4)
box(ax, 0.1, 1.3, 1.6, 0.9, "Approved\nrequirements", "blue", 9.5)
box(ax, 2.2, 2.2, 1.7, 0.75, "Architecture &\ntech stack", "amber", 9)
box(ax, 2.2, 0.5, 1.7, 0.75, "Use cases,\nactivity, DFD", "amber", 9)
box(ax, 4.4, 2.2, 1.5, 0.75, "Data model", "amber", 9)
box(ax, 6.4, 2.5, 1.5, 0.7, "API & classes", "amber", 9)
box(ax, 6.4, 1.6, 1.5, 0.7, "Sequence &\ndeployment", "amber", 9)
box(ax, 8.3, 1.2, 1.6, 1.2, "Mermaid diagrams\nSQL / ODM schema\ncoverage matrix", "green", 9)
for (a, b, c, d) in [(1.7, 1.9, 2.2, 2.55), (1.7, 1.6, 2.2, 0.9), (3.9, 2.55, 4.4, 2.55), (5.9, 2.6, 6.4, 2.85), (5.9, 2.4, 6.4, 1.95),
                     (7.9, 2.85, 8.3, 2.1), (7.9, 1.95, 8.3, 1.8), (3.9, 0.9, 8.3, 1.4)]:
    arrow(ax, a, b, c, d)
for x, t in [(3.05, "Round 1 (parallel)"), (5.15, "Round 2"), (7.15, "Round 3 (parallel)"), (9.1, "No AI")]:
    ax.text(x, 3.25, t, ha="center", fontsize=9, color="#4b5563", style="italic")
save(fig, "fig_design_rounds.png")

# 3.5 Code review pipeline
fig, ax = canvas(10, 2.8)
steps = [("Fetch commit\nsnapshot (GitHub)", "rose"), ("Static analysis\nSemgrep, ESLint,\nPylint, Bandit, Radon", "green"), ("Code map\nrequirement → files\ndesign conformance", "amber"),
         ("Batched AI review\nconfirm / add\nfindings", "amber"), ("Merge, dedupe,\nverify lines, score", "green")]
for i, (t, c) in enumerate(steps):
    x = 0.1 + i * 2.0
    box(ax, x, 0.9, 1.75, 1.2, t, c, 9)
    if i < 4:
        arrow(ax, x + 1.75, 1.5, x + 2.0, 1.5)
ax.text(5, 0.35, "The snapshot is deleted after analysis; findings keep tool, rule, file, line, severity and requirement IDs", ha="center", fontsize=9, color="#4b5563")
save(fig, "fig_dev_pipeline.png")

# 3.6 Testing pipeline
fig, ax = canvas(10, 3.6)
ax.text(0.1, 3.3, "Generate job (inside the platform)", fontsize=10, fontweight="bold")
for i, (t, c) in enumerate([("Reviewed commit\nsnapshot", "rose"), ("Acceptance test\ncases (AI)", "amber"), ("Executable tests\nJest / pytest (AI)", "amber"), ("Static validation\n+ one AI repair", "green")]):
    x = 0.1 + i * 2.5
    box(ax, x, 2.2, 2.0, 0.85, t, c, 9)
    if i < 3:
        arrow(ax, x + 2.0, 2.62, x + 2.5, 2.62)
ax.text(0.1, 1.55, "Run job (on GitHub Actions)", fontsize=10, fontweight="bold")
for i, (t, c) in enumerate([("Push to branch\nsmart-sdlc/tests", "rose"), ("Workflow runs\ntests on runner", "rose"), ("Download JSON\nresult artifact", "green"), ("AI failure triage +\ncoverage per req.", "amber")]):
    x = 0.1 + i * 2.5
    box(ax, x, 0.45, 2.0, 0.85, t, c, 9)
    if i < 3:
        arrow(ax, x + 2.0, 0.87, x + 2.5, 0.87)
arrow(ax, 8.6, 2.2, 1.1, 1.3, style="-|>")
save(fig, "fig_test_pipeline.png")

# 3.7 Readiness decision
fig, ax = canvas(10, 3.4)
box(ax, 0.1, 1.2, 2.2, 1.2, "Weighted score\nCode review 30 %\nTesting 25 %\nSecurity 30 %\nConfiguration 15 %", "grey", 9)
box(ax, 3.0, 1.35, 1.9, 0.9, "Any blocker?", "blue", 10, True)
box(ax, 5.8, 2.3, 1.7, 0.75, "NO-GO", "rose", 11, True)
box(ax, 5.6, 0.4, 2.1, 0.9, "Score ≥ 80 and no\nhigh findings / vulns?", "blue", 9.5)
box(ax, 8.3, 1.25, 1.5, 0.6, "GO", "green", 11, True)
box(ax, 8.3, 0.2, 1.5, 0.7, "GO WITH\nRISKS", "amber", 10, True)
arrow(ax, 2.3, 1.8, 3.0, 1.8)
arrow(ax, 4.9, 2.0, 5.8, 2.65, "yes", dy=0.02)
arrow(ax, 4.9, 1.6, 5.6, 0.95, "no", dy=-0.25)
arrow(ax, 7.7, 1.0, 8.3, 1.5, "yes", dy=0.02)
arrow(ax, 7.7, 0.7, 8.3, 0.55, "no", dy=-0.25)
ax.text(5, 3.25, "Blockers: open critical finding · failed blocking check · critical vulnerability · failing high-priority requirement",
        ha="center", fontsize=9, color="#4b5563")
save(fig, "fig_readiness.png")

# 3.8 Maintenance pipeline
fig, ax = canvas(10, 2.8)
steps = [("Import GitHub\nIssues", "rose"), ("Duplicate detection\nTF-IDF cosine", "green"), ("AI triage\ntype, severity,\nrequirement, files", "amber"),
         ("Rule-based\npriority score", "green"), ("Backlog +\nnew requirement\ndraft (Phase 1)", "blue")]
for i, (t, c) in enumerate(steps):
    x = 0.1 + i * 2.0
    box(ax, x, 0.9, 1.75, 1.2, t, c, 9)
    if i < 4:
        arrow(ax, x + 1.75, 1.5, x + 2.0, 1.5)
ax.text(5, 0.35, "Context from earlier phases: code map, open findings, failing tests and requirement priorities", ha="center", fontsize=9, color="#4b5563")
save(fig, "fig_maint_pipeline.png")

# 3.9 Data model
fig, ax = canvas(10, 3.6)
box(ax, 4.0, 2.6, 2.0, 0.8, "Project\nname, domain, repository", "blue", 9)
cols = ["RequirementSet", "DesignSet", "DevelopmentSet", "TestingSet", "DeploymentSet", "MaintenanceSet"]
for i, c in enumerate(cols):
    x = 0.05 + i * 1.66
    box(ax, x, 0.9, 1.52, 0.75, c, "grey", 8.8)
    arrow(ax, 5.0, 2.6, x + 0.76, 1.65, style="-")
    if i < 5:
        arrow(ax, x + 1.52, 1.27, x + 1.66, 1.27)
ax.text(5, 0.35, "Each set: status (draft / approved / discarded), version, basedOnVersion, upstream version it was built from, generation steps",
        ha="center", fontsize=8.8, color="#4b5563")
save(fig, "fig_datamodel.png")

# ── Result charts ────────────────────────────────────────
def bar_style(ax):
    ax.spines[["top", "right"]].set_visible(False)
    ax.grid(axis="y", color="#e5e7eb", lw=0.8); ax.set_axisbelow(True)

# 4.1 quality scorecard
fig, ax = plt.subplots(figsize=(7, 3.4))
labels = ["Testability\n(30 %)", "Specificity\n(25 %)", "Clarity\n(25 %)", "Coverage\n(20 %)", "Overall"]
vals = [23, 100, 92, 100, 75]
b = ax.bar(labels, vals, color=["#93c5fd"] * 4 + ["#1d4ed8"], edgecolor=INK, lw=0.6)
ax.bar_label(b, padding=2); ax.set_ylim(0, 110); ax.set_ylabel("Score (0–100)"); bar_style(ax)
save(fig, "fig_quality.png")

# 4.2 findings by severity and source
fig, (a1, a2) = plt.subplots(1, 2, figsize=(8, 3.3))
sev = ["Critical", "High", "Medium", "Low"]; sv = [2, 4, 2, 3]
b = a1.bar(sev, sv, color=["#b91c1c", "#ea580c", "#f59e0b", "#9ca3af"], edgecolor=INK, lw=0.6)
a1.bar_label(b, padding=2); a1.set_title("Open findings by severity", fontsize=11); a1.set_ylim(0, 5); bar_style(a1)
src = ["Tool only", "AI only", "Tool + AI"]; srv = [3, 4, 6]
b = a2.bar(src, srv, color=["#86efac", "#fcd34d", "#93c5fd"], edgecolor=INK, lw=0.6)
a2.bar_label(b, padding=2); a2.set_title("All findings by source", fontsize=11); a2.set_ylim(0, 7.5); bar_style(a2)
fig.tight_layout(); save(fig, "fig_findings.png")

# 4.3 coverage per requirement
rows = [("FR-1", 2, 0), ("FR-2", 2, 1), ("FR-3", 6, 0), ("FR-4", 4, 7), ("FR-5", 1, 4), ("FR-6", 1, 3), ("FR-7", 0, 0), ("FR-8", 5, 8),
        ("FR-9", 0, 0), ("NFR-1", 0, 1), ("NFR-2", 2, 0), ("NFR-3", 0, 0), ("NFR-4", 2, 0)]
fig, ax = plt.subplots(figsize=(8, 3.4))
ids = [r[0] for r in rows]; p = [r[1] for r in rows]; f = [r[2] for r in rows]
ax.bar(ids, p, color="#4ade80", edgecolor=INK, lw=0.5, label="Passed")
ax.bar(ids, f, bottom=p, color="#f87171", edgecolor=INK, lw=0.5, label="Failed")
for i, r in enumerate(rows):
    if r[1] + r[2] == 0:
        ax.text(i, 0.3, "manual" if r[0] == "NFR-3" else "no test", ha="center", fontsize=8, rotation=90, color="#4b5563")
ax.set_ylabel("Test results"); ax.legend(frameon=False); bar_style(ax); plt.xticks(fontsize=9)
save(fig, "fig_coverage.png")

# 4.4 readiness categories
fig, ax = plt.subplots(figsize=(7, 3.2))
cats = ["Code review\n(30 %)", "Testing\n(25 %)", "Security\n(30 %)", "Configuration\n(15 %)", "Overall"]
cv = [13, 61, 63, 86, 51]
b = ax.bar(cats, cv, color=["#fca5a5", "#fcd34d", "#fcd34d", "#86efac", "#b91c1c"], edgecolor=INK, lw=0.6)
ax.bar_label(b, padding=2); ax.axhline(80, color="#1d4ed8", ls="--", lw=1); ax.text(4.45, 82, "GO threshold 80", ha="right", fontsize=9, color="#1d4ed8")
ax.set_ylim(0, 100); ax.set_ylabel("Score (0–100)"); bar_style(ax)
save(fig, "fig_readiness_scores.png")
print("ok", sorted(os.listdir(OUT)))
