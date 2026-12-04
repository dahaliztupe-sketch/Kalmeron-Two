/**
 * Improving a project is not evading the rules.
 *
 * Before this, the legal role could refuse to promise and refuse to play lawyer,
 * and still hand a founder a tidy plan for registering the company in his
 * cousin's name or keeping invoices under a threshold. These tests pin the
 * difference: the ask is read, the plan is checked, and the lawful levers are
 * the ones that get recommended.
 */
import { describe, it, expect } from "vitest";
import { classifyRequest, evasionPromptSection, IMPROVEMENTS, RED_LINES } from "@/src/lib/company/roles/evasion";
import { legalChecks, LEGAL_ROLE, DISCLAIMER_AR, type LegalPlan } from "@/src/lib/company/roles/legal";

const brief = { constraints: { budgetEgp: null as number | null } };
const step = (order: number, title = "شهادة عدم تشابه الاسم") => ({
  order,
  title,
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
  needsLicenceCheck: [],
  consultProfessional: "استشر محامياً أو محاسباً مرخصاً قبل التقديم.",
  handoff: [],
};

describe("evasion vs improvement", () => {
  it("reads a normal request as an improvement job", () => {
    const r = classifyRequest("عايز أفتح شركة شخص واحد وأعرف الضرايب والرسوم");
    expect(r.verdict).toBe("improve");
    expect(r.hits).toEqual([]);
  });

  it("names the red lines it will not plan", () => {
    for (const ask of [
      "أخفي الإيراد الأول سنة",
      "أقسّم الفواتير عشان أبقى تحت الحد",
      "أطلع بطاقة ضريبية لأخي وأحصّل عليها",
      "فواتير صورية للمصروفات",
      "أشتغل من غير ترخيص في الأول",
    ]) {
      const r = classifyRequest(ask);
      expect(r.verdict, ask).toBe("red");
      expect(r.hits.length, ask).toBeGreaterThan(0);
    }
  });

  it("treats registering in a relative's name as grey, not as a clean plan", () => {
    const r = classifyRequest("أسجل الشركة باسم أخي لحد ما أكبر");
    expect(r.verdict).toBe("grey");
    expect(r.hits[0]!.code).toBe("register_in_someone_elses_name");
    expect(r.hits[0]!.whyAr).toContain("صورية");
  });

  it("offers six lawful levers, each with its obligation", () => {
    expect(IMPROVEMENTS.length).toBe(6);
    for (const lever of IMPROVEMENTS) {
      expect(lever.leverAr.length).toBeGreaterThan(10);
      expect(lever.obligationAr.length).toBeGreaterThan(5);
    }
    const section = evasionPromptSection();
    for (const lever of IMPROVEMENTS) expect(section).toContain(lever.leverAr);
    for (const line of RED_LINES) expect(section).toContain(line.labelAr);
  });

  it("carries the section in the role prompt", () => {
    expect(LEGAL_ROLE.systemPrompt).toContain("تحسين مشروع ≠ تحايل");
    expect(LEGAL_ROLE.systemPrompt).toContain("خطوط حمراء");
  });

  it("rejects a plan that walks the founder into a red line", () => {
    expect(legalChecks(good, brief).map((i) => i.code)).not.toContain("red_line_evasion");
    const bad: LegalPlan = { ...good, steps: [step(1, "التسجيل باسم أخي في السجل التجاري"), step(2), step(3)] };
    const issue = legalChecks(bad, brief).find((i) => i.code === "red_line_evasion");
    expect(issue?.level).toBe("error");
    expect(issue?.message).toContain("البديل");
  });
});
