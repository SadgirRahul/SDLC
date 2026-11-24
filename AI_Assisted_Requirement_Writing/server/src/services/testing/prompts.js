/*
 * Prompts for Phase 4: acceptance test cases, executable tests, repairs, failure analysis.
 */

const QA =
  "You are a senior QA engineer writing tests for a university final-year project. " +
  "Tests verify the APPROVED requirements and design, not whatever the code currently does. Reply with ONE JSON object only.";

const reqLines = (requirements) =>
  [
    ...(requirements.functional_requirements || []),
    ...(requirements.non_functional_requirements || []),
  ].map((r) => `${r.id} [${r.priority}] ${r.description}`);

const numbered = (content) =>
  content
    .split(/\r?\n/)
    .map((l, i) => `${String(i + 1).padStart(4)}| ${l}`)
    .join("\n");

const acceptancePrompt = ({ projectName, requirements, endpoints, requirementMap }) => ({
  system: QA,
  user: `Project: ${projectName}

APPROVED REQUIREMENTS
${reqLines(requirements).join("\n")}

DESIGNED API ENDPOINTS
${(endpoints || []).map((e) => `${e.method} ${e.path}${e.auth ? " (auth)" : ""} [${(e.covers || []).join(",")}]`).join("\n") || "(none)"}

IMPLEMENTATION STATUS FROM THE CODE REVIEW
${(requirementMap || []).map((r) => `${r.id}: ${r.status}${r.gaps ? ` (${r.gaps})` : ""}`).join("\n")}

Write acceptance test cases (Given / When / Then) for the requirements.
- Every requirement gets 1-3 cases: the main success path, and for functional requirements at least one negative case (invalid input, unauthorised user, missing item). Respect every stated constraint (e.g. a minimum length becomes a boundary test).
- NFRs get cases that state a measurable check (e.g. "response within 2 seconds").
- "id" is TC-1, TC-2, ... in order. "requirementIds" lists the requirement(s) verified.
- "automatable": true if it can be checked by an automated unit/API test without real infrastructure; false for things like TLS configuration, uptime, or manual usability review.
- At most 40 cases.

Return exactly:
{"cases":[{"id":"TC-1","requirementIds":["FR-1"],"title":"","type":"functional","priority":"high","preconditions":"","given":"","when":"","then":"","automatable":true}]}`,
});

const mockingGuide = (framework, mocks, routes) => {
  if (framework.language === "python") return "Use unittest.mock / monkeypatch to replace database and external calls.";
  const lines = [
    "NEVER jest.mock a file listed under FILES UNDER TEST: test its real code. Mock only what it depends on.",
  ];
  if (mocks.models) {
    lines.push(
      `Database: mock the models module so no database is used: jest.mock("${mocks.models}", () => ({ User: { findOne: jest.fn(), findByPk: jest.fn(), create: jest.fn() }, ... })) with every model and method the code calls, and set return values per test (mockResolvedValue).`
    );
  }
  if (routes?.length) {
    lines.push(
      `HTTP: for API tests use supertest against the app${mocks.app ? ` (require("${mocks.app}"); it exports the Express app without listening)` : ""} and ONLY the routes listed under APP ROUTES, with their full paths.`
    );
  }
  if (mocks.auth) {
    lines.push(
      `Routes marked "auth" need a logged-in user. Mock the auth middleware so it sets req.user: jest.mock("${mocks.auth}", () => ({ <exported middleware name>: (req, res, next) => { req.user = { id: "user-1", email: "user@example.com" }; next(); } })). Its source is below.`
    );
  }
  lines.push("Declare jest.mock calls at the top of the file, before requiring the code under test.");
  return lines.map((l) => `- ${l}`).join("\n");
};

const testFilesPrompt = ({ projectName, framework, testDir, targets, related, imports, cases, findings, requirements, exampleTest, deps, routes, mocks = {} }) => ({
  system: QA,
  user: `Project: ${projectName}
Test framework: ${framework.language === "python" ? "pytest" : `Jest (${framework.moduleSystem === "esm" ? "ES modules" : "CommonJS: use require(), not import"})`}
Packages available: ${deps.join(", ") || "(none)"}${framework.language === "javascript" ? ", jest, supertest" : ", pytest"}

APPROVED REQUIREMENTS
${reqLines(requirements).join("\n")}

ACCEPTANCE CASES TO AUTOMATE (where possible)
${cases.map((c) => `${c.id} [${c.requirementIds.join(",")}] ${c.title}: GIVEN ${c.given} WHEN ${c.when} THEN ${c.then}`).join("\n") || "(none)"}

KNOWN ISSUES FROM THE CODE REVIEW IN THESE FILES (write tests that expose them)
${findings.map((f) => `- ${f.file}:${f.line} [${f.severity}] ${f.title}`).join("\n") || "- none"}

FILES UNDER TEST
${targets.map((t) => `=== ${t.path}\n${numbered(t.content)}`).join("\n\n")}

RELATED FILES (for context; mock them as needed)
${related.map((t) => `=== ${t.path}\n${numbered(t.content)}`).join("\n\n") || "(none)"}

${exampleTest ? `EXISTING TEST IN THE REPOSITORY (follow its style)\n=== ${exampleTest.path}\n${exampleTest.content}\n` : ""}
${
  routes?.length
    ? `APP ROUTES (read from the code; the only URLs that exist)\n${routes.map((r) => `  ${r.method} ${r.path}${r.auth ? "  [auth]" : ""}`).join("\n")}\n`
    : ""
}${mocks.authSource ? `AUTH MIDDLEWARE SOURCE\n${mocks.authSource}\n` : ""}
MOCKING RULES
${mockingGuide(framework, mocks, routes)}

EXACT IMPORT PATHS TO USE FROM A TEST FILE IN ${testDir}/ (copy these strings exactly; do not invent others):
${imports.map((i) => `  ${i.file}  ->  "${i.spec}"`).join("\n")}

Write 1-2 test files that test the FILES UNDER TEST.
Rules:
- Put files in ${testDir}/ with names ending in ${framework.language === "python" ? "_test.py or starting with test_" : ".test.js"}.
- No real database, network or filesystem access. Follow the MOCKING RULES above.
- "targets" must list only files whose REAL code the tests run (never a file you mock).
- Assert the CORRECT behaviour required by the requirements and design (expected status codes, validation, totals, authorisation). If the code is wrong, the test must fail. Do not write tests that merely mirror the current implementation.
- Begin every test name with the requirement IDs it verifies in square brackets, e.g. "[FR-5] total includes every cart item".
- 3-8 focused tests per file, each independent (reset mocks in beforeEach). Keep each file under 160 lines.
- "targets" lists the source files tested; "covers" the requirement IDs; "tests" lists each test name with its requirement IDs and acceptance case IDs.

Return exactly:
{"files":[{"path":"${testDir}/example.test.js","targets":["src/x.js"],"covers":["FR-1"],"content":"<full file content>","tests":[{"name":"[FR-1] ...","covers":["FR-1"],"caseIds":["TC-1"]}]}]}`,
});

const repairPrompt = ({ file, problems, imports, framework }) => ({
  system: QA,
  user: `This generated ${framework.language === "python" ? "pytest" : "Jest"} test file has problems that would stop it from running or make it meaningless:
${problems.map((p) => `- ${p}`).join("\n")}

Valid import paths from ${file.path}:
${imports.map((i) => `  ${i.file}  ->  "${i.spec}"`).join("\n")}

FILE ${file.path}
${file.content}

Fix only these problems and keep the tests' intent. Return {"content":"<full corrected file>"}.`,
});

const failurePrompt = ({ projectName, failures, sources, findings }) => ({
  system:
    "You are a senior engineer triaging failed automated tests. Decide whether each failure shows a real bug in the application code, a mistake in the test, or an environment problem. Reply with ONE JSON object only.",
  user: `Project: ${projectName}

KNOWN CODE REVIEW FINDINGS (id: location, title)
${findings.map((f) => `${f.id}: ${f.file}:${f.line} ${f.title}`).join("\n") || "(none)"}

APPLICATION SOURCE
${sources.map((s) => `=== ${s.path}\n${numbered(s.content)}`).join("\n\n")}

FAILED TESTS
${failures
  .map(
    (f) => `--- testId: ${f.id}
test: ${f.fullName}
test file: ${f.file}
failure:
${f.failureMessage}
test code:
${f.testCode}`
  )
  .join("\n\n")}

For each failed test give:
- "verdict": "code-bug" (the application does not meet the requirement; the test is right), "test-bug" (the test is wrong: bad mock, wrong import, wrong expectation), or "environment" (missing dependency or setup on the CI runner).
- "explanation": 1-3 sentences citing the exact line or behaviour.
- "relatedFindingId": the id of the code review finding this failure confirms, or null.
- "requirementIds": the requirements affected.
- "fix": the change to make (to the code for code-bug, to the test for test-bug).

Return exactly: {"analyses":[{"testId":"","verdict":"code-bug","explanation":"","relatedFindingId":null,"requirementIds":[],"fix":""}]}`,
});

module.exports = { acceptancePrompt, testFilesPrompt, repairPrompt, failurePrompt };
