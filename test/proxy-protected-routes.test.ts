import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Every top-level route under app/(dashboard) must appear in the proxy's
 * PROTECTED_PREFIXES, otherwise an anonymous request renders the page shell and
 * only the client-side AuthGuard redirects. This test is the tripwire for that
 * drift: adding a dashboard route without listing it here fails CI.
 */
async function dashboardTopLevelRoutes(): Promise<string[]> {
  const base = path.join(process.cwd(), "app", "(dashboard)");
  const entries = await fs.readdir(base, { withFileTypes: true });
  const out: string[] = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    if (e.name.startsWith("[")) continue;
    try {
      await fs.access(path.join(base, e.name, "page.tsx"));
      out.push(`/${e.name}`);
    } catch {
      // no page.tsx at the top level of this segment; sub-routes inherit the prefix
    }
  }
  return out;
}

describe("proxy protected routes", () => {
  it("lists every top-level dashboard route", async () => {
    const proxy = await fs.readFile(path.join(process.cwd(), "proxy.ts"), "utf-8");
    const routes = await dashboardTopLevelRoutes();
    const missing = routes.filter((r) => !proxy.includes(`'${r}'`));
    expect(missing, `add these to PROTECTED_PREFIXES in proxy.ts: ${missing.join(", ")}`).toEqual([]);
  });
});
