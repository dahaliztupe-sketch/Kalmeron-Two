import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Every API path the app calls must have a route file.
 *
 * Three routes were deleted recently because nothing called them. The reverse
 * mistake is silent: delete a route that a page still fetches, and the page
 * breaks at runtime with a 404 that no type check, lint rule or build catches,
 * because the path is only ever a string. This walks the app tree both ways.
 */

const ROOTS = ["app", "components", "src"];
const SCAN_EXT = new Set([".ts", ".tsx"]);
const REF_PATTERNS = [
  /["'`](\/api\/[a-zA-Z0-9/_.-]*)["'`]/g,
  /fetch\(\s*["'`](\/api\/[a-zA-Z0-9/_.-]*)["'`]/g,
];

async function walk(dir: string, out: string[] = []): Promise<string[]> {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, out);
    else if (SCAN_EXT.has(path.extname(entry.name))) out.push(full);
  }
  return out;
}

function segments(value: string): string[] {
  return value.split("/").filter(Boolean);
}

async function apiRoutes(): Promise<Set<string>> {
  const routes = new Set<string>();
  for (const file of await walk("app/api")) {
    if (!/^route\.(ts|tsx|js)$/.test(path.basename(file))) continue;
    const route = "/" + path.relative("app", path.dirname(file)).split(path.sep).join("/");
    routes.add(route.replace(/\/\([^)]*\)/g, ""));
  }
  return routes;
}

function hasRoute(ref: string, routes: Set<string>): boolean {
  if (routes.has(ref)) return true;
  const want = segments(ref);
  for (const route of routes) {
    const have = segments(route);
    if (have.length !== want.length) continue;
    if (have.every((seg, i) => seg.startsWith("[") || seg === want[i])) return true;
  }
  return false;
}

describe("api references", () => {
  it("every api path referenced in code has a route", async () => {
    const routes = await apiRoutes();
    const missing: string[] = [];

    for (const root of ROOTS) {
      for (const file of await walk(root)) {
        const text = await fs.readFile(file, "utf-8");
        const seen = new Set<string>();
        for (const pattern of REF_PATTERNS) {
          for (const match of text.matchAll(pattern)) {
            const ref = match[1].replace(/\/+$/, "");
            if (ref === "/api" || seen.has(ref)) continue;
            seen.add(ref);
            if (!hasRoute(ref, routes)) missing.push(`${file}: ${ref}`);
          }
        }
      }
    }

    expect(missing, `\n${missing.join("\n")}\n`).toEqual([]);
  });

  it("finds the route tree at all", async () => {
    const routes = await apiRoutes();
    expect(routes.size).toBeGreaterThan(100);
    expect(routes.has("/api/health")).toBe(true);
  });
});
