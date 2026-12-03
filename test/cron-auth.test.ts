import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Every route under app/api/cron is a machine endpoint with no logged-in user:
 * it does work (sends email, writes Firestore, resets credits) for whoever
 * calls it. The only thing standing between it and the open internet is
 * CRON_SECRET.
 *
 * Two failure modes this test exists to catch:
 *  1. A route that forgets the check entirely.
 *  2. A route that fails *open* when CRON_SECRET is missing — `if (!secret)
 *     return true` turns a misconfigured environment into a public endpoint.
 *
 * The list is discovered from the filesystem, not hard-coded, so a new cron
 * cannot be added without passing this test.
 */
async function cronRoutes(): Promise<string[]> {
  const base = path.join(process.cwd(), "app", "api", "cron");
  const entries = await fs.readdir(base, { withFileTypes: true });
  const out: string[] = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    out.push(path.join("app", "api", "cron", e.name, "route.ts"));
  }
  return out.sort();
}

describe("scheduled cron auth", () => {
  it("finds the cron routes", async () => {
    const routes = await cronRoutes();
    expect(routes.length).toBeGreaterThan(0);
  });

  it("every cron route checks CRON_SECRET", async () => {
    for (const route of await cronRoutes()) {
      const src = await fs.readFile(route, "utf-8");
      expect(src, `${route} does not read CRON_SECRET`).toContain("CRON_SECRET");
    }
  });

  it("every cron route fails closed when CRON_SECRET is unset", async () => {
    for (const route of await cronRoutes()) {
      const src = await fs.readFile(route, "utf-8");
      const normalised = src.replace(/\s+/g, " ");
      // The fail-open shapes seen in this repo, in any spacing/quoting.
      expect(normalised, `${route} skips auth when CRON_SECRET is missing`).not.toMatch(
        /if \(!?secret\) return true/,
      );
      expect(normalised, `${route} skips auth when CRON_SECRET is missing`).not.toMatch(
        /if \(!cronSecret\) return true/,
      );
      // A missing secret must be reported as "disabled", not silently allowed.
      expect(src, `${route} has no disabled path (503)`).toContain("503");
    }
  });

  it("every cron route rejects a bad secret with 401", async () => {
    for (const route of await cronRoutes()) {
      const src = await fs.readFile(route, "utf-8");
      expect(src, `${route} never returns 401`).toContain("401");
    }
  });

  it("every cron route accepts the Vercel Authorization header", async () => {
    // Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`; a route that
    // only reads x-cron-secret 401s on the real schedule, silently.
    for (const route of await cronRoutes()) {
      const src = (await fs.readFile(route, "utf-8")).toLowerCase();
      expect(src, `${route} does not accept a bearer token`).toContain("bearer");
    }
  });
});
