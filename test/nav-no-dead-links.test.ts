import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NAV_SECTIONS, FLAT_NAV } from "@/src/lib/navigation";
import { REDIRECTED_PATHS, isRedirectedPath } from "@/src/lib/seo/redirected-paths";

/**
 * The frozen-feature redirects in next.config.ts send a route to another page.
 * If the UI still links to one of those routes, the click silently lands on the
 * dashboard instead. These tests keep that from creeping back in.
 */

const SKIP_DIRS = [".next", "node_modules", ".git", "coverage", "playwright-report", "test-results"];

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(tsx?|jsx?)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe("navigation vs redirects", () => {
  it("no nav item points at a redirected route", () => {
    const dead = FLAT_NAV.filter((item) => isRedirectedPath(item.href)).map((i) => i.href);
    expect(dead).toEqual([]);
  });

  it("offers each destination once", () => {
    const hrefs = FLAT_NAV.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("keeps the sections that still have items", () => {
    expect(NAV_SECTIONS.length).toBeGreaterThan(0);
    for (const section of NAV_SECTIONS) expect(section.items.length).toBeGreaterThan(0);
  });

  it("no literal href in app/ or components/ points at a redirected route", () => {
    // Only literal string hrefs are checked; hrefs built from variables are
    // covered by the nav test above and by the filters that use isRedirectedPath.
    const files = [...walk("app"), ...walk("components"), ...walk("src")];
    const offenders: string[] = [];
    for (const file of files) {
      if (file.includes("redirected-paths") || file.endsWith("next.config.ts")) continue;
      // Files that filter their own hrefs through isRedirectedPath are covered
      // at render time: the literal stays in the data, the link never renders.
      const text = fs.readFileSync(file, "utf8");
      if (text.includes("isRedirectedPath") && text.includes(".filter(")) continue;
      for (const m of text.matchAll(/href=(?:"|\{`)(\/(?!\/)[^"`{}]*)/g)) {
        const href = m[1];
        // exact match: a child route under a redirected parent can still exist
        if (REDIRECTED_PATHS.includes(href.replace(/\/+$/, ""))) offenders.push(`${file}: ${href}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
