import { describe, it, expect } from "vitest";
import { saveLocalDraft, loadLocalDraft, clearLocalDraft } from "@/src/lib/plan/local-draft";
import { compactToPlan } from "@/src/lib/plan/validated-plan";

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => void map.set(k, v),
  } as Storage;
}

const plan = compactToPlan(
  {
    verdict: "refine" as const,
    verdictReason: "تحتاج تحققاً.",
    risks: [{ text: "لا دليل على الطلب", basis: "needs_check" as const }],
    toVerify: ["هل يدفع العميل؟"],
    nextSteps: [{ action: "اعمل 20 مقابلة", days: 14 }],
  },
  "فكرة",
);

describe("local draft", () => {
  it("round-trips a plan so a returning visitor keeps it", () => {
    const s = memoryStorage();
    saveLocalDraft({ plan, idea: "فكرة", industry: "تجارة" }, s, 1_000);
    const back = loadLocalDraft(s, 2_000);
    expect(back?.plan.verdict).toBe("refine");
    expect(back?.idea).toBe("فكرة");
  });

  it("drops a draft older than a week", () => {
    const s = memoryStorage();
    saveLocalDraft({ plan, idea: "فكرة", industry: "" }, s, 0);
    expect(loadLocalDraft(s, 8 * 24 * 60 * 60 * 1000)).toBeNull();
  });

  it("drops a draft that no longer matches the plan shape", () => {
    const s = memoryStorage();
    s.setItem("kalmeron:last-plan", JSON.stringify({ plan: { verdict: "nope" }, savedAt: 1_000 }));
    expect(loadLocalDraft(s, 2_000)).toBeNull();
  });

  it("clears on request and survives a missing storage", () => {
    const s = memoryStorage();
    saveLocalDraft({ plan, idea: "", industry: "" }, s, 1_000);
    clearLocalDraft(s);
    expect(loadLocalDraft(s, 2_000)).toBeNull();
    expect(() => saveLocalDraft({ plan, idea: "", industry: "" }, null, 1_000)).not.toThrow();
  });
});
