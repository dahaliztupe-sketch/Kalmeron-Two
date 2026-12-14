import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  LAZY_SWEEP_LIMIT,
  LAZY_SWEEP_MIN_INTERVAL_MS,
  claimSweep,
  resetSweepThrottle,
  shouldSweepNow,
} from '@/src/lib/chat/turn-sweep-trigger';

const sweeper = readFileSync('src/lib/chat/turn-sweeper.ts', 'utf8');
const chatRoute = readFileSync('app/api/chat/route.ts', 'utf8');
const chatStream = readFileSync('app/api/chat/stream/route.ts', 'utf8');
const dailyJob = readFileSync('app/api/cron/reset-credits/route.ts', 'utf8');

/**
 * The sweeper's rule is 15 minutes, but the only job that called it runs once a
 * day, so an abandoned turn kept its credits for up to fourteen hours longer
 * than the rule says. These tests hold the throttle that makes a per-request
 * sweep affordable, and hold the two properties that keep it safe: it only
 * closes the caller's own turns, and it runs after the response.
 */
describe('shouldSweepNow', () => {
  const interval = 5 * 60_000;

  it('sweeps when nothing has swept in this process yet', () => {
    expect(shouldSweepNow(1_000, 0, interval)).toBe(true);
    expect(shouldSweepNow(1_000, Number.NaN, interval)).toBe(true);
  });

  it('does not sweep twice inside one interval', () => {
    expect(shouldSweepNow(1_000 + 60_000, 1_000, interval)).toBe(false);
    expect(shouldSweepNow(1_000 + interval - 1, 1_000, interval)).toBe(false);
  });

  it('sweeps again once the interval has passed', () => {
    expect(shouldSweepNow(1_000 + interval, 1_000, interval)).toBe(true);
    expect(shouldSweepNow(1_000 + interval + 1, 1_000, interval)).toBe(true);
  });
});

describe('claimSweep', () => {
  beforeEach(() => resetSweepThrottle());

  it('gives the slot to one caller and refuses the next', () => {
    expect(claimSweep(10_000)).toBe(true);
    expect(claimSweep(10_001)).toBe(false);
  });

  it('gives the slot back after the interval', () => {
    expect(claimSweep(10_000)).toBe(true);
    expect(claimSweep(10_000 + LAZY_SWEEP_MIN_INTERVAL_MS)).toBe(true);
  });
});

describe('the lazy sweep stays bounded and honest', () => {
  it('reads fewer documents than the daily job', () => {
    expect(LAZY_SWEEP_LIMIT).toBeLessThanOrEqual(50);
    expect(LAZY_SWEEP_MIN_INTERVAL_MS).toBeGreaterThanOrEqual(60_000);
  });

  it('the sweeper can be narrowed to one user', () => {
    expect(sweeper).toContain('userId?: string;');
    expect(sweeper).toContain('if (opts.userId && record.userId !== opts.userId) continue;');
  });

  it('both chat routes sweep after the response, never before it', () => {
    expect(chatRoute).toContain('after(() => sweepOwnStaleTurns(userId));');
    expect(chatStream).toContain('after(() => sweepOwnStaleTurns(auth.uid));');
  });

  it('the daily job still sweeps everyone, so a user who never returns is covered', () => {
    expect(dailyJob).toContain('sweepStaleChatTurns()');
  });
});
