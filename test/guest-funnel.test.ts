import { describe, it, expect } from "vitest";
import { compactToPlan, ValidatedPlanSchema } from "@/src/lib/plan/validated-plan";
import { briefFromPlan, CompanyBriefSchema } from "@/src/lib/company/brief";

/**
 * The guest funnel's invariant: a compact plan has to survive every step
 * downstream of the model, not just the first schema. It broke twice in
 * production - once on ValidatedPlanSchema, once on CompanyBriefSchema - and
 * each time the guest saw a failed role step instead of an answer.
 */
const compact = {
  verdict: "refine" as const,
  verdictReason: "تحتاج تحققاً من الطلب قبل البناء.",
  risks: [{ text: "لا يوجد دليل على الطلب", basis: "needs_check" as const }],
  toVerify: ["هل يدفع التجار مقدماً؟"],
  nextSteps: [{ action: "اعمل 20 مقابلة عميل", days: 14 }],
};

describe("guest funnel: compact plan to company brief", () => {
  it("passes the full plan schema", () => {
    const plan = compactToPlan(compact, "فكرة");
    expect(ValidatedPlanSchema.safeParse(plan).success).toBe(true);
  });

  it("builds a brief without throwing", () => {
    const plan = compactToPlan(compact, "فكرة");
    const brief = briefFromPlan(plan, {}, {});
    expect(CompanyBriefSchema.safeParse(brief).success).toBe(true);
    expect(brief.targetCustomer).toBe("");
  });

  it("keeps the checks a role must not treat as facts", () => {
    const brief = briefFromPlan(compactToPlan(compact, "فكرة"), {}, {});
    expect(brief.openChecks.length).toBeGreaterThan(0);
  });
});
