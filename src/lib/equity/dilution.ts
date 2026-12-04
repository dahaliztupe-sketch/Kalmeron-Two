/**
 * Dilution math for a priced round, kept pure so it can be tested.
 *
 * Same arithmetic a cap table runs, reduced to the four numbers a founder has
 * at the start: their shares, the fully diluted total, the amount being raised
 * and the pre-money valuation. A wrong answer here is expensive, so the edge
 * cases return a named state rather than a number that looks plausible.
 */

export interface DilutionInputs {
  /** Shares the founder holds today. */
  ownShares: number;
  /** Fully diluted shares before the round. */
  totalShares: number;
  /** Amount being raised. */
  investmentEgp: number;
  /** Pre-money valuation. */
  preMoneyEgp: number;
}

export type DilutionKind = 'ok' | 'empty' | 'noShares' | 'noValuation';

export interface DilutionResult {
  kind: DilutionKind;
  pricePerShare: number;
  newShares: number;
  postTotalShares: number;
  ownPctBefore: number;
  ownPctAfter: number;
  investorPct: number;
  /** Percentage points lost, e.g. 20 means 20 points. */
  dilutionPoints: number;
  postMoneyEgp: number;
}

const EMPTY: DilutionResult = {
  kind: 'empty',
  pricePerShare: 0,
  newShares: 0,
  postTotalShares: 0,
  ownPctBefore: 0,
  ownPctAfter: 0,
  investorPct: 0,
  dilutionPoints: 0,
  postMoneyEgp: 0,
};

export function computeDilution(i: DilutionInputs): DilutionResult {
  const hasInputs =
    i.ownShares > 0 || i.totalShares > 0 || i.investmentEgp > 0 || i.preMoneyEgp > 0;
  if (!hasInputs) return EMPTY;

  if (i.totalShares <= 0) return { ...EMPTY, kind: 'noShares' };
  if (i.preMoneyEgp <= 0) return { ...EMPTY, kind: 'noValuation' };

  const ownPctBefore = i.ownShares / i.totalShares;
  const pricePerShare = i.preMoneyEgp / i.totalShares;
  const newShares = i.investmentEgp > 0 ? Math.round(i.investmentEgp / pricePerShare) : 0;
  const postTotalShares = i.totalShares + newShares;
  const ownPctAfter = postTotalShares > 0 ? i.ownShares / postTotalShares : ownPctBefore;
  const investorPct = postTotalShares > 0 ? newShares / postTotalShares : 0;

  return {
    kind: 'ok',
    pricePerShare,
    newShares,
    postTotalShares,
    ownPctBefore,
    ownPctAfter,
    investorPct,
    dilutionPoints: (ownPctBefore - ownPctAfter) * 100,
    postMoneyEgp: i.preMoneyEgp + i.investmentEgp,
  };
}

export function fmtPct(ratio: number, digits = 1): string {
  return `${(ratio * 100).toFixed(digits)}%`;
}
