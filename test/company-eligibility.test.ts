/**
 * Commercial capacity is 21, not 18.
 *
 * Article 11 of Commercial Law 17/1999: eligible at 21; at 18 only with
 * permission from the competent Egyptian court; nobody under 18 may trade in
 * Egypt even if their own nationality's law treats them as an adult. The legal
 * role used to say "assume the founder may be a minor (under 18)", which is the
 * wrong line: an 18-to-21 founder needs a court permission the old text never
 * mentioned, and the plan would read as ready to execute.
 */
import { describe, it, expect } from "vitest";
import { LEGAL_KNOWLEDGE } from "@/src/lib/company/knowledge/legal";
import { legalChecks, LEGAL_ROLE, DISCLAIMER_AR, type LegalPlan } from "@/src/lib/company/roles/legal";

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
const base: LegalPlan = {
  disclaimer: DISCLAIMER_AR,
  entityOptions: [{ type: "single_member_company", fitReason: "مؤسس واحد", basis: "assumption" }],
  steps: [step(1), step(2), step(3)],
  needsLicenceCheck: [],
  consultProfessional: "استشر محامياً أو محاسباً مرخصاً قبل التقديم.",
  handoff: [],
};

describe("commercial capacity", () => {
  it("carries Article 11 in the legal knowledge with a real source", () => {
    const item = LEGAL_KNOWLEDGE.items.find((i) => i.id === "commercial-capacity-age");
    expect(item).toBeTruthy();
    expect(item!.ruleAr).toContain("21");
    expect(item!.ruleAr).toContain("18");
    expect(item!.ruleAr).toContain("المحكمة");
    expect(item!.ruleAr).toContain("18 سنة");
    expect(item!.sourceUrl).toMatch(/^https:\/\//);
    expect(item!.status).not.toBe("verified_primary"); // an English translation; the Arabic text prevails
  });

  it("tells the role the rule and the three paths, not 'may be a minor'", () => {
    const prompt = LEGAL_ROLE.systemPrompt;
    expect(prompt).toContain("المادة 11");
    expect(prompt).toContain("21 سنة");
    expect(prompt).toContain("إذن");
    expect(prompt).toContain("الانتظار إلى 21");
    expect(prompt).toContain("شريك بالغ");
    expect(prompt).not.toContain("أقل من 18 سنة");
  });

  it("rejects a plan that never mentions eligibility", () => {
    const codes = legalChecks(base, brief).map((i) => i.code);
    expect(codes).toContain("missing_eligibility");
  });

  it("accepts the plan once eligibility is raised, whether as a step, a check or a lawyer question", () => {
    const viaCheck: LegalPlan = { ...base, needsLicenceCheck: ["تأكيد تاريخ الميلاد: الأهلية تحتاج 21 أو إذن محكمة"] };
    const viaQuestion: LegalPlan = { ...base, lawyerQuestions: ["هل أحتاج إذن محكمة قبل تسجيل الشركة؟"] };
    const viaStep: LegalPlan = { ...base, steps: [step(1), { ...step(2), title: "تأكيد الأهلية التجارية (21 أو 18 بإذن محكمة)" }, step(3)] };
    for (const plan of [viaCheck, viaQuestion, viaStep]) {
      expect(legalChecks(plan, brief).map((i) => i.code)).not.toContain("missing_eligibility");
    }
  });
});
