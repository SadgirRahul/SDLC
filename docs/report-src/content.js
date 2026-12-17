// Report content. Markup inside strings: **bold**, [[placeholder]] (yellow highlight), {cite:key}.
// Block types: h1, h2, h3, p, ul, ol, fig, tbl, ph (highlighted placeholder paragraph), pb (page break)

const C = [];
const h1 = (t) => C.push({ t: "h1", text: t });
const h2 = (t) => C.push({ t: "h2", text: t });
const h3 = (t) => C.push({ t: "h3", text: t });
const p = (...ts) => ts.forEach((text) => C.push({ t: "p", text }));
const ul = (...items) => C.push({ t: "ul", items });
const ol = (...items) => C.push({ t: "ol", items });
const fig = (file, caption, width = 6.0) => C.push({ t: "fig", file, caption, width });
const tbl = (caption, headers, rows, widths) => C.push({ t: "tbl", caption, headers, rows, widths });
const ph = (text, caption) => C.push({ t: "ph", text, caption });

// ════════════════════════ CHAPTER 1 ════════════════════════
h1("CHAPTER 1: INTRODUCTION");
h2("1.1 Background");
p(
  "Software is built through a sequence of activities known as the Software Development Life Cycle (SDLC): gathering requirements, designing the system, writing the code, testing it, deploying it and maintaining it once it is in use {cite:sommerville}{cite:pressman}. Each activity produces an artifact that the next activity depends on. A design is only as good as the requirements it is based on, the code should implement that design, the tests should check the requirements, and a release decision should rest on the results of all of them.",
  "In practice these activities are supported by separate tools that do not share information. Requirements live in documents or issue trackers, designs in diagramming tools, code in Git repositories, test results in continuous integration (CI) logs and production problems in bug trackers. The connection between a requirement and the code, tests and defects that relate to it is usually kept in people's heads or in hand-maintained spreadsheets. When a requirement changes, nothing tells the team which design decisions, files and tests are now out of date.",
  "Large language models (LLMs) such as the GPT family {cite:brown2020} and code-trained models {cite:chen2021} have shown that machines can read natural-language specifications, generate structured documents, review source code and write test cases. Surveys of LLMs in software engineering report applications in every SDLC phase {cite:hou2024}{cite:fan2023}. Most existing tools, however, apply AI to one phase in isolation: a code assistant that knows nothing about the requirements, or a test generator that does not know which requirement a test is meant to verify.",
);
h2("1.2 Motivation");
p(
  "The motivation for this project comes from three observations. First, many defects found late in a project trace back to unclear or untestable requirements; catching vague wording such as \"the system shall be fast\" at the requirements stage is far cheaper than discovering the problem during acceptance testing {cite:berry2003}. Second, general-purpose linters find only a small part of the problems that matter. In the evaluation carried out for this project, a standard ESLint configuration found one of ten planted defects in a demonstration application, while security flaws, logic errors and missing features went unnoticed. Third, students and small teams rarely have the time or expertise to perform a formal design review, a security review, a test plan and a release-readiness assessment for every project.",
  "A single platform that carries the approved output of each phase into the next, uses AI where judgement on natural language or code is needed, and uses fixed, explainable rules where a decision must be auditable, can give a small team much of the discipline of a mature engineering process.",
);
h2("1.3 Problem Statement");
p(
  "To design and implement a web-based platform, **Smart SDLC**, that automates and connects all six phases of the software development life cycle — requirements, design, development, testing, deployment and maintenance — so that each phase consumes the approved output of the previous phase, every artifact is versioned and traceable to individual requirement identifiers, AI assistance is combined with deterministic analysis tools, and the final release decision is explainable.",
);
h2("1.4 Objectives");
ol(
  "To generate structured functional and non-functional requirements from an uploaded document or free text, and to score their quality (testability, specificity, clarity, coverage) and detect duplicates automatically.",
  "To generate a complete system design from the approved requirements: architecture, technology stack, data model, API and class design, and nine standard diagrams, with a coverage matrix showing which requirement each design element addresses.",
  "To review a connected GitHub repository against the approved requirements and design by combining static analysis tools (Semgrep, ESLint, Pylint, Bandit, Radon) with a requirements-aware AI review.",
  "To generate acceptance test cases and executable tests linked to requirement IDs, run them on GitHub Actions, and explain each failure as a code bug, a test bug or an environment problem.",
  "To assess release readiness with a weighted, rule-based score and a GO / GO WITH RISKS / NO-GO decision based on code review, testing, security and configuration evidence.",
  "To support maintenance by importing GitHub issues, detecting duplicates, linking each issue to requirements and source files, and prioritising the backlog.",
  "To keep every phase artifact versioned (draft and approved versions) and to flag a phase as out of date when an earlier phase is re-approved.",
);
h2("1.5 Scope of the Project");
p("The project covers the following:");
ul(
  "A web application (React client and Node.js/Express API) with a project workspace showing all six phases and their status.",
  "A Python analysis service (FastAPI) that runs static analysis tools and text-similarity analysis.",
  "Code analysis and test generation for JavaScript/TypeScript and Python repositories hosted on GitHub.",
  "Test execution exclusively on GitHub Actions runners; generated tests are never executed on the platform's own machine.",
  "Reports exported in Markdown format.",
);
p("The following limits were set deliberately to fit the project timeline:");
ul(
  "The platform is single-user and has no login system.",
  "GitHub access uses a personal access token (PAT) rather than OAuth.",
  "Languages other than JavaScript/TypeScript and Python are not analysed.",
  "The platform does not deploy applications itself; it decides whether an application is ready to be deployed and generates the missing configuration files.",
);
h2("1.6 Organisation of the Report");
p(
  "Chapter 2 reviews the literature on SDLC models, requirements quality, LLMs in software engineering, static analysis, automated testing, release readiness and maintenance, and identifies the gap this project addresses. Chapter 3 describes the system architecture, data model and the design and methodology of each of the six phases. Chapter 4 presents the results of running the complete platform on a demonstration e-commerce application with planted defects and discusses them. Chapter 5 concludes the report and outlines future work.",
);

// ════════════════════════ CHAPTER 2 ════════════════════════
h1("CHAPTER 2: LITERATURE SURVEY");
h2("2.1 Software Development Life Cycle Models");
p(
  "Classical software engineering texts describe the SDLC as a set of phases whose outputs feed each other {cite:sommerville}{cite:pressman}. The waterfall model executes the phases in strict sequence; iterative and agile models repeat them in short cycles. In both cases the dependency between phases remains: design follows from requirements, tests verify requirements, and release follows testing. Smart SDLC keeps this dependency explicit by allowing a phase to start only from an approved version of the previous phase, while still allowing any phase to be revised and re-approved, which matches iterative practice.",
);
h2("2.2 Requirements Engineering and Requirement Quality");
p(
  "IEEE Std 830 {cite:ieee830} and its successor ISO/IEC/IEEE 29148 {cite:iso29148} define the characteristics of a good requirement: it should be unambiguous, verifiable, consistent and traceable. Berry, Kamsties and Krieger {cite:berry2003} catalogue the linguistic sources of ambiguity in specifications, such as vague adjectives and unclear quantifiers. Tools such as QuARS {cite:lami2005} detect such defects with lexical rules. Smart SDLC follows the same rule-based approach for quality scoring, flagging vague terms (\"fast\", \"user-friendly\", \"secure\", \"efficient\", \"reliable\") and checking for measurable criteria, because a rule-based score is repeatable and can be explained to the user.",
  "Recent work investigates LLMs for requirements tasks. Arora, Grundy and Abdelrazek {cite:arora2023} assess the use of LLMs across requirements elicitation, specification and validation, and Ronanki, Berger and Horkoff {cite:ronanki2023} compare requirements produced by ChatGPT with those written by experts. Both report that LLM output is useful as a first draft but needs review, which motivates the draft-and-approve workflow used in this project.",
);
h2("2.3 Large Language Models in Software Engineering");
p(
  "The transformer architecture {cite:vaswani2017} underlies current LLMs. Brown et al. {cite:brown2020} showed that large models can perform new tasks from a prompt with few or no examples, and Chen et al. {cite:chen2021} showed that models trained on code can synthesise working programs from docstrings. Hou et al. {cite:hou2024} reviewed several hundred papers on LLMs for software engineering and found applications in requirements, design, development, testing and maintenance, while Fan et al. {cite:fan2023} highlight open problems, notably hallucination: output that is fluent but wrong. Peng et al. {cite:peng2023} measured a significant productivity gain for developers using an AI pair programmer.",
  "Two lessons from this literature shape the design of Smart SDLC. First, LLM output must be validated before it is trusted; the platform therefore requires every AI reply to match a strict schema and checks references (requirement IDs, file paths, line numbers) against real data. Second, AI should be combined with deterministic tools rather than replace them.",
);
h2("2.4 Automated Code Review and Static Analysis");
p(
  "Static analysis tools find defects without executing code. Ayewah et al. {cite:ayewah2008} report the experience of using FindBugs at scale, and Johnson et al. {cite:johnson2013} found that developers often avoid such tools because of false positives and poorly explained results. Semgrep {cite:semgrep} provides pattern-based rules for security and correctness across many languages; ESLint {cite:eslint} and Pylint {cite:pylint} are the standard linters for JavaScript and Python; Bandit {cite:bandit} focuses on Python security issues; and Radon {cite:radon} computes cyclomatic complexity as defined by McCabe {cite:mccabe1976}. The OWASP Top 10 {cite:owasp2021} lists the most critical web application security risks, such as injection and broken access control, which many of these rules target.",
  "Learning-based code review has also been studied. Li et al. {cite:li2022} pre-trained a model on code review data to generate review comments. Neither static tools nor generic AI reviewers know what the software is supposed to do, so they cannot report a missing feature or a deviation from the agreed design. Smart SDLC gives the AI reviewer the approved requirements, the design and the static tool findings together.",
);
h2("2.5 Automated Test Generation and Continuous Integration");
p(
  "Schäfer et al. {cite:schafer2024} evaluated LLMs for generating unit tests and found that they can achieve good coverage, but that generated tests frequently fail for reasons unrelated to the code under test, such as wrong imports or incorrect assumptions. Continuous integration, described by Humble and Farley {cite:humble2010}, runs the test suite automatically on every change. Smart SDLC combines these ideas: tests are generated by the LLM, validated statically, and executed on GitHub Actions {cite:ghactions}; each failure is then classified so that a failing test caused by a faulty test is not mistaken for a bug in the application.",
);
h2("2.6 Release Readiness and DevOps");
p(
  "Forsgren, Humble and Kim {cite:forsgren2018} link delivery performance to practices such as automated testing, version control of all configuration and continuous delivery. Release-readiness decisions in industry typically combine test results, open defects, security scans and operational checks. Smart SDLC formalises these as a weighted score with explicit blockers, so that every GO or NO-GO decision can be traced to the evidence behind it.",
);
h2("2.7 Software Maintenance and Issue Triage");
p(
  "Maintenance consumes a large share of total software cost {cite:sommerville}. Anvik, Hiew and Murphy {cite:anvik2006} applied machine learning to assign incoming bug reports to developers, and Runeson, Alexandersson and Nyholm {cite:runeson2007} used natural language processing to detect duplicate defect reports. Term frequency–inverse document frequency (TF-IDF) weighting {cite:salton1988} with cosine similarity remains a simple, effective baseline for such text matching and is used in this project both for duplicate requirements and duplicate issues.",
);
h2("2.8 Requirements Traceability");
p(
  "Gotel and Finkelstein {cite:gotel1994} defined requirements traceability as the ability to follow the life of a requirement forwards and backwards through the development process, and identified the lack of traceability as a persistent problem. Cleland-Huang, Gotel and Zisman {cite:clelandhuang2012} describe techniques for creating and maintaining trace links. In Smart SDLC, trace links are created automatically: every design element, code finding, test case, readiness blocker and maintenance issue carries the identifiers of the requirements it relates to.",
);
h2("2.9 Comparison of Existing Tools");
p("Table 2.1 compares representative categories of existing tools with the proposed platform.");
tbl(
  "Table 2.1: Comparison of existing tool categories with Smart SDLC",
  ["Tool category (examples)", "Phases covered", "Requirement-aware", "Main limitation"],
  [
    ["Issue / requirement trackers (Jira, GitHub Issues)", "Requirements, maintenance", "Partly (manual links)", "No quality analysis; links maintained by hand"],
    ["AI coding assistants (GitHub Copilot)", "Development", "No", "Suggests code without checking it against requirements or design"],
    ["Static analysis (SonarQube, Semgrep, ESLint)", "Development", "No", "Cannot detect missing features or design deviations"],
    ["CI services (GitHub Actions, Jenkins)", "Testing, deployment", "No", "Run tests that must be written by hand"],
    ["Dependency scanners (npm audit, Snyk)", "Deployment", "No", "Cover only third-party vulnerabilities"],
    ["Smart SDLC (this project)", "All six", "Yes (IDs on every artifact)", "Single-user; JS/TS and Python only"],
  ],
  [2600, 1700, 1600, 3000]
);
h2("2.10 Research Gap");
p("From the survey, the following gaps were identified:");
ul(
  "Existing AI tools work on a single phase and do not pass verified context from one phase to the next.",
  "Static analysis and AI code review are usually separate, so findings are neither cross-checked nor linked to requirements.",
  "Generated tests are rarely linked to the requirements they verify, so test results cannot be reported as requirement coverage.",
  "Release decisions are often made informally rather than from explicit, explainable rules.",
  "Traceability links are created by hand and become outdated when requirements change.",
);
p("Smart SDLC addresses these gaps with a phase-gated, versioned workflow in which AI output is validated, combined with deterministic analysis, and linked to requirement IDs throughout.");

// ════════════════════════ CHAPTER 3 ════════════════════════
h1("CHAPTER 3: SYSTEM DESIGN AND METHODOLOGY");
h2("3.1 Overall Approach");
p("Smart SDLC is organised around six connected phases (Figure 3.1). Five design principles guide every phase:");
ol(
  "**Phase gating.** A phase can start only when the previous phase has an approved version. The input of each phase is the highest approved version of the phase before it.",
  "**Versioning.** Each phase produces a draft that the user can edit and regenerate. Approving the draft freezes it as version v1, v2 and so on. Approving a draft identical to its base version is refused, so every version represents a real change.",
  "**Traceability.** Requirements receive identifiers (FR-n for functional, NFR-n for non-functional). Every later artifact refers to these IDs, and invalid or invented IDs returned by the AI are removed automatically.",
  "**AI plus deterministic analysis.** The LLM is used where judgement over natural language or code is needed; scores and decisions are computed by fixed rules so that they are repeatable and explainable.",
  "**Staleness detection.** When an earlier phase is re-approved, every later phase built on the old version is marked \"out of date\" so the user knows to regenerate it.",
);
fig("fig_workflow.png", "Figure 3.1: The six connected phases of Smart SDLC and their outputs");

h2("3.2 System Architecture");
p(
  "The platform follows a hybrid architecture with three runtime components, shown in Figure 3.2. The **web client** is a single-page React application. The **platform API**, written in Node.js with Express, holds all business logic: the project and version workflow, the six phase pipelines, every LLM call, the GitHub client and the rule engines. The **analysis service**, written in Python with FastAPI, runs the static analysis tools and text-similarity analysis that are best supported in the Python ecosystem. MongoDB stores projects and all versioned phase artifacts. External services are the OpenRouter API {cite:openrouter}, which gives access to hosted LLMs through one interface, and GitHub, which provides the repository contents, issues and the Actions runners that execute generated tests.",
);
fig("fig_architecture.png", "Figure 3.2: System architecture of Smart SDLC");
p("Table 3.1 lists the technologies used and the reason for each choice.");
tbl(
  "Table 3.1: Technology stack",
  ["Layer", "Technology", "Purpose"],
  [
    ["Frontend", "React 18, Vite, React Router", "Single-page application with a workspace per project"],
    ["Frontend", "Tailwind CSS, lucide-react", "Styling and icons"],
    ["Frontend", "Mermaid, Recharts, react-d3-tree", "Design diagrams, charts and the requirements tree"],
    ["Backend", "Node.js, Express 4", "Platform REST API and phase pipelines"],
    ["Backend", "Mongoose 8, MongoDB", "Persistence of projects and versioned artifacts"],
    ["Backend", "Zod", "Schema validation of every LLM reply"],
    ["Backend", "pdf-parse, mammoth, multer", "Upload and text extraction from PDF and Word files"],
    ["Backend", "axios, adm-zip, tar", "GitHub API calls and repository snapshot handling"],
    ["Analysis", "Python 3.12, FastAPI, Uvicorn", "Analysis service"],
    ["Analysis", "Semgrep, ESLint, Pylint, Bandit, Radon", "Static analysis of JS/TS and Python code"],
    ["Analysis", "scikit-learn (TF-IDF), spaCy", "Text similarity and keyword extraction"],
    ["AI", "OpenRouter API (hosted LLMs)", "Generation, review, triage"],
    ["DevOps", "GitHub REST API, GitHub Actions, Docker Compose", "Repository access, test execution, containerised deployment"],
  ],
  [1500, 3300, 4100]
);

h2("3.3 Data Model and Version Workflow");
p(
  "Each project owns one collection of versioned sets per phase (Figure 3.3). A set has a status of draft, approved or discarded. At most one draft exists per project and phase. Generation creates the draft, edits update it, and approval assigns the next version number. A draft that is replaced by a new generation is kept as discarded for history. Each set records which upstream version it was built from (for example, a design set stores the requirements version it used). Comparing this number with the latest approved upstream version tells the platform whether the set is out of date.",
);
fig("fig_datamodel.png", "Figure 3.3: Data model: one project with a versioned set per phase");
p(
  "Long-running generations are executed as background jobs. Each set stores a list of generation steps with a status (pending, running, done, failed), an error message and the duration, so the client can show live progress and the user can retry a single failed step instead of the whole phase.",
);

h2("3.4 AI Integration Layer");
p(
  "All phases call the LLM through one shared function. It sends a system prompt and a user prompt, requests a JSON object, and validates the reply against a Zod schema specific to the step. Small problems, such as a missing description or an unknown enumeration value, fall back to safe defaults so that one careless field does not fail the step. Structural essentials, such as at least one entity in a data model, are mandatory. If parsing or validation fails, the request is repeated once with the validation error added to the prompt so the model can correct itself.",
  "Because the platform supports free hosted models, which are often busy, the layer retries transient errors (HTTP 408, 429 and 5xx) after 5, 15 and 30 seconds and moves to a configured fallback model after a failed attempt. Providers that do not support JSON mode are detected and called without it. A request that fails because the account has no credit (HTTP 402) is not retried. Errors from the provider are mapped to HTTP 503 so the client can tell an AI outage apart from a bug.",
);

h2("3.5 Phase 1: Requirements");
p("The requirements phase converts a source document into a structured, scored set of requirements (Figure 3.4).");
fig("fig_req_pipeline.png", "Figure 3.4: Requirements generation pipeline");
p(
  "The user uploads a PDF or Word file (up to 10 MB) or pastes text. Text is extracted with pdf-parse or mammoth. If the user does not select a domain (healthcare, finance, e-commerce, education or technology), the LLM detects it and reports a confidence level. The LLM then returns functional and non-functional requirements, each with an ID, description, priority (High, Medium, Low), category and subcategory.",
  "Every requirement is then scored by deterministic rules. A requirement is **testable** when it uses a directive verb (shall, must, will) and contains a measurable criterion, such as a time unit, a percentage, a count of users or requests, or a named standard (TLS 1.2, AES-256, WCAG 2.1 AA). It is **specific** when it has at least 30 characters and no filler terms such as \"etc.\" or \"as needed\". It is **clear** when it contains none of the vague terms listed in Section 2.2; for each vague term, the platform suggests a measurable rewrite. The overall quality score is:",
);
C.push({ t: "eq", text: "Overall = 0.30 × Testability + 0.25 × Specificity + 0.25 × Clarity + 0.20 × Coverage" });
p(
  "where each component is the percentage of requirements meeting the rule, and coverage is 100 when both functional and non-functional requirements are present (60 when only one type is present). Duplicates are detected by computing the cosine similarity of word-frequency vectors after removing stop words; requirements with a similarity of 0.7 or more are grouped and can be merged by the user, with the merged requirement remembering the IDs it replaced.",
  "The user can edit, add, delete and merge requirements in an editor. Every edit re-runs the scoring. The approved version becomes the input to the design phase.",
);

h2("3.6 Phase 2: Design");
p(
  "The design phase produces a complete system design from the approved requirements in three rounds of LLM calls followed by a code-only step (Figure 3.5). Steps that need only the requirements run in parallel; later steps receive the earlier results so that the data model matches the architecture and the API matches the data model.",
);
fig("fig_design_rounds.png", "Figure 3.5: Design generation in dependency-ordered rounds");
p("The design contains:");
ul(
  "Architecture style with rationale, rejected alternatives and components with their connections.",
  "Technology stack by layer, with a purpose and reason for each choice, and the database type and engine.",
  "Data model: entities, fields, keys and relationships.",
  "API endpoints and class design.",
  "Use cases, activity flow, data flow diagrams (level 0 and level 1), sequence diagrams and a deployment view.",
);
p(
  "From this structured data the platform generates nine Mermaid diagrams (architecture, entity-relationship, class, use case, activity, DFD level 0, DFD level 1, deployment and sequence) and database schema code, without further AI calls. Every design element has a covers list of requirement IDs; IDs are normalised (for example \"fr 3\" becomes FR-3) and any ID that does not exist in the approved requirements is removed. A coverage matrix then shows, for each requirement, the design elements that address it, and lists requirements with no design coverage. Each section can be regenerated individually, which rebuilds only the diagrams that depend on it.",
);

h2("3.7 Phase 3: Development (Code Review)");
p(
  "In the development phase the user connects the GitHub repository that implements the project. The platform reviews a specific commit against the approved requirements and design in five steps (Figure 3.6).",
);
fig("fig_dev_pipeline.png", "Figure 3.6: Code review pipeline");
p(
  "The commit snapshot is downloaded into a temporary folder. The Python analysis service runs only the tools that fit the languages found in the repository (Table 3.2). It accepts only paths inside its dedicated work folder, so it cannot be used to read arbitrary files on the machine.",
);
tbl(
  "Table 3.2: Static analysis tools used by the analysis service",
  ["Tool", "Language", "What it finds"],
  [
    ["Semgrep 1.184", "JS/TS, Python", "Security and correctness patterns (injection, hardcoded secrets, unsafe APIs), including custom project rules"],
    ["ESLint 8", "JS/TS", "Unused variables, likely bugs, style problems"],
    ["Pylint", "Python", "Errors, code smells, unused code"],
    ["Bandit", "Python", "Python security issues"],
    ["Radon", "Python", "Cyclomatic complexity of functions"],
  ],
  [1800, 1700, 5400]
);
p(
  "Next, the **code map** step gives the LLM a digest of the repository (complete files where the 70,000-character budget allows, outlines of the rest) and asks which files implement each requirement and whether each design component exists. API endpoints are checked deterministically: a route extractor reads the Express route definitions from the code and compares them with the endpoints in the design, so endpoint conformance is verified rather than guessed.",
  "The **AI review** step sends the source in small batches (about 9,000 characters each, at most 12 batches, 4 in parallel), with the files that have tool findings or requirement links reviewed first. The reviewer confirms, rejects or adds to the tool findings and links each finding to requirement IDs. Small batches proved necessary: with the whole repository in one prompt, the model skimmed the code and only repeated the tool findings.",
  "Finally, findings from tools and AI are merged and deduplicated. A finding reported by both sources is marked \"both\", which gives the user higher confidence. File paths and line numbers are verified against the snapshot. A health score is computed as 100 minus a severity-weighted penalty (critical 15, high 8, medium 3, low 1). The snapshot is always deleted at the end. The user can mark findings as fixed or dismissed before approving the review.",
);

h2("3.8 Phase 4: Testing");
p("Testing is split into two jobs that the user starts separately (Figure 3.7).");
fig("fig_test_pipeline.png", "Figure 3.7: Test generation and execution pipeline");
p(
  "The **generate** job downloads the reviewed commit, writes acceptance test cases for each requirement, and then writes executable tests: Jest with Supertest for JavaScript projects, pytest for Python projects. Every generated test file is validated without executing it: its syntax is parsed, relative imports must resolve to real repository files, imported packages must be dependencies of the project, a test must not mock the module it is testing, and Supertest calls must hit routes that exist in the code. Files that fail validation get one AI repair attempt. Each test name carries the requirement ID it verifies, for example \"[FR-1] creates a new user\".",
  "The **run** job pushes the tests and a generated GitHub Actions workflow to a dedicated branch named smart-sdlc/tests, so the main branch is never modified. The workflow installs dependencies, runs only the generated tests and uploads a JSON result file as an artifact. The platform waits for the run (up to 15 minutes), downloads the results and asks the LLM to explain each failure as a **code bug**, a **test bug** or an **environment** problem. Finally, results are aggregated per requirement into one of four statuses: passing, failing, manual (cannot be tested automatically, such as an uptime target) or untested.",
);

h2("3.9 Phase 5: Deployment Readiness");
p(
  "The deployment phase decides whether the reviewed and tested commit is ready for release. It uses no AI for the decision. Three sources of evidence are collected: the approved code review and test results, a dependency audit (npm audit for Node.js projects, pip-audit for Python projects), and twelve configuration checks on the repository, listed below.",
);
ul(
  "Security: no secrets file (.env) committed; no open hardcoded-secret findings; a .gitignore that excludes secrets and dependencies.",
  "Configuration: every environment variable read by the code is documented in .env.example; a start command exists; dependency versions are locked; the runtime version is declared; the port is read from the environment.",
  "Container: a Dockerfile with a pinned base image, a non-root user and a health check; a .dockerignore.",
  "Reliability, CI and documentation: a health-check endpoint; a CI workflow that runs the tests; a README with run instructions.",
);
p("The readiness score is a weighted sum of four category scores (Table 3.3), and the decision follows the logic in Figure 3.8.");
tbl(
  "Table 3.3: Readiness score categories",
  ["Category", "Weight", "Calculation"],
  [
    ["Code review", "30 %", "100 − Σ penalty of open findings (critical 15, high 8, medium 3, low 1)"],
    ["Testing", "25 %", "0.6 × pass rate + 0.4 × share of requirements with automated tests"],
    ["Security", "30 %", "100 − vulnerability penalties (critical 20, high 10, moderate 3, low 1) − 25 per failed and 5 per warned security check"],
    ["Configuration", "15 %", "100 − 20 per failed and 7 per warned configuration check"],
  ],
  [1700, 1000, 6200]
);
fig("fig_readiness.png", "Figure 3.8: Release decision logic");
p(
  "A blocker is any open critical finding, any failed blocking check, any critical dependency vulnerability, or a high-priority requirement whose tests fail because of a confirmed code bug. Any blocker produces NO-GO. Otherwise the decision is GO only when the score is at least 80 and there are no open high-severity findings or vulnerabilities; else it is GO WITH RISKS. For every failed check the platform suggests a fix and, where useful, generates the missing file (for example a Dockerfile, .dockerignore, .env.example or CI workflow). The result is exported as a Markdown readiness report, and a NO-GO can be overridden only with a written justification.",
);

h2("3.10 Phase 6: Maintenance");
p(
  "The maintenance phase closes the loop between production feedback and requirements (Figure 3.9). It imports the open issues of the connected GitHub repository through the GitHub REST API. Duplicate issues are grouped by TF-IDF cosine similarity in the analysis service. The LLM then triages each remaining issue: it classifies the issue as a bug, enhancement or question, estimates its severity, and links it to requirement IDs and likely source files using the code map from Phase 3, the open findings and the failing tests from Phase 4.",
);
fig("fig_maint_pipeline.png", "Figure 3.9: Maintenance pipeline");
p(
  "A rule-based priority score ranks the backlog using the issue severity, the priority of the linked requirement, whether a related test is failing, and how many duplicate reports were merged into the issue. Enhancement requests that describe new behaviour can be turned into a new requirements draft in Phase 1, which starts the next iteration of the life cycle with full traceability to the issue that prompted it.",
);

h2("3.11 User Interface");
p(
  "The client has three main screens. The **projects page** lists projects and lets the user create one with a name, description and optional domain. The **project workspace** shows a phase rail with all six phases and the status of each (locked, not started, generating, draft, or \"vN approved\" with markers for an open draft or an out-of-date version). Each **phase page** shows the generation progress step by step, the result in sections (for example, findings grouped by severity with code snippets, or diagrams rendered with Mermaid), and actions to edit, regenerate a section, approve or export. Requirement IDs are displayed as chips throughout so the user can follow a requirement across phases.",
);

h2("3.12 Security Considerations");
ul(
  "The GitHub token and the LLM API key are read from server-side environment variables and are never sent to the client or stored in the Git remote configuration.",
  "Repository snapshots are written to a dedicated temporary folder and deleted after each analysis; the analysis service refuses any path outside that folder.",
  "Generated tests are never executed on the platform's machine; they run in isolated GitHub Actions runners with read-only repository permissions.",
  "Tests are pushed to a separate branch, so the platform never modifies the main branch of the user's repository.",
);

h2("3.13 Development Methodology");
p(
  "The platform was developed iteratively, one phase at a time, with each phase delivered as a thin end-to-end slice (backend pipeline, API, user interface and tests) before the next was started. Git was used for version control with one commit per completed phase. Deterministic components — quality scoring, duplicate detection, design ID sanitisation, route extraction, test validation, coverage calculation and readiness rules — are covered by automated unit tests written with the built-in Node.js test runner. A demonstration application with known, planted defects was built to evaluate the platform end to end; its answer key was kept outside the repository so that the AI reviewer could not read it.",
);

// ════════════════════════ CHAPTER 4 ════════════════════════
h1("CHAPTER 4: RESULTS AND DISCUSSION");
h2("4.1 Experimental Setup");
p(
  "The platform was evaluated on a demonstration project named \"Online Shopping\": a Node.js/Express REST API for an online shop using Sequelize and PostgreSQL, hosted in a private GitHub repository. Ten code defects and three requirement or design deviations were planted deliberately and recorded in a separate answer key, so that the output of each phase could be checked against known ground truth. The planted problems include SQL injection, plain-text passwords, a hardcoded JWT secret, a missing authentication check, an off-by-one pricing error and an unimplemented wishlist feature.",
  "The platform ran on a Windows 11 laptop with Node.js 24, Python 3.12 and a local MongoDB 8 server. LLM calls used free hosted models through OpenRouter. Tests executed on GitHub-hosted Ubuntu runners.",
);

h2("4.2 Phase 1: Requirements Results");
p(
  "The requirements document for the shop produced 13 requirements: 9 functional and 4 non-functional. After review and editing, version 5 was approved; it is listed in Table 4.1.",
);
tbl(
  "Table 4.1: Approved requirements of the demonstration project (version 5)",
  ["ID", "Requirement"],
  [
    ["FR-1", "The system shall let users register with an email address and a password of at least 8 characters."],
    ["FR-2", "The system shall allow users to log in using their username and password."],
    ["FR-3", "The system shall allow users to browse a list of available products."],
    ["FR-4", "The system shall allow users to add products to their shopping cart."],
    ["FR-5", "The system shall allow users to place an order from their shopping cart."],
    ["FR-6", "The system shall provide a search functionality to find products by name or category."],
    ["FR-7", "The system shall send a notification to the user after an order is placed."],
    ["FR-8", "The system shall allow users to view their order history."],
    ["FR-9", "The system shall let users save products to a wishlist and view it within 2 seconds."],
    ["NFR-1", "The system shall ensure data security and protect user information using TLS 1.2 encryption."],
    ["NFR-2", "The system shall load pages within 2 seconds under normal load conditions."],
    ["NFR-3", "The system shall maintain 99.9% uptime per calendar month."],
    ["NFR-4", "The system shall validate user input for all form fields and display appropriate error messages."],
  ],
  [1100, 7800]
);
p(
  "The quality scorecard (Figure 4.1) gave an overall score of 75 out of 100. Specificity (100) and coverage (100) were high and clarity was 92, with one requirement flagged as ambiguous (NFR-1 uses the vague term \"security\"). Testability was low at 23: only 3 of the 13 requirements contain a measurable criterion (FR-9, NFR-2 and NFR-3). This is a realistic outcome. Functional requirements such as \"allow users to browse a list of products\" are verifiable by a test but contain no number, and the score correctly signals that acceptance criteria would make them stronger.",
);
fig("fig_quality.png", "Figure 4.1: Requirement quality scorecard of the approved version", 5.2);

h2("4.3 Phase 2: Design Results");
p(
  "The design phase selected a **layered monolith** architecture and recorded why microservices (unnecessary complexity for the project scope) and serverless (cold starts affecting the performance requirement) were rejected. The proposed stack was React.js for the frontend; Node.js, Express.js, Passport.js and Sequelize for the backend; PostgreSQL as the database; and Redis as a cache. All nine diagrams were generated and rendered, together with the database schema code.",
  "The coverage matrix linked 12 of the 13 requirements (92 %) to at least one design element. The uncovered requirement was NFR-4 (input validation), which the design did not address with a specific component. Highlighting this gap at design time is exactly the purpose of the coverage check.",
);

h2("4.4 Phase 3: Development (Code Review) Results");
p(
  "The code review of the demonstration repository ran Semgrep (4 findings, 7.9 s) and ESLint (4 findings, 1.0 s), followed by the code map and AI review. After merging and deduplication, it reported 13 findings: 6 confirmed by both the tools and the AI, 4 found only by the AI and 3 found only by the tools (Figure 4.2). Table 4.2 compares the results with the answer key.",
);
tbl(
  "Table 4.2: Code review results compared with the planted defects",
  ["#", "Planted defect", "Severity", "Detected", "Source"],
  [
    ["B1", "SQL injection in product search", "Critical", "Yes", "Tool + AI"],
    ["B2", "Passwords stored and compared in plain text", "Critical", "Yes", "Tool + AI"],
    ["B3", "Hardcoded JWT secret", "High", "Yes", "Tool + AI"],
    ["B4", "Order history without authentication; user ID taken from query (IDOR)", "High", "Yes", "Tool + AI (auth); AI (IDOR)"],
    ["B5", "Stack traces leaked in error responses", "Medium", "Yes", "Tool + AI"],
    ["B6", "Off-by-one: first cart item never charged", "High", "Yes", "AI only"],
    ["B7", "Missing null check causes HTTP 500", "Medium", "Yes", "AI only"],
    ["B8", "Missing await in checkout", "Medium", "Yes", "Tool + AI"],
    ["B9", "Unused imports and variable", "Low", "Yes", "Tool only"],
    ["B10", "Minimum password length (FR-1) not validated", "Medium", "No", "—"],
    ["R1", "FR-9 wishlist not implemented", "—", "Yes", "Code map"],
    ["D1", "Orders placed via /api/cart/checkout instead of POST /api/orders", "—", "Yes", "Route check (verified)"],
    ["D2", "Redis cache in design but absent from code", "—", "Yes", "Code map"],
  ],
  [600, 3800, 1150, 1250, 2100]
);
fig("fig_findings.png", "Figure 4.2: Code review findings by severity (open) and by source (all)", 6.0);
p(
  "The platform detected 9 of the 10 planted code defects and all three requirement and design deviations. For comparison, running ESLint with its recommended configuration on the same code reports only B9 (the three unused variables). The logic error B6, the null-check crash B7 and the insecure direct object reference in B4 were found only by the AI review, because no static rule describes them; on the other hand, the tools provided precise rule IDs and line numbers that increased confidence in the AI findings they confirmed. The one miss, B10, is a requirement-specific validation gap: the AI marked FR-1 as implemented because a registration route exists, without checking the length rule inside the requirement.",
  "The code map classified 9 of the 13 requirements as implemented (69 %) and FR-9, NFR-1, NFR-2 and NFR-3 as missing. It reported 13 design deviations, including the absent React client (the repository contains only the API), the missing Redis cache and the missing POST /api/orders endpoint. The health score was 29 out of 100, reflecting the two critical and four high-severity findings left open.",
);

h2("4.5 Phase 4: Testing Results");
p(
  "The testing phase generated 35 acceptance test cases and 8 Jest test files using Supertest. All files passed static validation. The tests were pushed to the smart-sdlc/tests branch and executed on GitHub Actions; the workflow run completed in 27 seconds. Table 4.3 summarises the results.",
);
tbl(
  "Table 4.3: Test execution summary",
  ["Metric", "Value"],
  [
    ["Acceptance test cases", "35"],
    ["Test files (Jest + Supertest)", "8"],
    ["Tests executed", "44"],
    ["Passed / failed / errors", "22 / 21 / 1"],
    ["Pass rate", "50 %"],
    ["Failures classified as code bugs", "12"],
    ["Failures classified as test bugs", "8"],
    ["Failures classified as environment problems", "0"],
    ["Requirements with automated tests", "10 of 13 (77 %)"],
  ],
  [5500, 3400]
);
p(
  "The pass rate of 50 % is expected for an application with planted defects: the failing tests concentrate on the requirements affected by them (Figure 4.3). FR-4 (add to cart, affected by the missing null check B7) has 7 failing tests, FR-5 (place order, affected by the pricing and checkout defects B6 and B8) has 4, and FR-8 (order history, affected by the access-control defect B4) has 8. FR-7 (notifications) and FR-9 (the unimplemented wishlist) had no automated tests, and NFR-3 (99.9 % uptime) was correctly classified as manual. The triage step separated 8 failures caused by imperfect generated tests from the 12 caused by real bugs, so the release decision is not distorted by faulty tests.",
);
fig("fig_coverage.png", "Figure 4.3: Test results per requirement", 6.0);

h2("4.6 Phase 5: Deployment Readiness Results");
p(
  "The readiness assessment gave a score of 51 out of 100 and the decision **NO-GO**. Figure 4.4 shows the category scores. Of the twelve configuration checks, 9 passed, 2 produced warnings (no Dockerfile, no CI workflow) and 1 failed (hardcoded secret in source code). The npm audit found 4 moderate vulnerabilities in dependencies.",
);
fig("fig_readiness_scores.png", "Figure 4.4: Readiness category scores and overall score", 5.2);
tbl(
  "Table 4.4: Blockers that led to the NO-GO decision",
  ["Source", "Blocker"],
  [
    ["Code review", "2 critical findings still open: plain-text password comparison (authService.js:19) and SQL injection (productService.js:9)"],
    ["Configuration check", "Hardcoded secret in source code (config/index.js:7)"],
    ["Testing", "High-priority requirements FR-4, FR-5 and NFR-1 fail tests confirmed as code bugs"],
  ],
  [2200, 6700]
);
p(
  "In addition to the blockers, the report listed six risks: four open high-severity findings, four moderate dependency vulnerabilities, the missing Dockerfile and CI workflow, two requirements without automated tests, and three requirements not implemented. The platform generated a Dockerfile, a .dockerignore and a CI workflow as suggested files. The NO-GO decision is correct: the application contains critical security flaws and should not be released. Each part of the decision can be traced back to a specific finding, check or test.",
);

h2("4.7 Phase 6: Maintenance Results");
p(
  "The maintenance phase was evaluated by importing the open issues of the demonstration repository. Issues reporting the same problem in different words were grouped as duplicates, and each remaining issue was linked to the related requirement IDs and source files. Issues that matched open code review findings or failing tests were ranked highest in the backlog, and an enhancement request was converted into a new requirements draft.",
);
ph("[[Add the Phase 6 numbers from your demo run here: issues imported, duplicate groups found, issues linked to requirements, and the top-ranked issues. Add a table or figure like the earlier sections.]]");

h2("4.8 Platform Unit Testing");
p(
  "The deterministic parts of the platform are covered by 49 automated unit tests in six test files, all of which pass. They cover requirement quality scoring and duplicate detection, design ID normalisation and coverage, route extraction and design conformance, test-file validation rules (for example that a test must not mock the module it tests, and that Supertest calls must target real routes), coverage status per requirement, and the readiness scoring and decision rules.",
);

h2("4.9 User Interface Screens");
p("Figures 4.5 to 4.8 show the main screens of the platform.");
ph("[[Insert screenshot: Project workspace showing the six-phase rail and phase statuses]]", "Figure 4.5: Project workspace with the six-phase rail");
ph("[[Insert screenshot: Requirements phase with quality scorecard and requirement editor]]", "Figure 4.6: Requirements phase with quality scorecard");
ph("[[Insert screenshot: Design phase showing a generated diagram and the coverage matrix]]", "Figure 4.7: Design phase with generated diagrams");
ph("[[Insert screenshot: Deployment readiness report with the NO-GO decision]]", "Figure 4.8: Deployment readiness report");

h2("4.10 Discussion");
p(
  "The results show that connecting the phases adds value that no single-phase tool provides. Because the code reviewer knew the requirements and design, it reported a missing feature (FR-9) and design deviations that a linter cannot see. Because test names carried requirement IDs, test results became a per-requirement coverage report. Because every earlier phase produced structured, linked output, the readiness decision could cite exact files, lines and requirements.",
  "Combining AI with deterministic analysis also proved worthwhile. Six of the thirteen findings were confirmed by both sources, which makes them highly reliable; the AI found logic and access-control defects that no tool rule covered, and the tools supplied precise, verifiable locations. Schema validation with a single corrective retry made LLM output usable in a pipeline, and removing invented requirement IDs kept the traceability links trustworthy.",
  "Several limitations were observed. The AI can miss requirement details, as with B10, and can produce false positives, so the user review and approval step remains essential. Free hosted models are slow (two to three minutes for a large call) and have daily request limits, which lengthens a full run; a paid model would reduce this considerably. Design conformance for components is an AI judgement, whereas endpoint conformance is verified by code, so component results carry less certainty. Finally, the quality of generated tests varies: 8 of the 21 failures were caused by the tests themselves, which the triage step identified correctly but which still reduce the measured pass rate.",
);

// ════════════════════════ CHAPTER 5 ════════════════════════
h1("CHAPTER 5: CONCLUSION AND FUTURE SCOPE");
h2("5.1 Conclusion");
p(
  "This project designed and implemented Smart SDLC, a platform that automates and connects all six phases of the software development life cycle. Requirements are generated from a document and scored by explainable quality rules; a complete design with nine diagrams and a coverage matrix is generated from the approved requirements; a GitHub repository is reviewed against both by combining five static analysis tools with a requirements-aware AI review; tests linked to requirements are generated, executed on GitHub Actions and triaged; release readiness is decided by transparent, weighted rules; and maintenance issues are deduplicated, linked to requirements and prioritised.",
  "Every artifact is versioned and carries requirement identifiers, so a requirement can be followed from the source document through design, code, tests, release decision and maintenance. On a demonstration application with planted defects, the platform found 9 of 10 code defects and all three requirement and design deviations, compared with 1 of 10 for a standard linter, and correctly blocked the release with a NO-GO decision that cited every blocking finding. The results show that AI, when its output is validated and combined with deterministic analysis inside a phase-gated, traceable workflow, can bring much of the discipline of a mature engineering process to small teams.",
);
h2("5.2 Limitations");
ul(
  "Single-user operation without authentication or role-based access.",
  "Code analysis and test generation are limited to JavaScript/TypeScript and Python.",
  "Generation time and reliability depend on the hosted LLM; free models are slow and rate-limited.",
  "AI findings can include false positives or miss requirement details, so human approval is required at every phase.",
);
h2("5.3 Future Scope");
ul(
  "Multi-user collaboration with login, roles (analyst, developer, tester, manager) and approval workflows.",
  "GitHub OAuth instead of personal access tokens, and support for GitLab and Bitbucket.",
  "Support for more languages, such as Java, C# and Go, by adding the corresponding analysis tools.",
  "Automatic pull requests that apply suggested fixes and generated configuration files.",
  "Actual deployment to cloud platforms after a GO decision, with monitoring data fed back into the maintenance phase.",
  "Locally hosted open-source models for organisations that cannot send code to external services.",
  "Learning from user decisions (dismissed findings, edited requirements) to improve future suggestions.",
);
h1("REFERENCES");
C.push({ t: "refs" });

module.exports = C;
