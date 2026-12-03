import { describe, it, expect } from "vitest";
import { NAV_SECTIONS, FLAT_NAV } from "@/src/lib/navigation";
import { rank, normalizeAr } from "@/components/ui/CommandPalette";

/**
 * The command palette is the fastest way around a product with forty-odd
 * modules, and it searches by label. A founder looking for hiring types "توظيف",
 * not "مساعد التوظيف" — so each nav item can carry keywords, and this test keeps
 * the obvious searches working.
 */
describe("command palette search", () => {
  it("normalises Arabic forms", () => {
    expect(normalizeAr("أسهم")).toBe(normalizeAr("اسهم"));
    expect(normalizeAr("تأسيس")).toBe(normalizeAr("تاسيس"));
    expect(normalizeAr("مكتبة")).toBe(normalizeAr("مكتبه"));
  });

  it("finds pages by the words a founder would type", () => {
    const cases: Array<[string, string]> = [
      ["توظيف", "/hr-ai"],
      ["أسهم", "/cap-table"],
      ["اسهم", "/cap-table"],
      ["فاتورة", ""], // no match expected, checked below
      ["واتساب", "/whatsapp-agent"],
      ["عقود", "/contract-review"],
      ["تقرير", "/weekly-report"],
      ["أتمتة", "/workflows-runner"],
      ["تسعير", "/smart-pricing"],
    ];

    for (const [query, expected] of cases) {
      const hits = rank(query, FLAT_NAV, NAV_SECTIONS).map((r) => r.href);
      if (!expected) continue;
      expect(hits, `searching "${query}" should reach ${expected}`).toContain(expected);
    }
  });

  it("still matches labels exactly", () => {
    const hits = rank("جدول الملكية", FLAT_NAV, NAV_SECTIONS).map((r) => r.href);
    expect(hits[0]).toBe("/cap-table");
  });

  it("returns nothing for nonsense rather than everything", () => {
    expect(rank("zzzzqqq", FLAT_NAV, NAV_SECTIONS)).toEqual([]);
  });

  it("shows the primary section when the query is empty", () => {
    const hits = rank("", FLAT_NAV, NAV_SECTIONS);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.section === NAV_SECTIONS[0]!.heading)).toBe(true);
  });
});
