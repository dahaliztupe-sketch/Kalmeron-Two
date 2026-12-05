import { describe, it, expect } from "vitest";
import {
  parseValidatedPlan,
  planToMarkdown,
  extractJson,
  compactToPlan,
  ValidatedPlanSchema,
} from "@/src/lib/plan/validated-plan";

const good = {
  idea: "تطبيق لتوصيل الأدوية",
  verdict: "refine",
  verdictReason: "السوق موجود لكن التنظيم صعب.",
  swot: {
    strengths: [{ text: "حاجة حقيقية" }],
    weaknesses: [{ text: "تراخيص", basis: "needs_check" }],
    opportunities: [],
    threats: [{ text: "منافسون كبار" }],
  },
  targetCustomer: "كبار السن في القاهرة",
  competitors: [{ name: "وجهة", note: "تطبيق قائم" }],
  risks: [],
  nextSteps: [{ action: "قابل 10 صيادلة", days: 7, costEgp: 0 }],
};

describe("validated plan", () => {
  it("parses plain JSON and applies default basis", () => {
    const r = parseValidatedPlan(JSON.stringify(good));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.plan.swot.strengths[0].basis).toBe("assumption");
  });
  it("parses JSON inside code fences with surrounding prose", () => {
    const r = parseValidatedPlan("هذه النتيجة:\n```json\n" + JSON.stringify(good) + "\n```\nانتهى");
    expect(r.ok).toBe(true);
  });
  it("rejects missing fields instead of guessing", () => {
    const { nextSteps, ...bad } = good;
    void nextSteps;
    expect(parseValidatedPlan(JSON.stringify(bad)).ok).toBe(false);
  });
  it("rejects invalid verdict and empty next steps", () => {
    expect(parseValidatedPlan(JSON.stringify({ ...good, verdict: "great" })).ok).toBe(false);
    expect(parseValidatedPlan(JSON.stringify({ ...good, nextSteps: [] })).ok).toBe(false);
  });
  it("rejects text with no JSON", () => {
    expect(parseValidatedPlan("لا يوجد").ok).toBe(false);
    expect(() => extractJson("abc")).toThrow();
  });
  it("renders markdown with verdict, basis labels and disclaimer", () => {
    const r = parseValidatedPlan(JSON.stringify(good));
    if (!r.ok) throw new Error("parse failed");
    const md = planToMarkdown(r.plan);
    expect(md).toContain("## الحكم: تحسين قبل البدء");
    expect(md).toContain("يحتاج تحقق");
    expect(md).toContain("ليست دراسة سوق موثّقة");
  });
});

describe("validated plan evidence fields", () => {
  it("defaults competitor basis to needs_check and toVerify to empty", () => {
    const r = parseValidatedPlan(JSON.stringify(good));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.plan.competitors[0].basis).toBe("needs_check");
      expect(r.plan.toVerify).toEqual([]);
    }
  });
  it("renders toVerify and competitor basis in markdown", () => {
    const r = parseValidatedPlan(JSON.stringify({ ...good, toVerify: ["تأكد من ترخيص الصيدليات"] }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      const md = planToMarkdown(r.plan);
      expect(md).toContain("تحقق منها قبل أي إنفاق");
      expect(md).toContain("تأكد من ترخيص الصيدليات");
      expect(md).toContain("وجهة: تطبيق قائم (يحتاج تحقق)");
    }
  });

  it("maps a compact plan into something the full schema accepts", () => {
    // Regression: compactToPlan() left targetCustomer empty while the full
    // schema required at least one character, so every guest plan failed
    // server-side validation and /api/company/role answered 400.
    const plan = compactToPlan(
      {
        verdict: "refine",
        verdictReason: "تحتاج تحققاً من الطلب قبل البناء.",
        risks: [{ text: "لا يوجد دليل على الطلب", basis: "needs_check" }],
        toVerify: ["هل يدفع التجار مقدماً؟"],
        nextSteps: [{ action: "اعمل 20 مقابلة عميل", days: 14 }],
      },
      "فكرة",
    );
    expect(ValidatedPlanSchema.safeParse(plan).success).toBe(true);
  });
});

describe("planToMarkdown with the short guest plan", () => {
  it("leaves out sections that were not produced instead of printing 'none'", async () => {
    const { compactToPlan, planToMarkdown } = await import("@/src/lib/plan/validated-plan");
    const md = planToMarkdown(
      compactToPlan(
        {
          verdict: "refine",
          verdictReason: "reason",
          risks: [{ text: "risk", basis: "assumption" }],
          toVerify: ["check"],
          nextSteps: [{ action: "step", days: 3 }],
        },
        "idea",
      ),
    );
    expect(md).not.toContain("لا يوجد");
    expect(md).not.toContain("لم يُحدَّد");
    expect(md).not.toContain("نقاط القوة");
    expect(md).toContain("نسخة مختصرة");
    expect(md).toContain("### المخاطر");
  });
});
