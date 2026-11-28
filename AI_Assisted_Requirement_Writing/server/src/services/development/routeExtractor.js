/*
 * Deterministic Express route extraction and design-endpoint comparison.
 *
 * The AI code map can claim an endpoint exists when it doesn't. For Express apps we can read
 * the routes straight from the source: `app.use("/prefix", routerVar)` mounts + `router.get("/x")`
 * definitions, joined into full paths, then compared exactly with the approved design.
 * Each route also records whether authentication middleware protects it (on the route itself,
 * via `router.use(auth)` earlier in its file, or on a mount above it).
 * Handles the common patterns; dynamic paths built at runtime are counted as unresolved.
 */
const path = require("path");

const METHODS = "get|post|put|patch|delete";
const ROUTE_DEF = new RegExp(`\\b([A-Za-z_$][\\w$]*)\\.(${METHODS})\\(\\s*(["'\`])([^"'\`]*)\\3`, "g");
const USE_MOUNT = /\b([A-Za-z_$][\w$]*)\.use\(\s*(["'`])([^"'`]*)\2\s*,\s*(?:[\w$.()]+\s*,\s*)*(require\(\s*(["'`])([^"'`]+)\5\s*\)|[A-Za-z_$][\w$]*)\s*\)/g;
const REQUIRE_VAR = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\(\s*(["'`])([^"'`]+)\2\s*\)/g;
const IMPORT_VAR = /\bimport\s+([A-Za-z_$][\w$]*)\s+from\s+(["'`])([^"'`]+)\2/g;

// Names commonly used for authentication middleware.
const AUTH_NAMES =
  "requireAuth\\w*|require[A-Z]\\w*Auth\\w*|authenticate\\w*|isAuthenticated|ensureAuth\\w*|ensureLoggedIn|" +
  "verifyToken|verifyJwt|checkAuth|authMiddleware|protect|isLoggedIn|passport\\.authenticate|jwtAuth|auth|" +
  // Authorisation middleware also implies an authenticated caller.
  "require(?:Admin|Role|Roles|User|Login|Session|Permission|Permissions|Scope)\\w*|isAdmin|authorize\\w*|ensureAdmin|checkRoles?|hasRole|adminOnly|verifyAdmin";
const AUTH_RE = new RegExp(`\\b(${AUTH_NAMES})\\b`);
const USE_AUTH_ALL = new RegExp(`\\b[A-Za-z_$][\\w$]*\\.use\\(\\s*(${AUTH_NAMES})\\b`, "g");

const lineOf = (text, index) => text.slice(0, index).split("\n").length;

/** Text of the call that starts at `index`, from its "(" to the matching ")". */
const callText = (src, index) => {
  const open = src.indexOf("(", index);
  if (open < 0) return "";
  let depth = 0;
  for (let i = open; i < src.length && i < open + 2000; i++) {
    if (src[i] === "(") depth += 1;
    else if (src[i] === ")") {
      depth -= 1;
      if (depth === 0) return src.slice(open, i + 1);
    }
  }
  return src.slice(open, open + 300);
};

/** Arguments after the first (path) argument. */
const afterPathArg = (call) => call.replace(/^\(\s*(["'`])[^"'`]*\1/, "");

const joinPath = (prefix, p) => {
  const joined = `/${[prefix, p].join("/")}`.replace(/\/+/g, "/");
  return joined.length > 1 ? joined.replace(/\/$/, "") : joined;
};

/** Normalise for comparison: lower-case, every path parameter becomes ":param". */
const normalizePath = (p) =>
  joinPath("", String(p || ""))
    .toLowerCase()
    .replace(/\/:[^/]+/g, "/:param")
    .replace(/\/\{[^/]+\}/g, "/:param");

/** Resolve a relative require/import specifier to a repository file path, if it is one of ours. */
const resolveModule = (fromFile, spec, known) => {
  if (!spec.startsWith(".")) return null;
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec));
  for (const candidate of [base, `${base}.js`, `${base}.ts`, `${base}.mjs`, `${base}.cjs`, `${base}/index.js`, `${base}/index.ts`]) {
    if (known.has(candidate)) return candidate;
  }
  return null;
};

/**
 * @param {{path: string, rows: [number, string][]}[]} files  source files
 * @returns {{ routes: {method, path, file, line, auth}[], unresolved: number }}
 */
const extractRoutes = (files) => {
  const js = files.filter((f) => /\.(m|c)?[jt]sx?$/.test(f.path));
  const known = new Set(js.map((f) => f.path));
  const text = new Map(js.map((f) => [f.path, f.rows.map(([, t]) => t).join("\n")]));

  const mounts = new Map(); // routerFile -> [{ prefix, parent, auth }]
  const fileAuthFrom = new Map(); // file -> first line of router.use(auth)

  for (const [file, src] of text) {
    const vars = new Map();
    for (const re of [REQUIRE_VAR, IMPORT_VAR]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(src))) {
        const target = resolveModule(file, m[3], known);
        if (target) vars.set(m[1], target);
      }
    }
    USE_MOUNT.lastIndex = 0;
    let m;
    while ((m = USE_MOUNT.exec(src))) {
      const target = m[6] ? resolveModule(file, m[6], known) : vars.get(m[4]);
      if (!target) continue;
      if (!mounts.has(target)) mounts.set(target, []);
      mounts.get(target).push({ prefix: m[3], parent: file, auth: AUTH_RE.test(afterPathArg(callText(src, m.index))) });
    }
    USE_AUTH_ALL.lastIndex = 0;
    while ((m = USE_AUTH_ALL.exec(src))) {
      const line = lineOf(src, m.index);
      if (!fileAuthFrom.has(file) || line < fileAuthFrom.get(file)) fileAuthFrom.set(file, line);
    }
  }

  const prefixes = (file, seen = new Set()) => {
    if (seen.has(file)) return [];
    seen.add(file);
    const list = mounts.get(file);
    if (!list) return [{ prefix: "", auth: false }];
    return list.flatMap(({ prefix, parent, auth }) =>
      prefixes(parent, new Set(seen)).map((pp) => ({ prefix: joinPath(pp.prefix, prefix), auth: auth || pp.auth }))
    );
  };

  const routes = [];
  let unresolved = 0;
  for (const [file, src] of text) {
    ROUTE_DEF.lastIndex = 0;
    let m;
    while ((m = ROUTE_DEF.exec(src))) {
      const [, , method, , p] = m;
      if (p.includes("${")) {
        unresolved += 1;
        continue;
      }
      if (!p.startsWith("/") && p !== "") continue; // e.g. axios.get("http..."), map.get("key")
      const line = lineOf(src, m.index);
      const routeAuth =
        AUTH_RE.test(afterPathArg(callText(src, m.index))) || (fileAuthFrom.has(file) && fileAuthFrom.get(file) < line);
      for (const pp of prefixes(file)) {
        routes.push({ method: method.toUpperCase(), path: joinPath(pp.prefix, p), file, line, auth: routeAuth || pp.auth });
      }
    }
  }
  const unique = new Map(routes.map((r) => [`${r.method} ${normalizePath(r.path)}`, r]));
  return { routes: [...unique.values()], unresolved };
};

/**
 * Compare implemented routes with the design's endpoints.
 * @returns design checks: matches / missing for every designed endpoint, deviates for undesigned routes.
 */
const compareEndpoints = (designEndpoints, routes) => {
  const implemented = new Map(routes.map((r) => [`${r.method} ${normalizePath(r.path)}`, r]));
  const designedKeys = new Set();
  const checks = (designEndpoints || []).map((e) => {
    const key = `${String(e.method).toUpperCase()} ${normalizePath(e.path)}`;
    designedKeys.add(key);
    const hit = implemented.get(key);
    if (hit) {
      const unprotected = e.auth && !hit.auth;
      return {
        element: `${e.method} ${e.path}`,
        kind: "endpoint",
        status: unprotected ? "deviates" : "matches",
        detail: unprotected
          ? `Implemented in ${hit.file}:${hit.line}, but the design requires authentication and no auth middleware protects it.`
          : `Implemented in ${hit.file}:${hit.line}.`,
        files: [hit.file],
        verified: true,
      };
    }
    const samePath = routes.filter((r) => normalizePath(r.path) === normalizePath(e.path));
    return {
      element: `${e.method} ${e.path}`,
      kind: "endpoint",
      status: "missing",
      detail: samePath.length
        ? `Path exists only as ${samePath.map((r) => r.method).join(", ")}, not ${e.method}.`
        : "No route with this method and path exists in the code.",
      files: samePath.map((r) => r.file),
      verified: true,
    };
  });
  routes
    .filter((r) => !designedKeys.has(`${r.method} ${normalizePath(r.path)}`))
    .filter((r) => !/^\/(health|healthz|status|ping)$/i.test(r.path))
    .forEach((r) =>
      checks.push({
        element: `${r.method} ${r.path}`,
        kind: "endpoint",
        status: "deviates",
        detail: `Implemented (${r.file}:${r.line}) but not part of the approved design.`,
        files: [r.file],
        verified: true,
      })
    );
  return checks;
};

module.exports = { extractRoutes, compareEndpoints, normalizePath };
