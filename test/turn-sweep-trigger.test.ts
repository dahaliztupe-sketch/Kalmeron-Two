import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  LAZY_SWEEP_LIMIT,
  LAZY_SWEEP_MIN_INTERVAL_MS,
  LAZY_SWEEP_TRACKED_USERS,
  claimSweep,
  resetSweepThrottle,
  scheduleOwnStaleSweep,
  shouldSweepNow,
} from '@/src/lib/chat/turn-sweep-trigger';

const sweeper = readFileSync('src/lib/chat/turn-sweeper.ts', 'utf8');
const trigger = readFileSync('src/lib/chat/turn-sweep-trigger.ts', 'utf8');
const chatRoute = readFileSync('app/api/chat/route.ts', 'utf8');
const chatStream = readFileSync('app/api/chat/stream/route.ts', 'utf8');
const dailyJob = readFileSync('app/api/cron/reset-credits/route.ts', 'utf8');

/**
 * The sweeper's rule is 15 minutes, but the only job that called it runs once a
 * day, so an abandoned turn kept its credits for up to fourteen hours longer
 * than the rule says. These tests hold the throttle that makes a per-request
 * sweep affordable, and hold the properties that keep it safe: it only closes
 * the caller's own turns, it never blocks a reply, and it cannot throw.
 */
describe('shouldSweepNow', () => {
  const interval = 5 * 60_000;

  it('sweeps when this user has not been swept in this process yet', () => {
    expect(shouldSweepNow(1_000, 0, interval)).toBe(true);
    expect(shouldSweepNow(1_000, Number.NaN, interval)).toBe(true);
  });

  it('does not sweep the same user twice inside one interval', () => {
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

  it('gives one user the slot and refuses the next call for that user', () => {
    expect(claimSweep('user-a', 10_000)).toBe(true);
    expect(claimSweep('user-a', 10_001)).toBe(false);
  });

  it('does not let one user use up another user\'s slot', () => {
    // One shared timestamp let the first caller of the interval block everyone
    // else on the same instance, so a second user's stale turns waited for the
    // daily job even though they had just been active.
    expect(claimSweep('user-a', 10_000)).toBe(true);
    expect(claimSweep('user-b', 10_001)).toBe(true);
  });

  it('gives the slot back after the interval', () => {
    expect(claimSweep('user-a', 10_000)).toBe(true);
    expect(claimSweep('user-a', 10_000 + LAZY_SWEEP_MIN_INTERVAL_MS)).toBe(true);
  });

  it('refuses an empty user', () => {
    expect(claimSweep('', 10_000)).toBe(false);
  });
});

describe('scheduling the sweep', () => {
  beforeEach(() => resetSweepThrottle());

  it('never throws when there is no request scope to run behind', () => {
    // `after()` throws outside a request, which is exactly what a unit test
    // calling a route handler directly looks like. That must not fail the turn.
    expect(() => scheduleOwnStaleSweep('user-a')).not.toThrow();
    expect(() => scheduleOwnStaleSweep('guest-system')).not.toThrow();
  });

  it('both chat routes schedule it, and neither awaits a sweep inside the reply', () => {
    expect(chatRoute).toContain('scheduleOwnStaleSweep(userId);');
    expect(chatStream).toContain('scheduleOwnStaleSweep(auth.uid);');
    expect(chatRoute).not.toContain('await sweepOwnStaleTurns');
    expect(chatStream).not.toContain('await sweepOwnStaleTurns');
  });
});

describe('the lazy sweep stays bounded and honest', () => {
  it('reads fewer documents than the daily job', () => {
    expect(LAZY_SWEEP_LIMIT).toBeLessThanOrEqual(50);
    expect(LAZY_SWEEP_MIN_INTERVAL_MS).toBeGreaterThanOrEqual(60_000);
  });

  it('does not grow its per-user memory without bound', () => {
    expect(trigger).toContain('LAZY_SWEEP_TRACKED_USERS');
    expect(LAZY_SWEEP_TRACKED_USERS).toBeLessThanOrEqual(1000);
  });

  it('keeps a real zero timestamp instead of dropping it as falsy', () => {
    expect(trigger).toContain('opts.nowMs !== undefined ? { nowMs: opts.nowMs } : {}');
  });

  it('the sweeper can be narrowed to one user', () => {
    expect(sweeper).toContain('userId?: string;');
    expect(sweeper).toContain('if (opts.userId && record.userId !== opts.userId) continue;');
  });

  it('the daily job still sweeps everyone, so a user who never returns is covered', () => {
    expect(dailyJob).toContain('sweepStaleChatTurns()');
  });
});
