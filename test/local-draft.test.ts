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
    saveLocalDraft({ plan, idea: "فكرة", industry: "تجارة", uid: null }, s, 1_000);
    const back = loadLocalDraft({ storage: s, now: 2_000, uid: null });
    expect(back?.plan.verdict).toBe("refine");
    expect(back?.idea).toBe("فكرة");
  });

  it("drops a draft older than a week", () => {
    const s = memoryStorage();
    saveLocalDraft({ plan, idea: "فكرة", industry: "", uid: null }, s, 0);
    expect(loadLocalDraft({ storage: s, now: 8 * 24 * 60 * 60 * 1000, uid: null })).toBeNull();
  });

  it("drops a draft that no longer matches the plan shape", () => {
    const s = memoryStorage();
    s.setItem("kalmeron:last-plan", JSON.stringify({ plan: { verdict: "nope" }, savedAt: 1_000 }));
    expect(loadLocalDraft({ storage: s, now: 2_000, uid: null })).toBeNull();
  });

  it("clears on request and survives a missing storage", () => {
    const s = memoryStorage();
    saveLocalDraft({ plan, idea: "", industry: "", uid: null }, s, 1_000);
    clearLocalDraft(s);
    expect(loadLocalDraft({ storage: s, now: 2_000, uid: null })).toBeNull();
    expect(() => saveLocalDraft({ plan, idea: "", industry: "", uid: null }, null, 1_000)).not.toThrow();
  });

  it("gives a signed-in account its own draft back after sign-in", () => {
    const s = memoryStorage();
    saveLocalDraft({ plan, idea: "فكرة", industry: "", uid: "acct-1" }, s, 1_000);
    expect(loadLocalDraft({ storage: s, now: 2_000, uid: "acct-1" })?.idea).toBe("فكرة");
  });

  it("never shows one person's draft to another in a shared browser", () => {
    const s = memoryStorage();
    saveLocalDraft({ plan, idea: "فكرة", industry: "", uid: "acct-1" }, s, 1_000);
    // Another account, and a signed-out visitor, both come back empty.
    expect(loadLocalDraft({ storage: s, now: 2_000, uid: "acct-2" })).toBeNull();
    expect(loadLocalDraft({ storage: s, now: 2_000, uid: null })).toBeNull();
    // ...and the owner's draft is still there, not deleted by the other lookups.
    expect(loadLocalDraft({ storage: s, now: 2_000, uid: "acct-1" })?.idea).toBe("فكرة");
  });

  it("treats a draft written before ownership was recorded as a guest's", () => {
    const s = memoryStorage();
    saveLocalDraft({ plan, idea: "قديمة", industry: "", uid: null }, s, 1_000);
    const raw = JSON.parse(s.getItem("kalmeron:last-plan") as string);
    delete raw.uid;
    s.setItem("kalmeron:last-plan", JSON.stringify(raw));
    expect(loadLocalDraft({ storage: s, now: 2_000, uid: null })?.idea).toBe("قديمة");
    expect(loadLocalDraft({ storage: s, now: 2_000, uid: "acct-1" })).toBeNull();
  });
});
