import { describe, it, expect } from "vitest";
import { getEvalSummary } from "@/src/lib/eval/summary";

describe("public eval summary", () => {
  it("counts the golden dataset instead of reporting zero", async () => {
    const s = await getEvalSummary();
    // Regression: the dataset was read from disk at request time, which failed
    // in the deployed bundle, so /quality published "0 cases" and "0% success".
    expect(s.totalCases).toBeGreaterThan(0);
    expect(s.version).not.toBe("unknown");
    for (const c of s.categories) expect(c.total).toBeGreaterThan(0);
  });

  it("labels an unmeasured pass rate as a declared baseline", async () => {
    const s = await getEvalSummary();
    if (s.source === "baseline") {
      expect(s.categories.every((c) => c.source === "baseline")).toBe(true);
    }
    expect(s.overallPassRate).toBeGreaterThan(0);
    expect(s.overallPassRate).toBeLessThanOrEqual(1);
  });
});
