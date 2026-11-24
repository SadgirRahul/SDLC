/*
 * Prompts for the Development phase (code review against approved requirements and design).
 */

const REVIEWER =
  "You are a senior software engineer doing a code review for a university final-year project. " +
  "Be precise and evidence-based: only report what you can see in the code shown. Reply with ONE JSON object only.";

const formatRequirements = (requirements) => {
  const line = (r) => `${r.id} [${r.priority}] ${r.description}`;
  return [
    "FUNCTIONAL:",
    ...(requirements.functional_requirements || []).map(line),
    "NON-FUNCTIONAL:",
    ...(requirements.non_functional_requirements || []).map(line),
  ].join("\n");
};

const formatDesign = (design) => {
  const d = design || {};
  const parts = [];
  if (d.architecture) {
    parts.push(`Architecture: ${d.architecture.style}`);
    parts.push(
      `Components: ${(d.architecture.components || []).map((c) => `${c.name} (${c.type}${c.technology ? `, ${c.technology}` : ""})`).join("; ")}`
    );
  }
  if (d.techStack) {
    parts.push(`Tech stack: ${d.techStack.layers.map((l) => `${l.layer}=${l.choices.map((c) => c.name).join("/")}`).join("; ")}`);
  }
  if (d.database) parts.push(`Database: ${d.database.engine} (${d.database.type})`);
  if (d.dataModel) {
    parts.push(`Entities: ${d.dataModel.entities.map((e) => `${e.name}(${e.fields.map((f) => f.name).join(",")})`).join("; ")}`);
  }
  if (d.api) parts.push(`API endpoints:\n${d.api.endpoints.map((e) => `  ${e.method} ${e.path} [${e.covers.join(",")}]`).join("\n")}`);
  if (d.classes) parts.push(`Classes: ${d.classes.classes.map((c) => `${c.name}<${c.stereotype}>`).join(", ")}`);
  return parts.join("\n");
};

/** "path" + source with its original line numbers (rows: [lineNumber, text]). */
const formatFiles = (files) =>
  files
    .map((f) => {
      const numbered = f.rows.map(([n, t]) => `${String(n).padStart(4)}| ${t}`).join("\n");
      return `=== FILE: ${f.path} (${f.lines} lines)${f.truncated ? " [outline: only key lines shown]" : ""}\n${numbered}`;
    })
    .join("\n\n");

const formatRoutes = (routes) =>
  routes && routes.length
    ? routes
        .map((r) => `  ${r.method.padEnd(6)} ${r.path}  [${r.auth ? "auth middleware" : "NO auth middleware"}]  ${r.file}:${r.line}`)
        .join("\n")
    : "  (no Express routes detected)";

const codeMapPrompt = ({ projectName, requirements, design, files, fileList, routes }) => ({
  system: REVIEWER,
  user: `Project: ${projectName}

APPROVED REQUIREMENTS
${formatRequirements(requirements)}

APPROVED DESIGN
${formatDesign(design)}

REPOSITORY FILES (${fileList.length}): ${fileList.join(", ")}

HTTP ROUTES FOUND IN THE CODE (read from the source; this list is authoritative)
${formatRoutes(routes)}

SOURCE
${formatFiles(files)}

Task: map the approved requirements and design to this code.
1. "requirements": one entry for EVERY requirement ID above. "status": implemented (fully present), partial (present but incomplete or violating part of the requirement, explain in "gaps"), or missing (no code). If a requirement states a specific constraint (a minimum length, a limit, a time, a format), check the code enforces it; if not, the status is partial and "gaps" says what is not enforced. "files": repository paths that implement it. "evidence": one sentence naming the function/route. For NFRs, judge from the code (e.g. TLS is usually infrastructure: say so, use partial or missing with the reason).
2. "designChecks": compare the code with the design. Use the route list above for endpoints; never claim an endpoint exists if it is not in that list. One designed element per entry ("element" is a single name such as "Wishlist" or "Redis cache", never a list). Include every important deviation (status "deviates": present but different, e.g. logic in a different layer/class, different endpoint path, different library) and every designed element with no code (status "missing"). Also list 3-6 key elements that match (status "matches"). "kind" is architecture, component, endpoint, entity, class or technology.
3. "relevance": 0-100, how well this repository corresponds to these requirements at all (low if it is a different application).
4. "summary": 2-3 sentences on how complete and faithful the implementation is.
Use exact repository paths from the list. Do not invent files.

Return exactly:
{"relevance":80,"summary":"","requirements":[{"id":"FR-1","status":"implemented","files":["src/x.js"],"evidence":"","gaps":""}],"designChecks":[{"element":"POST /api/orders","kind":"endpoint","status":"deviates","detail":"","files":[]}]}`,
});

const reviewPrompt = ({ projectName, requirements, design, files, toolFindings, routes }) => ({
  system: REVIEWER,
  user: `Project: ${projectName}

APPROVED REQUIREMENTS
${formatRequirements(requirements)}

APPROVED DESIGN (summary)
${formatDesign(design)}

HTTP ROUTES OF THE WHOLE APP (read from the source)
${formatRoutes(routes)}

STATIC ANALYSIS ALREADY REPORTED FOR THESE FILES (tool/rule @ file:line: message)
${toolFindings.length ? toolFindings.map((f) => `- ${f.tool}/${f.ruleId} @ ${f.file}:${f.line}: ${f.message}`).join("\n") : "- none"}

FILES TO REVIEW
${formatFiles(files)}

Review these files line by line. The static analysis items above are already reported: your job is to find the problems they MISSED. Work through this checklist for every file and report each problem you find:
1. Access control: a route that reads or changes a user's data with "NO auth middleware" in the route list; a user id taken from req.query/req.params/req.body instead of the authenticated user (insecure direct object reference).
2. Loops and arithmetic: loop start/end indexes (off-by-one: starting at 1, <= length), totals that skip or double-count items, rounding.
3. Missing checks: a database lookup (findByPk, findOne, find...) whose result is used without checking for null/undefined; missing input validation.
4. Async: a promise-returning call (database writes like create/update/destroy, sends, async functions) that is not awaited or handled; multi-step writes that should be in a transaction.
5. Requirements: a constraint stated in a requirement (length, limit, time, format) that the code does not enforce. Cite the requirement ID.
6. Design: logic in a different layer or class than the design says (e.g. order creation in a cart controller instead of an order service).
7. Error handling: errors returned with the wrong status code, internal details leaked.
Rules:
- "line" is the line number shown in the listing. "file" is the exact path.
- Do not report the static analysis items again. Only if you add important information (real impact, a fix) may you report one, with "confirmsTool" set to its rule id. For new problems "confirmsTool" is null.
- severity: critical (exploitable security hole or data loss), high, medium, low.
- "fix": the smallest code change, with "before" copied exactly from the file and "after" the corrected code; null if a fix needs more than ~15 lines.
- At most 12 findings; prefer the most important. Return {"findings":[]} if the files are fine.

Return exactly:
{"findings":[{"file":"src/a.js","line":12,"endLine":14,"severity":"high","category":"security","title":"","explanation":"","requirementIds":["FR-1"],"confirmsTool":null,"suggestion":"","fix":{"before":"","after":""}}]}`,
});

module.exports = { codeMapPrompt, reviewPrompt };
