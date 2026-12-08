import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * A stop fired in the first second of a turn must find the turn record.
 *
 * Measured 2026-12-08 on production: a stop at ~1.2s answered `not_found`
 * because `openTurn` ran after `consumeCredits`. The record now exists before
 * the charge, and `chargePending` keeps that gap from reading as "nothing was
 * charged".
 */
const route = readFileSync(join(process.cwd(), 'app/api/chat/route.ts'), 'utf8');
const registry = readFileSync(join(process.cwd(), 'src/lib/chat/turn-registry.ts'), 'utf8');
const sweeper = readFileSync(join(process.cwd(), 'src/lib/chat/turn-sweeper.ts'), 'utf8');

describe('the turn record exists before the charge', () => {
  it('opens the turn ahead of consumeCredits', () => {
    const open = route.indexOf('await openTurn(turnId, userId, undefined');
    const charge = route.indexOf('consumeCredits(1,');
    expect(open).toBeGreaterThan(-1);
    expect(charge).toBeGreaterThan(-1);
    expect(open).toBeLessThan(charge);
  });

  it('marks a guest turn as carrying no pending charge', () => {
    expect(route).toContain("chargePending: userId !== 'guest-system'");
  });

  it('records the charge once the wallet answers', () => {
    const charge = route.indexOf('consumeCredits(1,');
    const note = route.indexOf('await noteTurnCharge(turnId, charged ?? undefined)');
    expect(note).toBeGreaterThan(charge);
  });

  it('says so when the charge failed, on both failure returns', () => {
    expect(route).toContain("await noteChargeFailed(turnId, 'billing_unavailable')");
    expect(route).toContain("await noteChargeFailed(turnId, 'credits_exhausted')");
  });

  it('does not leave the old openTurn call after the charge', () => {
    expect(route).not.toContain('await openTurn(turnId, userId, charged ?? undefined)');
  });
});

describe('an unknown charge is never read as zero', () => {
  it('a stop against a pending charge answers charge_unknown', () => {
    expect(registry).toContain("if (data.chargePending === true) return { verdict: 'charge_unknown', pending: true };");
    expect(registry).toContain("if (!data.charged) return { verdict: 'charge_unknown' };");
  });

  it('the sweeper treats a pending charge as unknown', () => {
    expect(sweeper).toContain('record.chargePending !== true');
  });

  it('closing a failed charge keeps the record and names the cause', () => {
    expect(registry).toContain('chargeFailed: cause');
    expect(registry).toContain("status: 'kept' satisfies TurnStatus");
  });
});
