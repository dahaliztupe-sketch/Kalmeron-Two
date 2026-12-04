import { describe, it, expect } from "vitest";
import { computeDilution } from "@/src/lib/equity/dilution";

/**
 * Dilution is the arithmetic where a wrong answer costs real ownership, so the
 * numbers here are worked out by hand and the edge cases are named states.
 */
describe("dilution", () => {
  it("handles the reference round: 10M shares, 40M pre, 10M raised", () => {
    const r = computeDilution({
      ownShares: 6_000_000,
      totalShares: 10_000_000,
      investmentEgp: 10_000_000,
      preMoneyEgp: 40_000_000,
    });
    expect(r.kind).toBe("ok");
    expect(r.pricePerShare).toBeCloseTo(4, 6);
    expect(r.newShares).toBe(2_500_000);
    expect(r.postTotalShares).toBe(12_500_000);
    expect(r.ownPctBefore).toBeCloseTo(0.6, 6);
    expect(r.ownPctAfter).toBeCloseTo(0.48, 6);
    expect(r.investorPct).toBeCloseTo(0.2, 6);
    expect(r.dilutionPoints).toBeCloseTo(12, 6);
    expect(r.postMoneyEgp).toBe(50_000_000);
  });

  it("a bigger round dilutes more, and the post-money adds up", () => {
    const base = {
      ownShares: 6_000_000,
      totalShares: 10_000_000,
      preMoneyEgp: 40_000_000,
    };
    const small = computeDilution({ ...base, investmentEgp: 5_000_000 });
    const big = computeDilution({ ...base, investmentEgp: 20_000_000 });
    expect(big.dilutionPoints).toBeGreaterThan(small.dilutionPoints);
    expect(big.postMoneyEgp).toBe(60_000_000);
  });

  it("raising nothing changes nothing", () => {
    const r = computeDilution({
      ownShares: 6_000_000,
      totalShares: 10_000_000,
      investmentEgp: 0,
      preMoneyEgp: 40_000_000,
    });
    expect(r.newShares).toBe(0);
    expect(r.ownPctAfter).toBeCloseTo(r.ownPctBefore, 9);
    expect(r.dilutionPoints).toBeCloseTo(0, 9);
  });

  it("names the missing input instead of returning a plausible number", () => {
    expect(
      computeDilution({ ownShares: 0, totalShares: 0, investmentEgp: 0, preMoneyEgp: 0 }).kind,
    ).toBe("empty");
    expect(
      computeDilution({ ownShares: 10, totalShares: 0, investmentEgp: 5, preMoneyEgp: 5 }).kind,
    ).toBe("noShares");
    expect(
      computeDilution({ ownShares: 10, totalShares: 100, investmentEgp: 5, preMoneyEgp: 0 }).kind,
    ).toBe("noValuation");
  });

  it("an owner with zero shares stays at zero rather than dividing by zero", () => {
    const r = computeDilution({
      ownShares: 0,
      totalShares: 10_000_000,
      investmentEgp: 10_000_000,
      preMoneyEgp: 40_000_000,
    });
    expect(r.kind).toBe("ok");
    expect(Number.isFinite(r.ownPctAfter)).toBe(true);
    expect(r.ownPctAfter).toBe(0);
  });
});
