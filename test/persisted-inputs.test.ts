import { describe, it, expect } from "vitest";
import { restoreInputs } from "@/src/lib/free-tools/persisted-inputs";

const INITIAL = { cashEgp: 0, monthlyBurnEgp: 0, thresholdMonths: 3 };

describe("restoreInputs", () => {
  it("returns the defaults when nothing is stored", () => {
    expect(restoreInputs(INITIAL, null)).toEqual(INITIAL);
  });

  it("restores the numbers that are stored", () => {
    expect(restoreInputs(INITIAL, JSON.stringify({ cashEgp: 250000, monthlyBurnEgp: 40000 })))
      .toEqual({ cashEgp: 250000, monthlyBurnEgp: 40000, thresholdMonths: 3 });
  });

  it("drops values that would break the maths", () => {
    const raw = JSON.stringify({
      cashEgp: -5,
      monthlyBurnEgp: "12000",
      thresholdMonths: 6,
    });
    expect(restoreInputs(INITIAL, raw)).toEqual({
      cashEgp: 0,
      monthlyBurnEgp: 0,
      thresholdMonths: 6,
    });
  });

  it("ignores keys the tool does not know", () => {
    expect(restoreInputs(INITIAL, JSON.stringify({ injected: 99, cashEgp: 10 }))).toEqual({
      ...INITIAL,
      cashEgp: 10,
    });
  });

  it("survives broken JSON", () => {
    expect(restoreInputs(INITIAL, "{not json")).toEqual(INITIAL);
  });

  it("rejects NaN and Infinity, which JSON turns into null", () => {
    const raw = JSON.stringify({ cashEgp: NaN, monthlyBurnEgp: Infinity });
    expect(restoreInputs(INITIAL, raw)).toEqual(INITIAL);
  });
});
