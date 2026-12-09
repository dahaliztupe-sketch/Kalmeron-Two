import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Cron routes vs the schedule that actually runs them.
 *
 * Production had 11 cron routes and 3 schedules, so eight jobs were dead code:
 * they looked maintained and never ran. This test keeps the two lists honest.
 * Adding a route is fine; leaving it unscheduled has to be a written decision.
 */

const CRON_DIR = "app/api/cron";

/** Routes kept off the schedule on purpose, with the reason. */
const INTENTIONALLY_UNSCHEDULED: Record<string, string> = {
  "/api/cron/weekly-planning": "feeds a feature that is still frozen",
  "/api/cron/weekly-okr": "feeds a feature that is still frozen",
  "/api/cron/consolidate-skills": "feeds a feature that is still frozen",
  "/api/cron/opportunity-alerts": "feeds a feature that is still frozen",
  "/api/cron/purge-turn-costs":
    "runs inside /api/cron/reset-credits, because Vercel's plan caps how many cron jobs a project may declare and this project already declares seven; the standalone route exists for a manual or external run",
  "/api/cron/turn-cost-day":
    "a read-only day audit, called by hand when a day of turn_costs is reconciled against the llm_call lines; it writes nothing, so scheduling it would add an eighth job to a capped plan for no gain",
  "/api/cron/sweep-chat-turns":
    "closes chat turns left open by a client that walked away; the nightly reset-credits run calls the same function, and this route exists for a manual run and for the proof, so it does not need its own schedule",
  "/api/cron/qa-token":
    "temporary proof harness (2026-12-08): mints a Firebase custom token for one configured test uid so signed-in paths can be proved without the owner's account; it must never run on a schedule, and it goes away when email sign-in ships",
  "/api/cron/wallet-migrate":
    "the one-off legacy-wallet migration the owner approved on 2026-12-08: it is a write path called by hand once the dry run has been read, so it must not run on a schedule; it is POST-only, behind the cron secret, and defaults to a dry run",
  "/api/cron/ledger-consistency":
    "checks a day of turn_costs against itself: parts against the whole, one outcome per turn, no turn open past the sweeper timeout; it is a read-only check the loop calls after a deploy, and scheduling it would add an eighth job to a capped plan for no gain",
  "/api/cron/route-timings":
    "a read-only rollup of the route_timings rows (p50 and p95 per route per day, slowest three named); the loop calls it after a deploy and it writes nothing, so scheduling it would add an eighth job to a capped plan for no gain",
  "/api/cron/turn-timing":
    "read-only: returns one turn's stage marks so the loop can read where a turn's seconds went without the runtime log; it writes nothing, so scheduling it would add an eighth job to a capped plan for no gain",
  "/api/cron/daily-brief":
    "hourly delivery needs a Vercel Pro plan; on Hobby an hourly cron fails the deployment as a configuration error, so it stays callable by hand until the owner decides",
};

function routePaths(): string[] {
  return fs
    .readdirSync(CRON_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(CRON_DIR, e.name, "route.ts")))
    .map((e) => `/api/cron/${e.name}`)
    .sort();
}

function scheduledPaths(): string[] {
  const cfg = JSON.parse(fs.readFileSync("vercel.json", "utf8")) as {
    crons?: { path: string; schedule: string }[];
  };
  return (cfg.crons ?? []).map((c) => c.path).sort();
}

describe("cron schedule", () => {
  it("every scheduled cron points at a route that exists", () => {
    const routes = new Set(routePaths());
    const orphaned = scheduledPaths().filter((p) => !routes.has(p));
    expect(orphaned).toEqual([]);
  });

  it("every cron route is either scheduled or deliberately off", () => {
    const scheduled = new Set(scheduledPaths());
    const unexplained = routePaths().filter(
      (p) => !scheduled.has(p) && !(p in INTENTIONALLY_UNSCHEDULED),
    );
    expect(unexplained).toEqual([]);
  });

  it("the deliberately-off list does not name routes that are scheduled or gone", () => {
    const scheduled = new Set(scheduledPaths());
    const routes = new Set(routePaths());
    for (const p of Object.keys(INTENTIONALLY_UNSCHEDULED)) {
      expect(scheduled.has(p), `${p} is scheduled; remove it from the off list`).toBe(false);
      expect(routes.has(p), `${p} no longer exists; remove it from the off list`).toBe(true);
    }
  });
});
