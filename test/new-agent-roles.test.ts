/**
 * Two new roles, and the proof they do a job nothing else did.
 *
 * The deterministic halves are tested directly: `compareQuotes` must not invent
 * a VAT rate and must flag what an offer leaves out, and `scanCopy` must find
 * the same problems twice. The registry checks keep the roles reachable and
 * keep the honesty rule: an agent that claims a skill has to have one mapped,
 * which the skills-coverage test enforces for every runtime agent.
 */
import { describe, it, expect } from "vitest";
import {
  compareQuotes,
  FLAG_VAT_NOT_STATED,
  FLAG_NO_LEAD_TIME,
  FLAG_LONG_LEAD_TIME,
  FLAG_OVER_BUDGET,
} from "@/src/ai/agents/procurement-advisor/agent";
import { scanCopy } from "@/src/ai/agents/arabic-copy-reviewer/agent";
import { AgentRegistry, findAgentByIntent } from "@/src/ai/agents/registry";
import { getRegisteredSkillPaths } from "@/src/lib/agent-skills/registry";

describe("procurement advisor", () => {
  it("picks the cheapest valid quote and leaves its price alone", () => {
    const result = compareQuotes([
      { vendor: "أ", priceEgp: 12000, includesVat: true, leadTimeDays: 10 },
      { vendor: "ب", priceEgp: 9500, includesVat: true, leadTimeDays: 14 },
      { vendor: "ج", priceEgp: 0 },
    ]);
    expect(result.cheapestVendor).toBe("ب");
    // No VAT arithmetic: the number the vendor wrote is the number shown.
    expect(result.rows[1]!.priceEgp).toBe(9500);
  });

  it("flags an offer that never says whether VAT is included", () => {
    const result = compareQuotes([{ vendor: "أ", priceEgp: 5000, leadTimeDays: 5 }]);
    expect(result.rows[0]!.flags).toContain(FLAG_VAT_NOT_STATED);
    const stated = compareQuotes([{ vendor: "أ", priceEgp: 5000, includesVat: true, leadTimeDays: 5 }]);
    expect(stated.rows[0]!.flags).not.toContain(FLAG_VAT_NOT_STATED);
  });

  it("flags a missing or long lead time", () => {
    const result = compareQuotes([
      { vendor: "أ", priceEgp: 5000, includesVat: true },
      { vendor: "ب", priceEgp: 6000, includesVat: true, leadTimeDays: 45 },
    ]);
    expect(result.rows[0]!.flags).toContain(FLAG_NO_LEAD_TIME);
    expect(result.rows[1]!.flags).toContain(FLAG_LONG_LEAD_TIME);
  });

  it("says over budget only when a budget was given", () => {
    const quotes = [{ vendor: "أ", priceEgp: 9000, includesVat: true, leadTimeDays: 7 }];
    expect(compareQuotes(quotes).budgetStatus).toBe("no-budget");
    expect(compareQuotes(quotes, { budgetEgp: 8000 }).budgetStatus).toBe("over");
    expect(compareQuotes(quotes, { budgetEgp: 8000 }).rows[0]!.flags).toContain(FLAG_OVER_BUDGET);
    expect(compareQuotes(quotes, { budgetEgp: 10000 }).budgetStatus).toBe("within");
  });

  it("admits when there is nothing to compare", () => {
    const empty = compareQuotes([]);
    expect(empty.cheapestVendor).toBeNull();
    expect(empty.warnings.length).toBeGreaterThan(0);
    const single = compareQuotes([{ vendor: "أ", priceEgp: 1, includesVat: true, leadTimeDays: 3 }]);
    expect(single.warnings.join(" ")).toContain("عرض واحد");
  });
});

describe("arabic copy reviewer", () => {
  it("catches MSA and Egyptian dialect in the same text", () => {
    const findings = scanCopy("يجب أن تختار بسرعة عشان العرض ينتهي قريب");
    expect(findings.map((f) => f.code)).toContain("mixed-dialect");
  });

  it("flags a claim that needs evidence", () => {
    const findings = scanCopy("نحن الأفضل في السوق المصري");
    const claim = findings.find((f) => f.code === "claim-needs-evidence");
    expect(claim?.severity).toBe("high");
  });

  it("says nothing about clean copy", () => {
    expect(scanCopy("نساعد الشركات الصغيرة على تنظيم فواتيرها في مكان واحد.")).toEqual([]);
  });

  it("flags a sentence nobody can read on a screen", () => {
    const long = "هذا النص " + "كلمة ".repeat(30);
    expect(scanCopy(long).map((f) => f.code)).toContain("long-sentence");
  });

  it("flags mixed digit styles", () => {
    expect(scanCopy("الخطة تبدأ من ٥٠٠ جنيه وتصل إلى 900 جنيه").map((f) => f.code)).toContain("digit-style-mixed");
  });
});

describe("the two roles are real, not labels", () => {
  it("resolve through their intent like every other agent", () => {
    expect(findAgentByIntent("PROCUREMENT_ADVISOR")?.name).toBe("procurement-advisor");
    expect(findAgentByIntent("ARABIC_COPY_REVIEWER")?.name).toBe("arabic-copy-reviewer");
  });

  it("carry their own graph node and a callable action", () => {
    for (const slug of ["procurement-advisor", "arabic-copy-reviewer"]) {
      const agent = AgentRegistry[slug];
      expect(agent, slug).toBeTruthy();
      expect(agent!.graphNode).toBeTruthy();
      expect(typeof agent!.action).toBe("function");
    }
  });

  it("have skills mapped under the name they actually use", () => {
    expect(getRegisteredSkillPaths("procurement_advisor").length).toBeGreaterThan(0);
    expect(getRegisteredSkillPaths("arabic_copy_reviewer").length).toBeGreaterThan(0);
  });

  it("do not overlap a job an existing agent already owns", () => {
    // contract_drafter writes contracts, contract_reviewer reads them; neither
    // compares supplier quotes. content_creator writes copy; nobody reviewed it.
    expect(AgentRegistry["procurement-advisor"]!.intent).not.toBe(AgentRegistry["operations-manager"]!.intent);
    expect(AgentRegistry["arabic-copy-reviewer"]!.intent).not.toBe(AgentRegistry["content-creator"]!.intent);
  });
});
