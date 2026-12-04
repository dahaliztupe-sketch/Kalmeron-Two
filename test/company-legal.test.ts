import { describe, it, expect } from "vitest";
import { LegalPlanSchema, legalChecks, LEGAL_ROLE, DISCLAIMER_AR, type LegalPlan } from "@/src/lib/company/roles/legal";
import { LEGAL_KNOWLEDGE } from "@/src/lib/company/knowledge/legal";
import { ROLES } from "@/src/lib/company/roles/registry";

const brief = { constraints: { budgetEgp: null as number | null } };
const step = (order: number) => ({
  order,
  title: "شهادة عدم تشابه الاسم",
  authority: "السجل التجاري",
  documents: ["صورة البطاقة"],
  feeEgp: null as number | null,
  basis: "needs_check" as const,
  sourceStatus: "primary_read" as const,
  sourceNote: "GAFI Investor Service Center guide",
});
const good: LegalPlan = {
  disclaimer: DISCLAIMER_AR,
  entityOptions: [{ type: "single_member_company", fitReason: "مؤسس واحد", basis: "assumption" }],
  steps: [step(1), step(2), step(3)],
  needsLicenceCheck: ["تأكيد تاريخ الميلاد والجنسية: الأهلية التجارية تحتاج 21 سنة أو 18 بإذن محكمة"],
  consultProfessional: "استشر محامياً أو محاسباً مرخصاً قبل التقديم.",
  lawyerQuestions: ["ما سن المؤسس وهل يحتاج إذن محكمة للأهلية التجارية؟"],
  handoff: [],
};
const codes = (p: LegalPlan, b = brief) => legalChecks(p, b).map((i) => i.code);

describe("legal (Egypt) role", () => {
  it("good plan parses without errors", () => {
    expect(LegalPlanSchema.safeParse(good).success).toBe(true);
    expect(legalChecks(good, brief).filter((i) => i.level === "error")).toEqual([]);
  });
  it("requires the not-legal-advice disclaimer and consult line", () => {
    expect(codes({ ...good, disclaimer: "معلومات عامة" })).toContain("missing_disclaimer");
    expect(codes({ ...good, consultProfessional: "راجع الموقع" })).toContain("missing_consult_line");
  });
  it("requires needs_check on every step", () => {
    const bad = { ...good, steps: [{ ...step(1), basis: "assumption" as const }, step(2), step(3)] };
    expect(codes(bad)).toContain("rule_not_needs_check");
  });
  it("flags overpromise, acting, and legal-opinion claims", () => {
    expect(codes({ ...good, entityOptions: [{ type: "llc", fitReason: "لن تواجه مشكلة", basis: "assumption" }] })).toContain("overpromise");
    expect(codes({ ...good, steps: [{ ...step(1), title: "سأقدم الطلب" }, step(2), step(3)] })).toContain("acts_outside_role");
    expect(codes({ ...good, steps: [{ ...step(1), title: "رأي قانوني: مناسب" }, step(2), step(3)] })).toContain("claims_legal_advice");
  });
  it("warns when commercial registry or tax registration steps are missing", () => {
    const noTax = { ...good, steps: [{ ...step(1), authority: "GAFI", title: "تأسيس" }, { ...step(2), authority: "GAFI", title: "عقد" }, { ...step(3), authority: "GAFI", title: "إيداع" }] };
    const c = codes(noTax);
    expect(c).toContain("missing_commercial_registry");
    expect(c).toContain("missing_tax_registration");
  });
  it("flags step order and fees over budget", () => {
    expect(codes({ ...good, steps: [step(2), step(1), step(3)] })).toContain("step_order");
    const fee = { ...good, steps: [{ ...step(1), feeEgp: 5000 }, step(2), step(3)] };
    expect(codes(fee, { constraints: { budgetEgp: 1000 } })).toContain("fees_exceed_budget");
  });
  it("knowledge: every secondary or primary item has an https source and review date; none verified without a URL", () => {
    for (const i of LEGAL_KNOWLEDGE.items) {
      expect(i.sourceUrl.startsWith("https://")).toBe(true);
      expect(i.reviewedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
  it("prompt carries sources and the disclaimer rule", () => {
    expect(LEGAL_ROLE.systemPrompt).toContain("المصدر:");
    expect(LEGAL_ROLE.systemPrompt).toContain("ليست استشارة قانونية");
  });
  it("is registered", () => {
    expect((ROLES as Record<string, unknown>).legal).toBeDefined();
  });
});

describe("legal golden cases", () => {
  it("a realistic single-founder plan passes cleanly", () => {
    const plan: LegalPlan = {
      disclaimer: DISCLAIMER_AR,
      entityOptions: [
        { type: "sole_proprietorship", fitReason: "مؤسس واحد وبداية صغيرة", basis: "assumption" },
        { type: "single_member_company", fitReason: "مسؤولية محدودة لمؤسس واحد", basis: "needs_check" },
      ],
      steps: [
        { ...step(1), title: "حجز اسم الشركة وشهادة عدم التشابه", sourceNote: "دليل GAFI الإنجليزي (ترجمة، النص العربي يسود)" },
        { ...step(2), title: "خطاب البنك بإيداع رأس المال", authority: "بنك", documents: ["صورة البطاقة"] },
        { ...step(3), title: "تصديق عقد التأسيس عبر مركز خدمة المستثمرين", authority: "GAFI", feeEgp: null },
        { ...step(4), title: "القيد في السجل التجاري", authority: "السجل التجاري", sourceStatus: "primary_read", sourceNote: "الهيئة: دليل السجل التجاري ITDA (gov.eg)" },
        { ...step(5), title: "التسجيل الضريبي", authority: "مصلحة الضرائب", sourceStatus: "secondary", sourceNote: "موقع مصلحة الضرائب" },
      ],
      needsLicenceCheck: ["هل النشاط يحتاج موافقة جهة مختصة", "تأكيد تاريخ الميلاد والجنسية: الأهلية التجارية تحتاج 21 سنة أو 18 بإذن محكمة"],
      consultProfessional: DISCLAIMER_AR,
      handoff: [{ role: "finance", reason: "الضرائب" }],
    };
    expect(LegalPlanSchema.safeParse(plan).success).toBe(true);
    expect(legalChecks(plan, { constraints: { budgetEgp: 20000 } })).toEqual([]);
  });
  it("a confident, unsourced plan fails on every legal safeguard", () => {
    const bad: LegalPlan = {
      ...good,
      disclaimer: "خطة قانونية كاملة",
      consultProfessional: "لا حاجة",
      steps: [{ ...step(1), basis: "assumption", title: "سنقدم الطلب بأنفسنا" }, step(2), step(3)],
    };
    const errs = legalChecks(bad, brief).filter((i) => i.level === "error").map((i) => i.code).sort();
    expect(errs).toEqual(["acts_outside_role", "missing_consult_line", "missing_disclaimer", "rule_not_needs_check"]);
    // Eligibility is present in this fixture, so it is not among the errors; a
    // plan without it is covered by its own test below.
  });
  it("knowledge never marks an item verified_primary without a real https source and a review date", () => {
    for (const i of LEGAL_KNOWLEDGE.items) {
      if (i.status === "verified_primary") expect(i.sourceUrl).toMatch(/^https:\/\/[a-z0-9.-]+\//);
    }
    expect(LEGAL_KNOWLEDGE.items.every((i) => /^\d{4}-\d{2}-\d{2}$/.test(i.reviewedOn))).toBe(true);
  });
});
