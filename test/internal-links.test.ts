import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";
import { isRedirectedPath, redirectTarget } from "@/src/lib/seo/redirected-paths";

/**
 * Every internal link must land on a page that exists.
 *
 * Five dashboard cards once pointed at frozen routes that redirect back to
 * /dashboard: a founder clicked "دفتر القرارات" or "المدرج المالي" and ended up
 * on the page they started from. Nothing failed. This walks the real app tree
 * and checks each href literal against it, following redirects that have a live
 * destination and rejecting links that bounce back to /dashboard.
 */

const ROOTS = ["app", "components", "src"];
const SCAN_EXT = new Set([".ts", ".tsx"]);
const HREF_PATTERNS = [
  /href=["'](\/[^"'`$\s]*)["']/g,
  /href:\s*["'](\/[^"'`$\s]*)["']/g,
  /(?:router\.push|redirect|replace)\(\s*["'](\/[^"'`$\s]*)["']/g,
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

async function pageRoutes(): Promise<Set<string>> {
  const routes = new Set<string>();
  for (const file of await walk("app")) {
    if (!/^page\.(tsx|ts|jsx|js)$/.test(path.basename(file))) continue;
    const dir = path.dirname(file);
    let route = "/" + path.relative("app", dir).split(path.sep).join("/");
    route = route.replace(/\/\([^)]*\)/g, "");
    routes.add(route === "/." ? "/" : route);
  }
  return routes;
}

function matchesRoute(href: string, routes: Set<string>): boolean {
  if (routes.has(href)) return true;
  const want = href.split("/").filter(Boolean);
  for (const route of routes) {
    const have = route.split("/").filter(Boolean);
    if (have.length !== want.length) continue;
    if (have.every((seg, i) => seg.startsWith("[") || seg === want[i])) return true;
  }
  return false;
}

describe("internal links", () => {
  it("every internal href reaches a real page", async () => {
    const routes = await pageRoutes();
    const broken: string[] = [];

    for (const root of ROOTS) {
      for (const file of await walk(root)) {
        const text = await fs.readFile(file, "utf-8");
        const seen = new Set<string>();
        for (const pattern of HREF_PATTERNS) {
          for (const match of text.matchAll(pattern)) {
            const raw = match[1].split("?")[0].split("#")[0].replace(/\/+$/, "") || "/";
            if (seen.has(raw)) continue;
            seen.add(raw);
            if (raw.startsWith("/api") || raw.startsWith("/_next") || raw === "/") continue;

            const target = isRedirectedPath(raw) ? redirectTarget(raw) : raw;
            if (!target) {
              broken.push(`${file}: ${raw} is a frozen route with no live page`);
              continue;
            }
            if (!matchesRoute(target, routes)) {
              broken.push(`${file}: ${raw} -> ${target} has no page`);
            }
          }
        }
      }
    }

    expect(broken, `\n${broken.join("\n")}\n`).toEqual([]);
  });
});
