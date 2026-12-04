import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  COMPLIANCE_TASK_IDS,
  COMPLIANCE_TASKS,
  getComplianceTask,
  buildCompliancePrompt,
  inferComplianceTask,
} from "@/src/ai/agents/clo/compliance";
import { LEGAL_KNOWLEDGE } from "@/src/lib/company/knowledge/legal";
import { EXPERTS } from "@/src/lib/seo/experts";

/**
 * /ai-experts/compliance-officer advertises six concrete capabilities. These
 * tests pin the page to the runtime: every advertised capability maps to a
 * real compliance task, every task is grounded in reviewed knowledge or says
 * so, and the output contract keeps the drafts-for-a-lawyer framing.
 */

const CAPABILITY_COUNT = 6;

describe("compliance officer tasks", () => {
  it("has exactly the six capabilities the SEO page advertises", () => {
    expect(COMPLIANCE_TASK_IDS).toHaveLength(CAPABILITY_COUNT);
    const expert = EXPERTS.find((e) => e.slug === "compliance-officer");
    expect(expert, "the compliance-officer expert page is gone").toBeTruthy();
    expect(expert!.capabilities).toHaveLength(CAPABILITY_COUNT);
    // Every advertised capability has a task whose label matches it word for word.
    for (const task of COMPLIANCE_TASKS) {
      expect(expert!.capabilities, `page dropped: ${task.labelAr}`).toContain(task.labelAr);
    }
  });

  it("grounds every task in knowledge that exists, or says none exists", () => {
    const known = new Set(LEGAL_KNOWLEDGE.items.map((i) => i.id));
    for (const task of COMPLIANCE_TASKS) {
      for (const id of task.knowledgeIds) {
        expect(known.has(id), `${task.id} cites missing knowledge ${id}`).toBe(true);
      }
      if (task.knowledgeIds.length === 0) {
        expect(task.instructionsAr).toContain("لا يوجد مصدر");
      }
    }
  });

  it("forces basis tags and the not-legal-advice framing into every prompt", () => {
    for (const task of COMPLIANCE_TASKS) {
      const prompt = buildCompliancePrompt({ task: task.id, message: "اختبار" });
      expect(prompt).toBeTruthy();
      expect(prompt!).toContain("[من نص القانون]");
      expect(prompt!).toContain("[افتراض]");
      expect(prompt!).toContain("[يحتاج مراجعة محام أو جهة]");
      expect(prompt!).toContain("ليست استشارة قانونية");
    }
  });

  it("maps the page's example questions to the right tasks, conservatively", () => {
    // The expert page advertises these questions; each must reach its workflow.
    expect(inferComplianceTask("هل تطبيقي ممتثل للقانون 151؟")).toBe("law151-checklist");
    expect(inferComplianceTask("ابنيلي KYC flow لمنصة BNPL")).toBe("kyc-aml-draft");
    expect(inferComplianceTask("إيه اللي لازم أراجعه لو كنت بأخدم أوروبا (GDPR)؟")).toBe("gdpr-checklist");
    expect(inferComplianceTask("راجعلي Privacy Policy ضد PDPL السعودي")).toBe("pdpl-dpl-comparison");
    // Unrelated legal questions fall back to the general analysis mode.
    expect(inferComplianceTask("راجعلي عقد توريد مع مورّد صيني")).toBeNull();
    expect(inferComplianceTask("")).toBeNull();
  });

  it("rejects an unknown task instead of improvising", () => {
    expect(getComplianceTask("gdpr-certification")).toBeNull();
    expect(buildCompliancePrompt({ task: "gdpr-certification" as never, message: "x" })).toBeNull();
  });

  it("keeps every cited knowledge item reviewed and statused", () => {
    for (const item of LEGAL_KNOWLEDGE.items) {
      expect(item.reviewedOn.length).toBeGreaterThan(0);
      expect(item.status.length).toBeGreaterThan(0);
    }
  });

  it("wires the tasks into the registry input schema", () => {
    const registry = fs.readFileSync(path.join(path.resolve(__dirname, ".."), "src/ai/agents/registry.ts"), "utf8");
    for (const id of COMPLIANCE_TASK_IDS) {
      expect(registry).toContain(`'${id}'`);
    }
  });
});
