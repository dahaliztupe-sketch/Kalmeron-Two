import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Navigation integrity.
 *
 * The sidebar is how a founder finds the 40-odd modules in this product. Two
 * ways it silently rots:
 *
 *  1. An item points at a route that no longer exists, so the click lands on a
 *     404 — or, worse, on a redirect to /dashboard, which reads as "the feature
 *     is broken" rather than "it moved".
 *  2. A module exists and nothing links to it, so it is invisible product.
 *
 * Both have happened here. This test is the tripwire.
 */

const NAV_FILE = path.join("src", "lib", "navigation.ts");
const CONFIG = "next.config.ts";
const DASHBOARD = path.join("app", "(dashboard)");

async function pageRoutes(dir = "app", out: string[] = []): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "api" || e.name === "node_modules") continue;
      await pageRoutes(p, out);
    } else if (/^page\.(tsx|ts|jsx)$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

/** "/app/(dashboard)/team/page.tsx" → "/team" */
function toRoute(file: string): string {
  return (
    file
      .replace(/^app/, "")
      .replace(/\/page\.(tsx|ts|jsx)$/, "")
      .replace(/\/\((?!\))[^)]*\)/g, "") || "/"
  );
}

async function navHrefs(): Promise<string[]> {
  const src = await fs.readFile(NAV_FILE, "utf-8");
  return [...src.matchAll(/href:\s*"([^"]+)"/g)].map((m) => m[1]!);
}

async function redirectSources(): Promise<string[]> {
  const src = await fs.readFile(CONFIG, "utf-8");
  return [...src.matchAll(/source:\s*['"]([^'"]+)['"]/g)].map((m) => m[1]!);
}

/** Modules that are deliberately not in the sidebar, with the reason. */
const UNLINKED_ON_PURPOSE: Record<string, string> = {
  "/admin": "admin-only surface, reached directly and from /system-health",
  "/offline": "PWA fallback page",
};

describe("sidebar navigation", () => {
  it("links only to routes that exist", async () => {
    const pages = new Set((await pageRoutes()).map(toRoute));
    const dead: string[] = [];
    for (const href of await navHrefs()) {
      if (!pages.has(href)) dead.push(href);
    }
    expect(dead, `nav links with no page: ${dead.join(", ")}`).toEqual([]);
  });

  it("never links to a redirected route", async () => {
    // The nav resolves redirects at runtime, but an item written as a redirected
    // path means the label and the destination disagree — the user clicks
    // "مساعد التوظيف" and lands somewhere generic. Keep the source honest.
    const sources = new Set(await redirectSources());
    const redirected = (await navHrefs()).filter((h) => sources.has(h));
    expect(redirected, `nav items pointing at redirects: ${redirected.join(", ")}`).toEqual([]);
  });

  it("has no duplicate destinations", async () => {
    const hrefs = await navHrefs();
    const dupes = hrefs.filter((h, i) => hrefs.indexOf(h) !== i);
    expect(dupes, `duplicate nav destinations: ${dupes.join(", ")}`).toEqual([]);
  });

  it("leaves no dashboard module unreachable", async () => {
    // Every top-level page inside the app shell must be linked from the sidebar
    // (a subroute counts as covered by its parent), or say why not.
    const entries = await fs.readdir(DASHBOARD, { withFileTypes: true });
    const modules = entries
      .filter((e) => e.isDirectory())
      .map((e) => `/${e.name}`)
      .filter((r) => !(r in UNLINKED_ON_PURPOSE));

    const linked = new Set((await navHrefs()).map((h) => `/${h.split("/")[1]}`));
    const unreachable = modules.filter((m) => !linked.has(m));
    expect(
      unreachable,
      `dashboard modules with no sidebar entry: ${unreachable.join(", ")}`,
    ).toEqual([]);
  });
});
