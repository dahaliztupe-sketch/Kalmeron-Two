import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * Every scheduled cron must accept the header Vercel Cron actually sends
 * (`Authorization: Bearer <CRON_SECRET>`), not only the Replit convention.
 * A route that accepts one header 401s on the other schedule, silently.
 */
const SCHEDULED = [
  "app/api/cron/health-probe/route.ts",
  "app/api/cron/firestore-backup/route.ts",
  "app/api/cron/aggregate-costs/route.ts",
  "app/api/cron/reset-credits/route.ts",
  "app/api/cron/runway-alerts/route.ts",
  "app/api/cron/weekly-review/route.ts",
  "app/api/cron/restore-drill/route.ts",
];

describe("scheduled cron auth", () => {
  for (const path of SCHEDULED) {
    it(`${path} accepts the Vercel Authorization header`, () => {
      const src = readFileSync(path, "utf-8").toLowerCase();
      expect(src).toContain("authorization");
      expect(src).toContain("bearer");
    });
  }
});
