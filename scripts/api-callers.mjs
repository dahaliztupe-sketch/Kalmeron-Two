#!/usr/bin/env node
/**
 * Reports every API route with no caller inside this repository.
 *
 * Why: a route nothing calls is either (a) called from outside the repo —
 * a cron in vercel.json, a webhook from Twilio/Telegram, or a customer using an
 * API key — or (b) an unfinished feature that still costs attack surface. This
 * script separates the two so nobody has to guess, and writes the list to
 * docs/API_CALLERS.md so the doc cannot drift from the tree.
 *
 * Run: node scripts/api-callers.mjs
 */
import { readdir, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const SKIP_DIRS = new Set(["node_modules", ".git", ".next", ".vercel", "coverage", "test-results", "public"]);
const SOURCE_EXT = /\.(ts|tsx|mjs|js|json|ya?ml)$/;

async function walk(dir, out = []) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      await walk(path.join(dir, e.name), out);
    } else if (SOURCE_EXT.test(e.name)) {
      out.push(path.join(dir, e.name));
    }
  }
  return out;
}

async function routes(dir, out = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  // Next serves both route.ts and route.tsx. Only looking for .ts hid
  // app/api/og, so that route could never appear in this inventory at all.
  if (entries.some((e) => e.isFile() && (e.name === "route.ts" || e.name === "route.tsx"))) {
    out.push("/" + path.relative(path.join(ROOT, "app"), dir).split(path.sep).join("/"));
  }
  for (const e of entries) {
    if (e.isDirectory()) await routes(path.join(dir, e.name), out);
  }
  return out;
}

const files = await walk(ROOT);
const contents = new Map();
for (const f of files) contents.set(f, await readFile(f, "utf8"));

// Crons declared in vercel.json are callers even though no source file names them.
let cronPaths = new Set();
try {
  const vercel = JSON.parse(await readFile(path.join(ROOT, "vercel.json"), "utf8"));
  cronPaths = new Set((vercel.crons ?? []).map((c) => c.path));
} catch {
  /* no vercel.json */
}

/**
 * A route with dynamic segments (`/api/company/[id]/tasks`) is never written
 * literally by a caller — it is built as `/api/company/${id}/tasks`. Matching
 * the raw path therefore reported live routes as orphans. Build a pattern that
 * accepts the literal segment, a template interpolation, or a plain value.
 */
function routePattern(route) {
  const escaped = route
    .split("/")
    .map((segment) => {
      if (/^\[[^\]]+\]$/.test(segment)) return "(?:\\[[^\\]]+\\]|\\$\\{[^}]+\\}|[^/\"'`\s]+)";
      return segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");
  return new RegExp(escaped);
}

// This script names routes in its INTENTIONAL map; counting itself as a caller
// would make every route it documents look live.
const SELF = path.join(ROOT, "scripts", "api-callers.mjs");

const all = await routes(path.join(ROOT, "app", "api"));
const orphans = [];
const callersByRoute = new Map();
for (const route of all) {
  const own = path.join(ROOT, "app", route, "route.ts");
  const pattern = routePattern(route);
  const callers = [];
  for (const [file, text] of contents) {
    if (file === own || file === SELF) continue;
    if (pattern.test(text)) callers.push(path.relative(ROOT, file));
  }
  callersByRoute.set(route, callers);
  if (callers.length === 0) orphans.push({ route, cron: cronPaths.has(route) });
}

/**
 * Classify what an orphan actually is. "Nothing in the repo calls it" is three
 * different facts, and only the last one is a problem.
 */
const EXTERNAL_PREFIXES = ["/api/webhooks/", "/api/billing/fawry/", "/api/cron/"];

/**
 * Routes that are supposed to have no in-repo caller. Listing the reason here
 * is what stops the next reader from "cleaning up" a deliberate endpoint.
 */
const INTENTIONAL = {
  "/api/user/plan": "admin-only support override, called by hand with an admin token",
  "/api/org-chart": "public org metadata for external consumers",
  "/api/social-proof": "public stats endpoint for external consumers",
  "/api/notifications/send":
    "support tool: sends one push to one user, called by hand with that user's token",
  "/api/billing/status":
    "kept for the billing screen, which stays off until real prices exist (needs-human item 2)",
  "/api/billing/usage/events":
    "kept for the billing screen, which stays off until real prices exist (needs-human item 2)",
  "/api/version": "deployment identity for checking which build is live; called by hand, never by the app",
  "/api/actions/request":
    "duplicate HTTP entry to requestAction: in-repo agents call the registry in process, this stays for an external integration holding an API key",
};
function classify({ route, cron }) {
  if (INTENTIONAL[route]) return "intentional";
  if (cron) return "cron";
  if (EXTERNAL_PREFIXES.some((p) => route.startsWith(p))) return "external";
  return "orphan";
}

for (const o of orphans) o.kind = classify(o);
orphans.sort((a, b) => a.kind.localeCompare(b.kind) || a.route.localeCompare(b.route));

const lines = [
  "# API routes with no caller in this repository",
  "",
  "Generated by `node scripts/api-callers.mjs`. Do not edit by hand — re-run it.",
  "",
  `Total routes: ${all.length}. Routes nothing in the repo calls: ${orphans.length}.`,
  "",
  "A route here is not necessarily dead. It is one of:",
  "",
  "- **cron** — Vercel calls it on a schedule (`vercel.json`).",
  "- **external** — a webhook from a third party (Twilio, Telegram) or a customer using an API key. Those callers live outside this repo by definition.",
  "- **intentional** — deliberately callerless; `scripts/api-callers.mjs` records why.",
  "- **orphan** — nothing calls it anywhere. Either finish the feature or delete the route; until then it is surface with no product.",
  "",
  "| Route | Kind |",
  "| --- | --- |",
  ...orphans.map(({ route, kind }) =>
    kind === "intentional"
      ? `| \`${route}\` | intentional — ${INTENTIONAL[route]} |`
      : `| \`${route}\` | ${kind} |`,
  ),
  "",
];

await writeFile(path.join(ROOT, "docs", "API_CALLERS.md"), lines.join("\n"), "utf8");
const counts = orphans.reduce((acc, o) => ({ ...acc, [o.kind]: (acc[o.kind] ?? 0) + 1 }), {});
console.log(
  `Wrote docs/API_CALLERS.md — ${orphans.length} of ${all.length} routes have no in-repo caller ` +
    `(${Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join(", ")}).`,
);
