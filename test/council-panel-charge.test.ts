import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { FIXED_COUNCIL_CREDITS } from '@/src/lib/billing/council-cost';
import { COUNCIL_ROUTE_MAX_DURATION_S } from '@/src/lib/council/deadline';

const route = readFileSync('app/api/council/route.ts', 'utf8');

/**
 * `/api/council` runs the fixed panel and charges `FIXED_COUNCIL_CREDITS` up
 * front. Three things have to hold around that charge, and each of them was
 * broken: the body must be validated before any credit moves (a 400 used to cost
 * three credits), the charge must be written down somewhere that outlives the
 * invocation (a platform kill used to lose it), and the function must declare a
 * ceiling above the budget it grants itself.
 */
describe('/api/council: the charge is guarded on both sides', () => {
  it('validates the body before it charges', () => {
    const parseAt = route.indexOf('bodySchema.safeParse');
    const chargeAt = route.indexOf('consumeCredits');
    expect(parseAt).toBeGreaterThan(-1);
    expect(chargeAt).toBeGreaterThan(parseAt);
  });

  it('opens the turn record before the charge', () => {
    const openAt = route.indexOf('await openTurn(turnId');
    const chargeAt = route.indexOf('consumeCredits');
    expect(openAt).toBeGreaterThan(-1);
    expect(chargeAt).toBeGreaterThan(openAt);
  });

  it('closes the record with what actually happened to the charge', () => {
    expect(route).toContain("await noteTurnCharge(turnId, creditResult.charged ?? undefined)");
    expect(route).toContain("await settleTurnRecord(turnId, 'kept')");
    expect(route).toContain("await settleTurnRecord(turnId, 'refunded')");
  });

  it('closes the record when no charge happened, on both refusal paths', () => {
    expect(route).toContain("await noteChargeFailed(turnId, 'billing_unavailable')");
    expect(route).toContain("await noteChargeFailed(turnId, 'credits_exhausted')");
  });

  it('declares a ceiling above the council budget, as a literal Next can read', () => {
    expect(route).toContain(`export const maxDuration = ${COUNCIL_ROUTE_MAX_DURATION_S};`);
  });

  it('still charges the flat panel price, not the per-agent price', () => {
    expect(route).toContain('FIXED_COUNCIL_CREDITS');
    expect(route).not.toContain('councilCredits(');
    expect(FIXED_COUNCIL_CREDITS).toBe(3);
  });
});
