import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Every public page is either in the sitemap or deliberately left out.
 *
 * Fifteen public pages returned 200 on 2026-12-03 and were in no sitemap at
 * all — /agents, /about, /validate among them. Nothing failed, because nobody
 * had written down which routes are meant to be crawled. This test writes it
 * down: a new public page fails CI until someone either lists it in the
 * sitemap or adds it below with a reason.
 */
const APP = "app";
const SITEMAP = path.join("app", "sitemap.ts");

/** Routes that are public but must not be indexed, each with the reason. */
const NOT_FOR_SEARCH: Record<string, string> = {
  "/admin": "internal operations console",
  "/offline": "service-worker fallback page",
  "/status": "operational readout, no content of its own",
  "/legal-templates": "reachable but unreviewed by a person; not promoted",
  "/mistake-shield": "reachable but unreviewed by a person; not promoted",
  "/onboarding": "behind sign-in in production",
  "/inbox": "behind sign-in in production",
  "/billing/portal": "behind sign-in in production",
};

const SKIP_PREFIXES = ["/api", "/auth", "/admin", "/_next"];

async function publicRoutes(): Promise<string[]> {
  const found: string[] = [];

  async function walk(dir: string) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "(dashboard)" || entry.name === "api") continue;
        await walk(full);
        continue;
      }
      if (entry.name !== "page.tsx") continue;
      const route = "/" + path.relative(APP, dir).split(path.sep).join("/");
      const clean = route
        .replace(/\/\([^)]+\)/g, "")
        .replace(/\/\[[^\]]+\]/g, "")
        .replace(/\/+/g, "/")
        .replace(/\/$/, "");
      if (clean === "") continue; // the homepage
      if (clean.includes("[")) continue; // dynamic routes are generated in the sitemap
      if (SKIP_PREFIXES.some((p) => clean === p || clean.startsWith(p + "/"))) continue;
      found.push(clean);
    }
  }

  await walk(APP);
  return [...new Set(found)].sort();
}

describe("sitemap coverage", () => {
  it("finds the public routes at all", async () => {
    // Guards against the check below passing because the walk found nothing.
    expect((await publicRoutes()).length).toBeGreaterThan(20);
  });

  it("lists every public page, or explains why not", async () => {
    const source = await fs.readFile(SITEMAP, "utf-8");
    const missing: string[] = [];
    for (const route of await publicRoutes()) {
      if (route in NOT_FOR_SEARCH) continue;
      if (source.includes("${siteUrl}" + route)) continue;
      missing.push(route);
    }
    expect(missing, `public pages in no sitemap: ${missing.join(", ")}`).toEqual([]);
  });

  it("keeps the exclusions out of the sitemap", async () => {
    const source = await fs.readFile(SITEMAP, "utf-8");
    const leaked = Object.keys(NOT_FOR_SEARCH).filter((route) => source.includes("${siteUrl}" + route));
    expect(leaked, `excluded routes that are in the sitemap: ${leaked.join(", ")}`).toEqual([]);
  });
});
