/**
 * A bounded sweep of the signed-in user's own stale turns, run off the back of a
 * chat request.
 *
 * The sweeper closes a turn 15 minutes after it was abandoned, but the only job
 * that called it is the daily reset at 00:05: Vercel's Hobby plan allows daily
 * crons only, and the product owner fixed the number of cron jobs (see the note
 * at the top of `app/api/cron/sweep-chat-turns/route.ts`). So a turn abandoned
 * at 10:00 kept its credits until 00:05 the next day - fourteen hours after the
 * 15-minute rule said it should have been closed, on a money path.
 *
 * This closes that gap without a new schedule, a new secret or a new index: when
 * a signed-in user sends a chat message, their own stale turns are swept after
 * the response has been sent, at most once per user per interval. The daily job
 * stays exactly as it is, as the backstop for users who never come back.
 *
 * Two honest limits, both visible in the numbers below:
 *  - The sweep reads the same single-field `status == 'open'` query the daily job
 *    uses and skips other users' documents itself, because a `userId` + `status`
 *    query would need a composite index the project does not have. If more than
 *    `LAZY_SWEEP_LIMIT` turns are open at once, this user's turn may not be in
 *    the page that comes back; the daily job still closes it.
 *  - The throttle is per process and per user, so several warm instances may
 *    sweep once each. That is harmless: the claim inside the sweeper is
 *    transactional, so a turn is closed once no matter how many sweeps look at
 *    it.
 */
import { after } from 'next/server';
import { sweepStaleChatTurns, type SweepResult } from '@/src/lib/chat/turn-sweeper';
import { logger } from '@/src/lib/logger';

/** How often one process may sweep one user. Cheap to run, rare enough not to. */
export const LAZY_SWEEP_MIN_INTERVAL_MS = 5 * 60_000;

/** Documents one lazy sweep may look at. The daily job keeps its own limit. */
export const LAZY_SWEEP_LIMIT = 25;

/** How many users one process remembers before it forgets the oldest entry. */
export const LAZY_SWEEP_TRACKED_USERS = 500;

/** The guest identity has no wallet, so there is nothing of theirs to close. */
const GUEST_ID = 'guest-system';

/**
 * Last sweep per user in this process. Per user, not per process: one shared
 * timestamp let the first caller of the interval use up the slot for everyone
 * else on that instance, so a second user's stale turns waited for the daily
 * job even though they had just been active.
 */
const lastSweepByUser = new Map<string, number>();

/** Whether this user should be swept now. Pure, so the throttle is testable. */
export function shouldSweepNow(
  nowMs: number,
  lastMs: number,
  intervalMs: number = LAZY_SWEEP_MIN_INTERVAL_MS,
): boolean {
  if (!Number.isFinite(lastMs) || lastMs <= 0) return true;
  return nowMs - lastMs >= intervalMs;
}

/** Takes this user's throttle slot, or reports that it was already taken. */
export function claimSweep(userId: string, nowMs: number = Date.now()): boolean {
  if (!userId) return false;
  const last = lastSweepByUser.get(userId) ?? 0;
  if (!shouldSweepNow(nowMs, last)) return false;
  // Oldest-first eviction: the map is small, and this keeps a busy instance from
  // growing it without bound.
  if (lastSweepByUser.size >= LAZY_SWEEP_TRACKED_USERS && !lastSweepByUser.has(userId)) {
    const oldest = lastSweepByUser.keys().next();
    if (!oldest.done) lastSweepByUser.delete(oldest.value);
  }
  lastSweepByUser.set(userId, nowMs);
  return true;
}

/** Test seam: forget every throttle so one process can be exercised twice. */
export function resetSweepThrottle(): void {
  lastSweepByUser.clear();
}

/** One sweep, for one user. Returns what the sweeper did. */
export async function runLazySweepForUser(
  userId: string,
  opts: { nowMs?: number; limit?: number } = {},
): Promise<SweepResult> {
  const result = await sweepStaleChatTurns({
    userId,
    limit: opts.limit ?? LAZY_SWEEP_LIMIT,
    // `0` is a real timestamp for a test that drives the clock, so the check is
    // for presence rather than truthiness.
    ...(opts.nowMs !== undefined ? { nowMs: opts.nowMs } : {}),
  });
  // A quiet sweep writes nothing and says nothing; only a sweep that closed or
  // failed something leaves a line, so the log stays readable.
  if (result.swept > 0 || result.failed > 0) {
    logger.info({ msg: 'chat_turn_lazy_sweep', userId, ...result });
  }
  return result;
}

/**
 * The entry point the chat routes call. Schedules the sweep to run after the
 * response has been sent, so it cannot delay a reply. Never throws: a sweep that
 * fails must not be the reason a chat turn looks broken.
 */
export function scheduleOwnStaleSweep(userId: string): void {
  if (!userId || userId === GUEST_ID) return;
  try {
    after(() => sweepOwnStaleTurns(userId));
  } catch {
    // No request scope - a unit test calling the route handler directly. There
    // is no response to run behind, so the sweep is skipped rather than run
    // inline and turned into a source of flakiness.
  }
}

/** The sweep itself. Separated from scheduling so it can be called and awaited. */
export async function sweepOwnStaleTurns(userId: string): Promise<void> {
  if (!userId || userId === GUEST_ID) return;
  if (!claimSweep(userId)) return;
  try {
    await runLazySweepForUser(userId);
  } catch (e) {
    logger.warn({
      msg: 'chat_turn_lazy_sweep_failed',
      userId,
      error: e instanceof Error ? e.message : 'unknown',
    });
  }
}
