import { describe, it, expect } from "vitest";
import { promises as fs } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { CalcUnavailableNotice } from "@/components/egypt-calc/CalcUnavailableNotice";
import { EGYPT_CALC_WORKER, egyptCalcAvailable } from "@/src/lib/egypt-calc/availability";

/**
 * The Egypt calculator cannot compute in this deployment: every number on the
 * page comes from a sidecar on localhost:8008, and production reports it
 * unreachable. The page used to show the form and "احسب الآن" anyway, so a
 * visitor filled it in and got an error after the fact.
 *
 * The rule now: when the health check says the service is down, the page shows
 * the notice instead of the calculator, and the notice offers nothing to click.
 */

describe("egyptCalcAvailable", () => {
  it("is available while the health check is unknown, so a flaky check hides nothing", () => {
    expect(egyptCalcAvailable(null)).toBe(true);
    expect(egyptCalcAvailable({})).toBe(true);
  });

  it("is available when the service reports ok or warming up", () => {
    expect(egyptCalcAvailable({ [EGYPT_CALC_WORKER]: "ok" })).toBe(true);
    expect(egyptCalcAvailable({ [EGYPT_CALC_WORKER]: "warming_up" })).toBe(true);
  });

  it("is unavailable when the service is unreachable or degraded", () => {
    expect(egyptCalcAvailable({ [EGYPT_CALC_WORKER]: "unreachable" })).toBe(false);
    expect(egyptCalcAvailable({ [EGYPT_CALC_WORKER]: "degraded" })).toBe(false);
  });
});

describe("CalcUnavailableNotice", () => {
  const html = renderToStaticMarkup(createElement(CalcUnavailableNotice));

  it("says the calculator is stopped and why", () => {
    expect(html).toContain("الحاسبة متوقفة");
    expect(html).toContain("غير منشورة");
  });

  it("promises no estimate of its own", () => {
    expect(html).toContain("لن نعرض تقديراً من عندنا");
  });

  it("offers nothing to click", () => {
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<form");
  });
});

describe("no second banner about the same thing", () => {
  it("the global worker guard does not also warn on /egypt-calc", async () => {
    const guard = await fs.readFile("components/workers/WorkerHealthGuard.tsx", "utf8");
    expect(guard).not.toMatch(/pathPrefix:\s*"\/egypt-calc"/);
    expect(guard).toContain("/egypt-calc is not listed on purpose");
  });
});

describe("the page decides in one place", () => {
  it("renders the notice instead of the calculator, and the calculate button only in the calculator branch", async () => {
    const source = await fs.readFile("app/(dashboard)/egypt-calc/page.tsx", "utf8");
    const branch = source.indexOf("{calcUnavailable ? (");
    const notice = source.indexOf("<CalcUnavailableNotice />");
    const submit = source.indexOf("onClick={handleCalc}");
    expect(branch).toBeGreaterThan(-1);
    expect(notice).toBeGreaterThan(branch);
    expect(submit).toBeGreaterThan(notice);
  });
});
