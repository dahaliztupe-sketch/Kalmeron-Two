import { describe, it, expect } from "vitest";
import { isFirstDelivery, sanitizeStages, stagesTotalMs } from "@/src/lib/chat/turn-stages";

describe("sanitizeStages", () => {
  it("keeps the marks the chat route records, rounded to whole ms", () => {
    const out = sanitizeStages({ auth: 120.4, credits: 290.6, context: 780, end: 3140 });
    expect(out).toEqual({ auth: 120, credits: 291, context: 780, end: 3140 });
  });

  it("drops anything that is not a finite non-negative number", () => {
    const out = sanitizeStages({ auth: -1, credits: Number.NaN, context: Infinity, end: "120", first_delta: null });
    expect(out).toEqual({});
  });

  it("drops names that are not stage-shaped", () => {
    const out = sanitizeStages({ "auth; DROP": 1, "Auth Stage": 2, "ok_name": 3, "9bad": 4 });
    expect(out).toEqual({ ok_name: 3 });
  });

  it("caps the number of marks", () => {
    const many: Record<string, number> = {};
    for (let i = 0; i < 40; i += 1) many[`stage_${i}`] = i;
    expect(Object.keys(sanitizeStages(many)).length).toBe(24);
  });

  it("returns an empty object for a missing record", () => {
    expect(sanitizeStages(null)).toEqual({});
    expect(sanitizeStages(undefined)).toEqual({});
  });
});

describe("stagesTotalMs", () => {
  it("is the last mark, not the sum", () => {
    expect(stagesTotalMs({ auth: 120, context: 780, end: 3140 })).toBe(3140);
  });
  it("is null when there is nothing to read", () => {
    expect(stagesTotalMs({})).toBeNull();
    expect(stagesTotalMs(null)).toBeNull();
  });
});

describe("isFirstDelivery", () => {
  it("is true only when nothing has been delivered yet", () => {
    expect(isFirstDelivery(0, 12)).toBe(true);
    expect(isFirstDelivery(12, 3)).toBe(false);
  });
  it("ignores an empty piece", () => {
    expect(isFirstDelivery(0, 0)).toBe(false);
  });
});
