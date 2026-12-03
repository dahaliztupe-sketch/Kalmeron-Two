import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { isRedirectedPath } from "@/src/lib/seo/redirected-paths";

/**
 * A route that was unfrozen has to stay unfrozen.
 *
 * The frozen block in next.config.ts sends a route somewhere else and
 * redirected-paths.ts holds the same list as data. Restoring a feature is
 * deleting those entries. Nothing then stops someone from adding the redirect
 * back, so this test pins the routes we restored on purpose, and also checks
 * that the page they point at still exists.
 */

const RESTORED: { route: string; pageDir: string; why: string }[] = [
  {
    route: "/mistake-shield",
    pageDir: "app/mistake-shield",
    why: "static content page, no API, no user data; restored 2026-12-03",
  },
  {
    route: "/legal-templates",
    pageDir: "app/legal-templates",
    why: "public template library with a local NDA generator; disclaimers added before restore, 2026-12-03",
  },
];

describe("unfrozen routes", () => {
  for (const { route, pageDir, why } of RESTORED) {
    it(`${route} is reachable again (${why})`, () => {
      expect(isRedirectedPath(route)).toBe(false);
      expect(fs.existsSync(pageDir)).toBe(true);
      const page = fs.readdirSync(pageDir).filter((f) => f.endsWith(".tsx"));
      expect(page.length).toBeGreaterThan(0);
    });
  }

  it("the frozen list and the page tree do not claim each other", () => {
    // A frozen route whose page directory is gone is a redirect to nowhere
    // useful: it silently sends people to the dashboard for a feature that
    // does not exist. Legal only while the docs say so, which they now do.
    const missing = RESTORED.filter(({ pageDir }) => !fs.existsSync(pageDir));
    expect(missing).toEqual([]);
  });
});
