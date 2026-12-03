import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import sitemap, { PRIVATE_APP_PATHS } from "@/app/sitemap";

/**
 * A page in the sitemap is a page a signed-out visitor and a crawler reach.
 * If one of them renders inside AppShell it depends on the signed-in app
 * frame and can come out blank: that is exactly how /agents shipped empty for
 * everyone except signed-in users, while still being a real route.
 *
 * This test reads the source rather than a rendered page, so it catches the
 * mistake at the import, before a build.
 */
function pageSources(routePath: string): string[] {
  const dir = path.join("app", routePath.replace(/^\//, ""));
  const out: string[] = [];
  for (const f of ["page.tsx", "_page-client.tsx"]) {
    const p = path.join(dir, f);
    if (fs.existsSync(p)) out.push(p);
  }
  return out;
}

describe("public pages do not render inside the signed-in app shell", () => {
  const listed = sitemap()
    .map((e) => new URL(e.url).pathname)
    .filter((p) => !p.includes("[") && !PRIVATE_APP_PATHS.includes(p));

  it("has pages to check", () => {
    expect(listed.length).toBeGreaterThan(20);
  });

  it("no sitemap page imports AppShell", () => {
    const offenders: string[] = [];
    for (const route of listed) {
      for (const src of pageSources(route)) {
        if (/from\s+["']@\/components\/layout\/AppShell["']/.test(fs.readFileSync(src, "utf8"))) {
          offenders.push(src);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("every page that does use AppShell is either app-gated or admin", () => {
    const allowed = new Set([...PRIVATE_APP_PATHS, "/admin", "/inbox"]);
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
        const p = path.join(dir, d.name);
        return d.isDirectory() ? walk(p) : p.endsWith(".tsx") ? [p] : [];
      });
    const offenders = walk("app")
      .filter((p) => /from\s+["']@\/components\/layout\/AppShell["']/.test(fs.readFileSync(p, "utf8")))
      .map((p) => "/" + path.relative("app", p).split(path.sep)[0])
      // Route groups like /(dashboard) wrap the signed-in app, so they are
      // app-gated by construction.
      .filter((route) => !route.startsWith("/(dashboard)"))
      .filter((route) => ![...allowed].some((a) => route === a || route.startsWith(a + "/")));
    expect([...new Set(offenders)]).toEqual([]);
  });
});
