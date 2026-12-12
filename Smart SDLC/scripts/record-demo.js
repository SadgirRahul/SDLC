/**
 * Records the Smart SDLC demo: npm run record:demo
 *
 * Each phase is recorded as its own clip, so a run that stops halfway (for example because the
 * free AI quota ran out) can be continued instead of starting again:
 *
 *   npm run record:demo                 new project, all six phases, then the edit
 *   npm run record:demo -- --resume     continue the last recording at the first missing phase
 *   npm run record:demo -- --edit-only  only redo the ffmpeg edit from the raw clips
 *   npm run record:demo -- --clean      first delete the project the previous recording created
 *
 * Every recording is real: it spends AI quota, and the Testing phase pushes the generated tests to
 * the smart-sdlc/tests branch of DEMO_REPO and starts a GitHub Actions run there.
 *
 * Optional environment variables: DEMO_URL, DEMO_API, DEMO_NAME, DEMO_IDEA, DEMO_DOMAIN, DEMO_REPO, DEMO_BRANCH.
 */
const fs = require("fs");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const { chromium } = require("playwright");
const ffmpegPath = require("ffmpeg-static");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "demo-media");
const RAW = path.join(OUT, "raw");
const STATE_FILE = path.join(RAW, "state.json");

const APP = process.env.DEMO_URL || "http://localhost:3000";
const API = process.env.DEMO_API || "http://localhost:5000";
const PROJECT_NAME = process.env.DEMO_NAME || "Food Delivery App";
const IDEA = process.env.DEMO_IDEA || "Food delivery app with live order tracking";
const DOMAIN = process.env.DEMO_DOMAIN || "E-commerce";
const REPO = process.env.DEMO_REPO || "SadgirRahul/smart-sdlc-demo-shop";
const BRANCH = process.env.DEMO_BRANCH || "main";

const SIZE = { width: 1280, height: 720 };
const HOLD_MS = 1500; // pause on each result
const UI_TIMEOUT = 30_000;
const AI_TIMEOUT = 15 * 60_000; // free models can be slow, and a test run waits for GitHub Actions

const FULL_SECONDS = 58; // the walkthrough is sped up slightly if it would be longer than this
const FULL_WAIT = 1.2; // seconds each AI wait is squeezed into
const PREVIEW_SECONDS = 14.5;
const PREVIEW_MAX_BYTES = 2 * 1024 * 1024;

const flags = new Set(process.argv.slice(2));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (msg) => console.log(`[demo] ${msg}`);
const fail = (msg) => {
  throw new Error(msg);
};

// ─── Starting the app and checking what it needs ───────────────────────
const getJson = async (url) => {
  const res = await fetch(url);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `${url} answered ${res.status}`);
  return body;
};
const isUp = (url) => fetch(url).then((r) => r.ok).catch(() => false);

const started = [];
const startIfDown = async (name, url, cwd, args) => {
  if (await isUp(url)) return;
  log(`starting the ${name}…`);
  const child = spawn(process.execPath, args, { cwd: path.join(ROOT, cwd), stdio: "ignore" });
  started.push(child);
  for (let i = 0; i < 60; i++) {
    if (await isUp(url)) return;
    if (child.exitCode !== null) break;
    await sleep(1000);
  }
  fail(`The ${name} did not start on ${url}. Run "node ${args.join(" ")}" in ${cwd}/ to see why.`);
};
const stopStarted = () => {
  for (const child of started) {
    // The API server starts the Python analysis service as a child, so stop the whole tree.
    if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
    else child.kill();
  }
};

const preflight = async () => {
  const envFile = path.join(ROOT, "server", ".env");
  const env = fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8") : "";
  const isSet = (key) => new RegExp(`^${key}=(?!YOUR_|your_)\\S+`, "m").test(env);
  const missing = [];
  if (!isSet("GEMINI_API_KEY") && !isSet("OPENROUTER_API_KEY")) {
    missing.push("GEMINI_API_KEY in server/.env (free key: https://aistudio.google.com/apikey), or OPENROUTER_API_KEY");
  }
  if (!isSet("GITHUB_TOKEN")) missing.push("GITHUB_TOKEN in server/.env (scopes: repo, workflow)");
  if (!isSet("MONGO_URI")) missing.push("MONGO_URI in server/.env, e.g. mongodb://127.0.0.1:27017/requirements-db");
  if (missing.length) fail(`Missing settings:\n  - ${missing.join("\n  - ")}`);

  await startIfDown("API server", `${API}/`, "server", ["src/app.js"]);
  await startIfDown("frontend", `${APP}/`, "client", ["node_modules/vite/bin/vite.js", "--port", new URL(APP).port || "3000", "--strictPort", "--no-open"]);

  await getJson(`${API}/api/projects`).catch((e) => fail(`The API cannot read projects (${e.message}). Is MongoDB running? PowerShell: Start-Service MongoDB`));
  let status;
  for (let i = 0; i < 30; i++) {
    status = await getJson(`${API}/api/github/status`);
    if (status.analysisService?.running) break;
    await sleep(2000); // the analysis service needs a moment after the server starts
  }
  if (!status.github?.connected) fail(`GitHub is not connected: ${status.github?.reason}. Check GITHUB_TOKEN in server/.env.`);
  if (!status.analysisService?.running) fail(`The analysis service is not running: ${status.analysisService?.error}`);
};

// ─── Things injected into the page: fake cursor + click ripple ─────────
const installCursor = (start) => {
  const add = () => {
    if (document.getElementById("demo-cursor")) return;
    const style = document.createElement("style");
    style.textContent = `
      #demo-cursor{position:fixed;left:0;top:0;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;
        background:rgba(15,23,42,.88);border:2px solid #fff;box-shadow:0 4px 14px rgba(15,23,42,.45);
        pointer-events:none;z-index:2147483647}
      .demo-ripple{position:fixed;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;
        border:2px solid rgba(24,95,165,.8);background:rgba(24,95,165,.2);pointer-events:none;
        z-index:2147483646;animation:demo-ripple .55s ease-out forwards}
      @keyframes demo-ripple{to{transform:scale(2.8);opacity:0}}`;
    const dot = document.createElement("div");
    dot.id = "demo-cursor";
    const place = (x, y) => (dot.style.transform = `translate(${x}px,${y}px)`);
    place(start.x, start.y);
    document.documentElement.append(style, dot);
    window.demoRipple = (x, y) => {
      const ring = document.createElement("div");
      ring.className = "demo-ripple";
      ring.style.left = `${x}px`;
      ring.style.top = `${y}px`;
      document.documentElement.append(ring);
      setTimeout(() => ring.remove(), 600);
    };
    addEventListener("mousemove", (e) => place(e.clientX, e.clientY), true);
    addEventListener("mousedown", (e) => window.demoRipple(e.clientX, e.clientY), true);
  };
  if (document.documentElement) add();
  addEventListener("DOMContentLoaded", add);
};

// ─── One recorded clip ─────────────────────────────────────────────────
/**
 * Timeline segments, in wall-clock time:
 *   live: kept at normal speed · wait: squeezed · cut: removed
 * `preview` is how many seconds of the segment the short preview shows (0 = not in it).
 */
class Clip {
  constructor(page, cursor) {
    this.page = page;
    this.cursor = { ...cursor };
    this.segments = [];
  }

  mark(kind, preview = 0) {
    const now = Date.now();
    const last = this.segments.at(-1);
    if (last) last.end = now;
    this.segments.push({ kind, preview, start: now, end: now });
  }

  button(name) {
    return this.page.getByRole("button", { name });
  }

  tab(name) {
    return this.page.getByRole("tab", { name });
  }

  async scrollTo(locator, block = "center") {
    const el = locator.first();
    await el.waitFor({ timeout: UI_TIMEOUT });
    await el.evaluate((node, b) => {
      const r = node.getBoundingClientRect();
      const visible = r.top > 175 && r.bottom < innerHeight - 10; // 175px: the sticky headers
      if (!visible || b === "start") node.scrollIntoView({ behavior: "smooth", block: b });
    }, block);
    await this.settled(el);
  }

  /** Wait until an element stops moving (smooth scroll, layout changes). */
  async settled(el) {
    let before = null;
    for (let i = 0; i < 40; i++) {
      const box = await el.boundingBox();
      if (before && box && Math.abs(box.x - before.x) < 0.5 && Math.abs(box.y - before.y) < 0.5) return box;
      before = box;
      await sleep(80);
    }
    return before;
  }

  async moveTo(locator) {
    const el = locator.first();
    await this.scrollTo(el);
    const box = await this.settled(el);
    if (!box) fail(`Cannot move to ${locator}: it is not visible`);
    const from = this.cursor;
    const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const ms = Math.min(700, 260 + Math.hypot(to.x - from.x, to.y - from.y) * 0.55);
    const t0 = Date.now();
    for (let t = 0; t < 1; ) {
      t = Math.min(1, (Date.now() - t0) / ms);
      const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      await this.page.mouse.move(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e);
      await sleep(12);
    }
    this.cursor = to;
  }

  async click(locator, after = 200) {
    const el = locator.first();
    await el.waitFor({ timeout: UI_TIMEOUT });
    await this.moveTo(el);
    await sleep(120);
    await el.click({ timeout: UI_TIMEOUT }); // also checks that the element is enabled and not covered
    await sleep(after);
  }

  async type(locator, text) {
    await this.click(locator);
    for (const ch of text) await this.page.keyboard.type(ch, { delay: 30 + Math.random() * 45 });
  }

  /** Native <select> menus are not part of the page, so show the click and set the value. */
  async choose(locator, value) {
    await this.moveTo(locator);
    await this.page.evaluate(({ x, y }) => window.demoRipple(x, y), this.cursor);
    await locator.selectOption(value);
    await sleep(350);
  }

  /** Stay on a result. */
  async hold(preview = 0, ms = HOLD_MS) {
    this.mark("live", preview);
    await this.page.waitForTimeout(ms);
    this.mark("live");
  }

  async screenshot(file, options = {}) {
    this.mark("cut");
    await this.page.screenshot({ path: path.join(OUT, file), style: "#demo-cursor,.demo-ripple{display:none!important}", ...options });
    this.mark("live");
  }

  /** Wait for a condition on the page; an error banner of the app ends the wait. */
  async until(what, ready, timeout = AI_TIMEOUT) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (await ready()) return;
      const alert = this.page.getByRole("alert").first();
      if (await alert.isVisible().catch(() => false)) fail(`The app reported an error while waiting for ${what}: ${(await alert.innerText()).trim()}`);
      await sleep(400);
    }
    fail(`Timed out after ${Math.round(timeout / 60000)} min waiting for ${what}.`);
  }

  /**
   * Wait for an AI or GitHub job. `preview` seconds of the wait are kept for the short video.
   * `busy` is an optional "job is running" label, for jobs whose `locator` is already enabled before they start.
   */
  async waitForJob(what, locator, preview = 0, busy = null) {
    this.mark("wait", preview);
    log(`  waiting for ${what}…`);
    const t0 = Date.now();
    if (busy) await busy.waitFor({ timeout: 10_000 }).catch(() => {}); // a quick job may already be done
    await this.until(what, async () => {
      for (const el of await locator.all()) {
        if (await el.isEnabled({ timeout: 500 }).catch(() => false)) return true;
      }
      return false;
    });
    log(`  ${what}: ${Math.round((Date.now() - t0) / 1000)}s`);
    await this.page.waitForLoadState("networkidle");
    // Results are shown from the top of the page.
    await this.page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    this.mark("live");
  }
}

// ─── The six phases ────────────────────────────────────────────────────
const projectUrl = (state, phase) => `${APP}/projects/${state.projectId}/${phase}`;

/** Steps of a background job that failed, read from the API (the UI shows them without a stable selector). */
const failedSteps = async (state, phase, job = "generation") => {
  const data = await getJson(`${API}/api/projects/${state.projectId}/${phase}`);
  return (data.draft?.[job]?.steps || []).filter((s) => s.status === "failed");
};

/** Start a job and wait for it; if some steps failed, run it once more before giving up. */
const runJob = async (clip, state, { phase, start, retry, done, what, job, preview }) => {
  await clip.click(start);
  await clip.waitForJob(what, done, preview);
  let failed = await failedSteps(state, phase, job);
  if (failed.length) {
    log(`  ${failed.length} step(s) failed (${failed.map((s) => s.label).join(", ")}): trying once more`);
    clip.mark("wait");
    await retry.first().click();
    await sleep(3000); // let the new job replace the finished one on screen
    await clip.waitForJob(what, done);
    failed = await failedSteps(state, phase, job);
  }
  if (failed.length) fail(`${what}: ${failed.map((s) => `${s.label}: ${s.error}`).join("; ")}`);
};

const PHASES = [
  {
    key: "requirements",
    from: () => `${APP}/`,
    ready: (c) => c.page.getByRole("heading", { name: "Projects", exact: true }),
    async run(c, state) {
      const { page } = c;
      await c.hold(0, 700);
      await c.type(page.getByLabel("Project name"), PROJECT_NAME);
      await c.click(c.button("Create project"));
      await page.waitForURL(/\/projects\/[0-9a-f]{24}\/requirements/);
      state.projectId = page.url().match(/projects\/([0-9a-f]{24})/)[1];
      log(`  project ${state.projectId}`);
      await c.click(page.getByRole("listitem", { name: new RegExp(`^${DOMAIN}\\.`) }));
      await c.click(c.button("Continue"));
      await c.click(c.tab("Type or paste"));
      c.mark("live", 2.6);
      await c.type(page.getByLabel("Project description"), IDEA);
      await sleep(300);
      await c.click(c.button("Generate requirements"));
      await c.waitForJob("the requirements", c.button(/^Approve as v/), 0.5);
      await c.hold(1.3);
      await c.screenshot("sdlc-step-1.png");
      await c.click(c.tab("Tree"));
      await page.getByRole("region", { name: "Requirements tree" }).waitFor();
      await c.click(c.button("Fit"));
      await c.hold(1);
      await c.click(c.tab("List"));
      await c.click(c.button(/^Approve as v/));
      await page.getByRole("link", { name: "Continue to Design" }).waitFor({ timeout: UI_TIMEOUT });
    },
  },
  {
    key: "design",
    opened: (c) => c.button(/^(Generate design|Regenerate all)$/).waitFor(),
    async run(c, state) {
      await runJob(c, state, {
        phase: "design",
        start: c.button(/^(Generate design|Regenerate all)$/),
        retry: c.button("Retry failed sections"),
        done: c.button(/^Approve design v|^Retry failed sections$/),
        what: "the design",
        preview: 0.5,
      });
      const diagram = (title) => c.button(new RegExp(`^Open ${title}.* full screen$`)).locator("svg").first();
      await diagram("Architecture diagram").waitFor({ timeout: UI_TIMEOUT });
      await c.hold(1.4);
      await c.screenshot("sdlc-step-2.png");
      await c.click(c.tab("Database"));
      await diagram("Entity-relationship diagram").waitFor({ timeout: UI_TIMEOUT });
      await c.hold();
      await c.click(c.button(/^Approve design v/));
      await c.page.getByRole("link", { name: "Continue to Development" }).waitFor({ timeout: UI_TIMEOUT });
    },
  },
  {
    key: "development",
    // The repository list loads from GitHub; on a resumed project the repository is already connected.
    opened: (c) => c.page.locator(`#repo-select option[value="${REPO}"]`).or(c.button(/^(Analyse repository|Re-analyse)$/)).first().waitFor({ state: "attached" }),
    async run(c, state) {
      const { page } = c;
      const analyse = c.button(/^(Analyse repository|Re-analyse)$/);
      if (await page.locator("#repo-select").isVisible()) {
        await c.choose(page.locator("#repo-select"), REPO);
        await page.locator(`#branch-select option[value="${BRANCH}"]`).waitFor({ state: "attached", timeout: UI_TIMEOUT });
        if ((await page.locator("#branch-select").inputValue()) !== BRANCH) await c.choose(page.locator("#branch-select"), BRANCH);
        await c.click(c.button("Connect"));
      }
      await runJob(c, state, {
        phase: "development",
        start: analyse,
        retry: c.button("Re-analyse"),
        done: c.button(/^Approve review v/),
        what: "the code review",
        preview: 0.4,
      });
      await c.hold(1.1);
      await c.screenshot("sdlc-step-3.png");
      await c.click(c.tab(/^Findings/));
      await c.hold(0.9);
      await c.click(c.button(/^Approve review v/));
      await page.getByRole("link", { name: "Continue to Testing" }).waitFor({ timeout: UI_TIMEOUT });
    },
  },
  {
    key: "testing",
    opened: (c) => c.button(/^(Generate tests|Regenerate tests)$/).waitFor(),
    async run(c, state) {
      const { page } = c;
      await runJob(c, state, {
        phase: "testing",
        start: c.button(/^(Generate tests|Regenerate tests)$/),
        retry: c.button("Regenerate tests"),
        done: c.button("Run on GitHub"),
        what: "the generated tests",
      });
      await c.click(c.tab("Test cases"));
      await c.hold();
      await c.click(c.button("Run on GitHub"));
      await runJob(c, state, {
        phase: "testing",
        job: "run",
        start: c.button("Push and run"),
        retry: c.button("Run again on GitHub"),
        done: c.button(/^Approve tests v/),
        what: "the GitHub Actions run",
        preview: 0.4,
      });
      await c.click(c.tab("Overview"));
      await c.scrollTo(page.getByRole("heading", { name: "Every test, by requirement" }));
      await c.hold(1.3);
      await c.screenshot("sdlc-step-4.png");
      await c.click(c.button(/^Approve tests v/));
      await page.getByRole("link", { name: "Continue to Deployment" }).waitFor({ timeout: UI_TIMEOUT });
    },
  },
  {
    key: "deployment",
    opened: (c) => c.button(/^(Run assessment|Re-assess)$/).waitFor(),
    async run(c, state) {
      const { page } = c;
      await runJob(c, state, {
        phase: "deployment",
        start: c.button(/^(Run assessment|Re-assess)$/),
        retry: c.button("Re-assess"),
        done: c.button(/^Sign off v/),
        what: "the readiness assessment",
        preview: 0.4,
      });
      await page.getByRole("img", { name: /out of 100$/ }).first().waitFor({ timeout: UI_TIMEOUT });
      await c.hold(1.3);
      await c.screenshot("sdlc-step-5.png");
      await c.click(c.button(/^Sign off v/));
      const dialog = page.getByRole("alertdialog", { name: "Sign off release" });
      await dialog.waitFor();
      if (await page.locator("#accept-risks").isVisible()) {
        await c.click(page.locator("#accept-risks"));
        await c.type(page.locator("#accept-reason"), "Demo release for evaluation");
      }
      await c.click(dialog.getByRole("button", { name: "Sign off" }));
      await page.getByRole("link", { name: "Continue to Maintenance" }).waitFor({ timeout: UI_TIMEOUT });
    },
  },
  {
    key: "maintenance",
    opened: (c) => c.button(/^Import from earlier phases/).waitFor(),
    async run(c, state) {
      const { page } = c;
      await c.click(c.button(/^Import from earlier phases/));
      await page.getByRole("status").filter({ hasText: /open problem\(s\)/ }).waitFor({ timeout: UI_TIMEOUT });

      const triage = c.button(/^Triage with AI/);
      const recommend = c.button("Recommend improvements");
      await c.click(triage);
      await c.waitForJob("the AI triage", recommend, 0.4, page.getByText(/^\s*Triage…$/));
      if (await page.getByText("Triage failed").isVisible()) fail("The AI triage failed. Hover the red label on the Maintenance page for the reason.");
      await c.scrollTo(page.getByRole("heading", { name: /^Open/ }), "center");
      await c.hold(1.1);

      await c.click(recommend);
      await c.waitForJob("the recommendations", recommend, 0, page.getByText(/^\s*Recommendations…$/));
      if (await page.getByText("Recommendations failed").isVisible()) fail("The AI recommendations failed. Hover the red label on the Maintenance page for the reason.");
      await c.hold(1.4);
      await c.screenshot("sdlc-step-6.png");
      await c.hold(0, 600);
    },
  },
];
PHASES.forEach((phase, i) => {
  const before = PHASES[i - 1];
  if (!before) return;
  const label = phase.key[0].toUpperCase() + phase.key.slice(1);
  // Every later clip opens on the approved page of the phase before it, so the cut is not visible.
  phase.from = (state) => projectUrl(state, before.key);
  phase.ready = (c) => c.page.getByRole("link", { name: `Continue to ${label}` });
});

// ─── Recording ─────────────────────────────────────────────────────────
const nextPaint = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(Date.now())))));

const recordPhase = async (browser, phase, state) => {
  log(`recording ${phase.key}`);
  const context = await browser.newContext({
    viewport: SIZE,
    deviceScaleFactor: 2,
    recordVideo: { dir: RAW, size: SIZE },
  });
  await context.addInitScript(installCursor, state.cursor);
  const page = await context.newPage();
  page.setDefaultTimeout(UI_TIMEOUT);
  const clip = new Clip(page, state.cursor);
  let endMark = 0;
  let error = null;

  try {
    clip.mark("cut");
    await page.goto(phase.from(state), { waitUntil: "networkidle" });
    await phase.ready(clip).waitFor();
    await page.mouse.move(clip.cursor.x, clip.cursor.y);
    await sleep(300);
    clip.mark("live");
    if (phase.opened) {
      await clip.click(phase.ready(clip), 100);
      clip.mark("cut"); // the next page's loading state
      await phase.opened(clip);
      clip.mark("live");
    }
    await phase.run(clip, state);
    await sleep(300);
    clip.mark("cut");

    // A black screen at the end links wall-clock time to video time (see videoClock).
    await page.evaluate(() => {
      const cover = document.createElement("div");
      cover.style.cssText = "position:fixed;inset:0;background:#000;z-index:2147483647";
      document.documentElement.append(cover);
    });
    endMark = await nextPaint(page);
    await sleep(900);
  } catch (e) {
    error = e;
    await page.screenshot({ path: path.join(RAW, `error-${phase.key}.png`) }).catch(() => {});
  }
  const video = page.video();
  await context.close();
  if (error) {
    await video.delete().catch(() => {});
    error.message = `${phase.key}: ${error.message}\nScreenshot: ${path.join(RAW, `error-${phase.key}.png`)}\nContinue from this phase with: npm run record:demo -- --resume`;
    throw error;
  }
  const file = path.join(RAW, `${phase.key}.webm`);
  await video.saveAs(file);
  await video.delete();
  state.cursor = clip.cursor;
  state.clips[phase.key] = { file: path.basename(file), endMark, segments: clip.segments.filter((s) => s.kind !== "cut" && s.end - s.start > 30) };
  saveState(state);
};

const saveState = (state) => fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));

const record = async () => {
  let state = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) : null;
  await preflight();
  if (flags.has("--clean") && state?.projectId) {
    await fetch(`${API}/api/projects/${state.projectId}`, { method: "DELETE" });
    log(`deleted the previous demo project ${state.projectId}`);
  }
  if (!flags.has("--resume") || !state?.clips?.requirements) {
    state = { projectId: null, cursor: { x: 640, y: 420 }, clips: {} };
    for (const p of PHASES) fs.rmSync(path.join(RAW, `${p.key}.webm`), { force: true });
  }
  const browser = await chromium.launch();
  try {
    for (const phase of PHASES) if (!state.clips[phase.key]) await recordPhase(browser, phase, state);
  } finally {
    await browser.close();
  }
  return state;
};

// ─── Editing ───────────────────────────────────────────────────────────
const ffmpeg = (args) => {
  const r = spawnSync(ffmpegPath, ["-hide_banner", "-y", ...args], { encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.status !== 0) fail(`ffmpeg failed:\n${r.stderr.split("\n").slice(-15).join("\n")}`);
  return r.stderr;
};

/**
 * Find the black end screen of a clip and return a function that maps wall-clock time to video seconds.
 * (Playwright does not say when a video starts, and the first frames can be missing. From the end it is exact.)
 */
const videoClock = (file, endMark) => {
  const out = ffmpeg(["-i", file, "-vf", "blackdetect=d=0.3:pix_th=0.15:pic_th=0.98", "-an", "-f", "null", "-"]);
  const black = [...out.matchAll(/black_start:([\d.]+)/g)].at(-1);
  if (!black) fail(`Could not find the end mark in ${path.basename(file)}.`);
  return (t) => Number(black[1]) - (endMark - t) / 1000;
};

/** All segments of the recording in order, with their position in the clip files. */
const readTimeline = (state) =>
  PHASES.flatMap((phase, input) => {
    const clip = state.clips[phase.key];
    const toVideo = videoClock(path.join(RAW, clip.file), clip.endMark);
    return clip.segments.map((s) => ({ ...s, input, from: toVideo(s.start), to: toVideo(s.end) }));
  });

/**
 * Cut the segments together. Each gets `out` seconds in the result. A live segment longer than its
 * slot is sped up or trimmed (see previewParts), a wait is sped up.
 */
const render = (state, parts, file, codecArgs) => {
  const inputs = PHASES.map((p) => ["-i", path.join(RAW, state.clips[p.key].file)]).flat();
  const filters = [];
  PHASES.forEach((_, i) => {
    const n = parts.filter((p) => p.input === i).length;
    if (n) filters.push(`[${i}:v]split=${n}${parts.map((p, k) => (p.input === i ? `[s${k}]` : "")).join("")}`);
  });
  parts.forEach((p, k) => {
    filters.push(`[s${k}]trim=start=${p.from.toFixed(3)}:end=${p.to.toFixed(3)},setpts=(PTS-STARTPTS)*${(p.out / (p.to - p.from)).toFixed(6)},fps=30[v${k}]`);
  });
  filters.push(`${parts.map((_, k) => `[v${k}]`).join("")}concat=n=${parts.length}:v=1:a=0,scale=1280:-2:flags=lanczos,format=yuv420p[v]`);
  ffmpeg([...inputs, "-filter_complex", filters.join(";"), "-map", "[v]", "-an", ...codecArgs, file]);
};

const fullParts = (timeline) => {
  const seconds = (kind) => timeline.filter((s) => s.kind === kind).reduce((sum, s) => sum + (s.to - s.from), 0);
  const waits = timeline.filter((s) => s.kind === "wait").reduce((sum, s) => sum + Math.min(FULL_WAIT, s.to - s.from), 0);
  const speed = Math.max(1, seconds("live") / (FULL_SECONDS - waits));
  log(`walkthrough: ${seconds("live").toFixed(0)}s live at ${speed.toFixed(2)}x, ${(seconds("wait") / 60).toFixed(1)} min of waiting squeezed into ${waits.toFixed(0)}s`);
  return timeline.map((s) => ({ ...s, out: s.kind === "wait" ? Math.min(FULL_WAIT, s.to - s.from) : (s.to - s.from) / speed }));
};

const previewParts = (timeline) => {
  const picked = timeline.filter((s) => s.preview);
  const total = picked.reduce((sum, s) => sum + s.preview, 0);
  const fit = Math.min(1, PREVIEW_SECONDS / total);
  return picked.map((s) => {
    const out = s.preview * fit;
    const long = s.to - s.from;
    if (s.kind === "wait") return { ...s, out };
    // Typing is sped up at most 2.5x, then the rest is dropped from the front.
    return long > out * 2.5 ? { ...s, from: s.to - out * 2.5, out } : { ...s, out: Math.min(out, long) };
  });
};

const edit = (state) => {
  const missing = PHASES.filter((p) => !state?.clips?.[p.key]).map((p) => p.key);
  if (missing.length) fail(`No recording yet for: ${missing.join(", ")}. Run: npm run record:demo${state?.clips?.requirements ? " -- --resume" : ""}`);
  log("editing…");
  const timeline = readTimeline(state);
  const out = (f) => path.join(OUT, f);

  render(state, fullParts(timeline), out("smart-sdlc-full.mp4"), ["-c:v", "libx264", "-crf", "24", "-preset", "slow", "-movflags", "+faststart"]);

  // Start at the requested quality; only compress more if the file is over 2 MB.
  const preview = previewParts(timeline);
  const formats = [
    ["smart-sdlc-preview.mp4", 28, (crf) => ["-c:v", "libx264", "-crf", crf, "-preset", "veryfast", "-movflags", "+faststart"]],
    ["smart-sdlc-preview.webm", 34, (crf) => ["-c:v", "libvpx-vp9", "-crf", crf, "-b:v", "0", "-row-mt", "1", "-cpu-used", "2"]],
  ];
  for (const [file, startCrf, args] of formats) {
    for (let crf = startCrf; ; crf += 3) {
      render(state, preview, out(file), args(String(crf)));
      if (fs.statSync(out(file)).size <= PREVIEW_MAX_BYTES || crf > startCrf + 12) break;
    }
  }
  ffmpeg(["-i", out("sdlc-step-1.png"), "-vf", "scale=1920:-2:flags=lanczos", "-q:v", "3", "-frames:v", "1", "-update", "1", out("smart-sdlc-poster.jpg")]);
};

const report = () => {
  console.log(`\nFiles in ${OUT}:`);
  for (const f of fs.readdirSync(OUT).filter((name) => /\.(mp4|webm|png|jpg)$/.test(name)).sort()) {
    const file = path.join(OUT, f);
    const seconds = /\.(mp4|webm)$/.test(f) ? spawnSync(ffmpegPath, ["-hide_banner", "-i", file], { encoding: "utf8" }).stderr.match(/Duration: 00:(\d+):([\d.]+)/) : null;
    const size = fs.statSync(file).size;
    const length = seconds ? `${(Number(seconds[1]) * 60 + Number(seconds[2])).toFixed(1)}s` : "";
    console.log(`  ${f.padEnd(28)} ${(size / 1024 / 1024).toFixed(2).padStart(6)} MB  ${length}`);
  }
};

const main = async () => {
  fs.mkdirSync(RAW, { recursive: true });
  const state = flags.has("--edit-only") ? (fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) : null) : await record();
  edit(state);
  report();
};

main()
  .catch((e) => {
    console.error(`\n[demo] ${e.message}`);
    process.exitCode = 1;
  })
  .finally(stopStarted);
