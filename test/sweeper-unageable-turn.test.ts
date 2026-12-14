import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { sweepBranch, STALE_TURN_TIMEOUT_MINUTES } from '@/src/lib/chat/turn-sweeper';

const sweeper = readFileSync('src/lib/chat/turn-sweeper.ts', 'utf8');

/**
 * The sweeper decides whether to refund by the age of a turn. A record whose
 * `createdAt` is missing or unreadable has no age at all, and the old condition
 * read that absence as "not newer than the cutoff", so the turn was closed -
 * refunding or keeping a charge on a guess, and, with the per-request sweep, on a
 * record that might have been created seconds earlier.
 *
 * The rule now matches the orphan path, which already refuses to age what it
 * cannot read: leave it open, count it, and say so in the log.
 */
describe('the sweeper refuses to age a turn it cannot read', () => {
  it('skips an unreadable createdAt instead of sweeping it', () => {
    expect(sweeper).toContain('if (!Number.isFinite(createdMs)) {');
    expect(sweeper).toContain('result.unageable += 1;');
    expect(sweeper).toContain("msg: 'chat_turn_sweep_unageable'");
    // The skip must come before the age comparison, or the old behaviour returns.
    const guardAt = sweeper.indexOf('if (!Number.isFinite(createdMs)) {');
    const ageAt = sweeper.indexOf('if (createdMs > Date.parse(cutoffIso)) continue;');
    expect(guardAt).toBeGreaterThan(-1);
    expect(ageAt).toBeGreaterThan(guardAt);
  });

  it('reports the count instead of hiding it', () => {
    expect(sweeper).toContain('unageable: number;');
    expect(sweeper).toContain('unageable: 0,');
  });

  it('keeps the stop-button rule and the timeout unchanged', () => {
    expect(sweepBranch(0)).toBe('refunded');
    expect(sweepBranch(201)).toBe('kept');
    expect(STALE_TURN_TIMEOUT_MINUTES).toBe(15);
  });
});
