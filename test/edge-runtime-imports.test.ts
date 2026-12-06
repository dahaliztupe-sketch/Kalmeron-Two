import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Edge entry points must not reach Node-only modules.
 *
 * Deployment dpl_D1b5tRbCZUYBkobs8f4h4aTa6M94 failed the Vercel build with
 * "The Edge Function "api/analytics/vitals" is referencing unsupported modules:
 * node:http, node:https, node:zlib, node:stream, node:net, node:fs, node:path".
 * Cause: src/lib/security/rate-limit.ts reached firebase-admin through a
 * dynamic import, and the Edge route imports that module. Nothing in the local
 * suite noticed, because only the Vercel bundler applies the Edge module rules.
 *
 * This walks the import graph from every Edge entry point (route files that
 * declare `runtime = "edge"`, plus proxy.ts, which is middleware and also runs
 * on the Edge runtime) and fails on a Node-only import anywhere in the closure.
 */

const ROOT = process.cwd();

// Modules the Edge runtime cannot bundle. Kept to the ones that fail a build
// rather than every Node builtin, so the guard does not flag code that runs fine
// on Edge (node:buffer, node:crypto and node:async_hooks are allowed there).
const NODE_ONLY = new Set([
  "fs",
  "path",
  "http",
  "https",
  "zlib",
  "stream",
  "net",
  "tls",
  "dns",
  "os",
  "child_process",
  "worker_threads",
  "cluster",
  "dgram",
  "v8",
  "vm",
  "module",
  "readline",
  "repl",
]);

const IMPORT_PATTERNS = [
  /\bfrom\s+['"]([^'"]+)['"]/g,
  /\bimport\s+['"]([^'"]+)['"]/g,
  /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
];

function importsOf(source: string): string[] {
  const specs: string[] = [];
  for (const pattern of IMPORT_PATTERNS) {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(source)) !== null) specs.push(match[1]);
  }
  return specs;
}

function isNodeOnly(spec: string): boolean {
  if (spec.startsWith("node:")) return NODE_ONLY.has(spec.slice(5));
  if (spec.startsWith("firebase-admin")) return true;
  return NODE_ONLY.has(spec.split("/")[0]) && !spec.includes("/");
}

async function resolveLocal(fromFile: string, spec: string): Promise<string | null> {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(ROOT, spec.slice(2));
  else if (spec.startsWith("./") || spec.startsWith("../")) {
    base = path.resolve(path.dirname(fromFile), spec);
  } else return null;

  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ]) {
    try {
      const stat = await fs.stat(candidate);
      if (stat.isFile()) return candidate;
    } catch {
      // keep trying extensions
    }
  }
  return null;
}

async function walk(dir: string, out: string[] = []): Promise<string[]> {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

async function edgeEntryPoints(): Promise<string[]> {
  const entries: string[] = [];
  for (const file of await walk(path.join(ROOT, "app"))) {
    if (path.basename(file) !== "route.ts") continue;
    const source = await fs.readFile(file, "utf8");
    if (/runtime\s*=\s*['"]edge['"]/.test(source)) entries.push(file);
  }
  const proxy = path.join(ROOT, "proxy.ts");
  try {
    await fs.stat(proxy);
    entries.push(proxy);
  } catch {
    // no middleware in this repo layout
  }
  return entries;
}

function rel(file: string): string {
  return path.relative(ROOT, file).split(path.sep).join("/");
}

describe("edge runtime imports", () => {
  it("no Edge entry point reaches a Node-only module", async () => {
    const entries = await edgeEntryPoints();
    expect(entries.length).toBeGreaterThan(0);

    const offenders: string[] = [];

    for (const entry of entries) {
      const seen = new Set<string>();
      const queue: string[] = [entry];
      while (queue.length > 0) {
        const file = queue.shift() as string;
        if (seen.has(file)) continue;
        seen.add(file);

        const source = await fs.readFile(file, "utf8");
        for (const spec of importsOf(source)) {
          if (isNodeOnly(spec)) {
            offenders.push(`${rel(entry)} -> ${rel(file)} imports "${spec}"`);
            continue;
          }
          const local = await resolveLocal(file, spec);
          if (local && !seen.has(local)) queue.push(local);
        }
      }
    }

    expect(offenders).toEqual([]);
  });

  it("the rate limiter stays usable from Edge code", async () => {
    const source = await fs.readFile(
      path.join(ROOT, "src/lib/security/rate-limit.ts"),
      "utf8",
    );
    expect(importsOf(source).filter(isNodeOnly)).toEqual([]);
  });
});
