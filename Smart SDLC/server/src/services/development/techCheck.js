/*
 * Deterministic technology check: are the libraries the approved design names actually
 * dependencies of the repository? Reads package.json (Node) and requirements.txt /
 * pyproject.toml (Python) from the snapshot. Only choices that map to a package are checked;
 * runtimes and infrastructure (Node.js, Docker, Kubernetes, Jenkins, ...) are skipped.
 */
const fs = require("fs");
const path = require("path");

// Design technology name → package names that would satisfy it.
const ALIASES = {
  react: ["react"],
  reactjs: ["react"],
  vue: ["vue"],
  vuejs: ["vue"],
  angular: ["@angular/core"],
  nextjs: ["next"],
  next: ["next"],
  tailwind: ["tailwindcss"],
  tailwindcss: ["tailwindcss"],
  redux: ["redux", "@reduxjs/toolkit"],
  express: ["express"],
  expressjs: ["express"],
  nestjs: ["@nestjs/core"],
  fastify: ["fastify"],
  passport: ["passport"],
  passportjs: ["passport"],
  jwt: ["jsonwebtoken", "jose", "pyjwt"],
  jsonwebtoken: ["jsonwebtoken"],
  bcrypt: ["bcrypt", "bcryptjs"],
  sequelize: ["sequelize"],
  typeorm: ["typeorm"],
  prisma: ["prisma", "@prisma/client"],
  mongoose: ["mongoose"],
  postgresql: ["pg", "postgres", "pg-promise", "psycopg2", "psycopg2-binary", "psycopg", "asyncpg"],
  postgres: ["pg", "postgres", "pg-promise", "psycopg2", "psycopg2-binary", "psycopg", "asyncpg"],
  mysql: ["mysql", "mysql2", "pymysql", "mysqlclient"],
  mongodb: ["mongodb", "mongoose", "pymongo", "motor"],
  redis: ["redis", "ioredis", "redis-py"],
  sqlite: ["sqlite3", "better-sqlite3"],
  jest: ["jest"],
  mocha: ["mocha"],
  cypress: ["cypress"],
  playwright: ["@playwright/test", "playwright"],
  supertest: ["supertest"],
  socketio: ["socket.io"],
  axios: ["axios"],
  flask: ["flask"],
  django: ["django"],
  fastapi: ["fastapi"],
  sqlalchemy: ["sqlalchemy"],
  pytest: ["pytest"],
  celery: ["celery"],
};

const norm = (s) => String(s || "").toLowerCase().replace(/\.js\b/g, "js").replace(/[^a-z0-9@/]/g, "");

/** All dependency names declared in the repository. */
const readDependencies = (root) => {
  const deps = new Set();
  const sources = [];
  const pkgPath = path.join(root, "package.json");
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      for (const key of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
        Object.keys(pkg[key] || {}).forEach((d) => deps.add(d.toLowerCase()));
      }
      sources.push("package.json");
    } catch {
      /* unreadable package.json: treat as no Node dependencies */
    }
  }
  const reqPath = path.join(root, "requirements.txt");
  if (fs.existsSync(reqPath)) {
    fs.readFileSync(reqPath, "utf8")
      .split(/\r?\n/)
      .map((l) => l.replace(/#.*/, "").trim().split(/[=<>!~;\[\s]/)[0].toLowerCase())
      .filter(Boolean)
      .forEach((d) => deps.add(d));
    sources.push("requirements.txt");
  }
  const pyproject = path.join(root, "pyproject.toml");
  if (fs.existsSync(pyproject)) {
    const text = fs.readFileSync(pyproject, "utf8");
    (text.match(/^\s*"?([A-Za-z0-9_.-]+)\s*[=<>~"]/gm) || []).forEach((m) => deps.add(m.replace(/[\s"=<>~]/g, "").toLowerCase()));
    sources.push("pyproject.toml");
  }
  return { deps, sources };
};

/** Words in a design choice like "Node.js with Passport.js" → candidate keys ["node","nodejs","passport","passportjs"]. */
const candidateKeys = (name) => {
  const words = String(name).split(/[\s,/+()]+|\bwith\b|\band\b/i).filter(Boolean);
  return [...new Set([norm(name), ...words.map(norm)])].filter((k) => k && ALIASES[k]);
};

/**
 * @param {object} design approved design (techStack, database, architecture.components)
 * @param {string} root snapshot folder
 * @returns design checks with kind "technology", verified: true
 */
const checkTechnologies = (design, root) => {
  const { deps, sources } = readDependencies(root);
  if (!sources.length) return [];

  const named = [];
  (design?.techStack?.layers || []).forEach((l) => l.choices.forEach((c) => named.push(c.name)));
  if (design?.database?.engine) named.push(design.database.engine);
  (design?.architecture?.components || []).forEach((c) => c.technology && named.push(c.technology));

  const seen = new Set();
  const checks = [];
  for (const name of named) {
    for (const key of candidateKeys(name)) {
      if (seen.has(key.replace(/js$/, ""))) continue;
      seen.add(key.replace(/js$/, ""));
      const wanted = ALIASES[key];
      const found = wanted.filter((p) => deps.has(p));
      const label = name.length > 30 || candidateKeys(name).length > 1 ? key.replace(/js$/, ".js").replace(/^./, (c) => c.toUpperCase()) : name;
      checks.push({
        element: label,
        kind: "technology",
        status: found.length ? "matches" : "missing",
        detail: found.length
          ? `Declared in ${sources.join(" / ")} (${found.join(", ")}).`
          : `The design specifies ${label}, but no matching dependency (${wanted.slice(0, 3).join(", ")}) is declared in ${sources.join(" / ")}.`,
        files: sources,
        verified: true,
      });
    }
  }
  return checks;
};

module.exports = { checkTechnologies, readDependencies, candidateKeys };
