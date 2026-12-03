import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * No link in the app may point at a redirected route.
 *
 * `next.config.ts` redirects 57 paths to consolidated pages. A link to one of
 * them does not 404 — it silently takes the user somewhere else, so a card
 * labelled "العمليات" lands on the dashboard and reads as a broken feature.
 * That is exactly what had happened on the dashboard's operations hub and on
 * twenty sidebar items.
 *
 * This test scans JSX/TSX for `href="/…"` and fails if the target is in
 * `REDIRECTED_PATHS`. Server-side redirects are fine; links pointing at them are
 * not.
 */

const ROOTS = ["app", "components", "src"];
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "api"]);
const REDIRECTED_FILE = path.join("src", "lib", "seo", "redirected-paths.ts");

/** Files allowed to name a redirected path as a string (not as a link target). */
const ALLOWED = new Set([
  // The redirect table itself, and the helper that consumes it.
  REDIRECTED_FILE,
  path.join("src", "lib", "navigation.ts"),
]);

async function sourceFiles(dir: string, out: string[] = []): Promise<string[]> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      await sourceFiles(p, out);
    } else if (/\.(tsx|ts)$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

async function redirectedPaths(): Promise<Set<string>> {
  const src = await fs.readFile(REDIRECTED_FILE, "utf-8");
  return new Set(
    [...src.matchAll(/^\s*'(\/[^']+)',?$/gm)].map((m) => m[1]!).filter((p) => p.startsWith("/")),
  );
}

describe("links do not point at redirected routes", () => {
  it("every href resolves to a real page", async () => {
    const redirected = await redirectedPaths();
    expect(redirected.size).toBeGreaterThan(0);

    const files = (await Promise.all(ROOTS.map((r) => sourceFiles(r)))).flat();
    const offenders: string[] = [];

    for (const file of files) {
      if (ALLOWED.has(file)) continue;
      const text = await fs.readFile(file, "utf-8");
      for (const m of text.matchAll(/href=["'](\/[a-z0-9\-/]*)["']/g)) {
        const href = m[1]!;
        if (redirected.has(href)) offenders.push(`${file} → ${href}`);
      }
    }

    expect(offenders, `links to redirected routes:\n${offenders.join("\n")}`).toEqual([]);
  });
});
