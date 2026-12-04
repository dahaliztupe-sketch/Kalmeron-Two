import { describe, it, expect } from "vitest";
import fs from "node:fs";

/**
 * The public /status page and the cron that feeds it.
 *
 * The page read `_health/probe-summary` while the probe route only logged and
 * returned — it never wrote that document, so the page said "no measurement
 * yet" forever, however often the probe ran. The page also promised a refresh
 * "every 5 minutes" while vercel.json schedules the probe once a day.
 *
 * These tests hold the two files to the same contract.
 */

const PROBE = "app/api/cron/health-probe/route.ts";
const PAGE = "app/status/page.tsx";

describe("status page / health probe contract", () => {
  it("the probe writes the document the status page reads", () => {
    const probe = fs.readFileSync(PROBE, "utf-8");
    const page = fs.readFileSync(PAGE, "utf-8");
    expect(page).toContain("_health");
    expect(page).toContain("probe-summary");
    expect(probe).toContain("probe-summary");
    expect(probe).toMatch(/\.set\(/);
  });

  it("the probe never lets a failed summary write fail the probe itself", () => {
    const probe = fs.readFileSync(PROBE, "utf-8");
    const start = probe.indexOf("async function writeSummary");
    expect(start).toBeGreaterThan(-1);
    const body = probe.slice(start, probe.indexOf("export const GET"));
    expect(body).toContain("try {");
    expect(body).toContain("catch");
  });

  it("the page does not promise a refresh rate the schedule cannot deliver", () => {
    const page = fs.readFileSync(PAGE, "utf-8");
    const cfg = JSON.parse(fs.readFileSync("vercel.json", "utf-8")) as {
      crons?: { path: string; schedule: string }[];
    };
    const probeCron = (cfg.crons ?? []).find((c) => c.path === "/api/cron/health-probe");
    expect(probeCron, "health-probe is not scheduled").toBeTruthy();
    const [minute, hour, dom, month, dow] = probeCron!.schedule.split(/\s+/);
    const isDaily = [dom, month, dow].every((f) => f === "*");
    expect(isDaily, `health-probe schedule ${probeCron!.schedule} is not daily`).toBe(true);
    expect(minute).not.toBe("*");
    expect(hour).not.toBe("*");
    // A daily probe cannot honestly advertise minute-level freshness.
    expect(page).not.toContain("كل 5 دقائق");
  });
});

describe("status page wording", () => {
  const page = fs.readFileSync(PAGE, "utf-8");

  /**
   * Every check /api/health can return. A key missing from the label map shows
   * up on an Arabic page as raw English ("pdfWorker"), which reads unfinished.
   */
  const HEALTH_KEYS = [
    "firestore",
    "knowledgeGraph",
    "learningLoop",
    "virtualMeeting",
    "launchpad",
    "expertFactory",
    "virtualOffice",
    "whatsapp",
    "telegram",
    "email",
    "cron",
    "firebaseAdmin",
    "llmProviders",
    "pdfWorker",
    "egyptCalc",
    "llmJudge",
    "embeddingsWorker",
    "stripe",
    "fawry",
  ];

  it("has an Arabic label for every check the health route can return", () => {
    const missing = HEALTH_KEYS.filter((k) => !page.includes(`${k}: '`));
    expect(missing).toEqual([]);
  });

  it("translates the state words instead of printing the raw English", () => {
    expect(page).toContain("stateAr(String(v))");
    for (const state of ["connected", "unreachable", "not_deployed", "not_checked", "unconfigured"]) {
      expect(page).toContain(`${state}: '`);
    }
  });
});

describe("status page grouping", () => {
  const page = fs.readFileSync(PAGE, "utf-8");

  it("every health check sits in a named group, so none relies on the fallback", () => {
    const HEALTH_KEYS = [
      "firestore", "knowledgeGraph", "learningLoop", "virtualMeeting",
      "launchpad", "expertFactory", "virtualOffice", "whatsapp", "telegram",
      "email", "cron", "firebaseAdmin", "llmProviders", "pdfWorker",
      "egyptCalc", "llmJudge", "embeddingsWorker", "stripe", "fawry",
    ];
    const start = page.indexOf("const CHECK_GROUPS");
    const end = page.indexOf("function pillColor");
    const block = page.slice(start, end > start ? end : undefined);
    const missing = HEALTH_KEYS.filter((k) => !block.includes(`'${k}'`));
    expect(missing).toEqual([]);
  });

  it("keeps an escape hatch so an unknown check is shown, not hidden", () => {
    expect(page).toContain("'أخرى'");
  });
});
