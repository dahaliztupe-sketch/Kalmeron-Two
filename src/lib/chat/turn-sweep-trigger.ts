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
 * the response has been sent, at most once per process per interval. The daily
 * job stays exactly as it is, as the backstop for users who never come back.
 *
 * Two honest limits, both visible in the numbers below:
 *  - The sweep reads the same single-field `status == 'open'` query the daily job
 *    uses and skips other users' documents itself, because a `userId` + `status`
 *    query would need a composite index the project does not have. If more than
 *    `LAZY_SWEEP_LIMIT` turns are open at once, this user's turn may not be in
 *    the page that comes back; the daily job still closes it.
 *  - The throttle is per process, so several warm instances sweep once each.
 *    That is harmless: the claim inside the sweeper is transactional, so a turn
 *    is closed once no matter how many sweeps look at it.
 */
import { sweepStaleChatTurns, type SweepResult } from '@/src/lib/chat/turn-sweeper';
import { logger } from '@/src/lib/logger';

/** How often one process may sweep. Cheap enough to run, rare enough not to. */
export const LAZY_SWEEP_MIN_INTERVAL_MS = 5 * 60_000;

/** Documents one lazy sweep may look at. The daily job keeps its own limit. */
export const LAZY_SWEEP_LIMIT = 25;

/** The guest identity has no wallet, so there is nothing of theirs to close. */
const GUEST_ID = 'guest-system';

let lastSweepAtMs = 0;

/** Whether this call should sweep. Pure, so the throttle is testable. */
export function shouldSweepNow(
  nowMs: number,
  lastMs: number,
  intervalMs: number = LAZY_SWEEP_MIN_INTERVAL_MS,
): boolean {
  if (!Number.isFinite(lastMs) || lastMs <= 0) return true;
  return nowMs - lastMs >= intervalMs;
}

/** Takes the throttle slot, or reports that another call already has it. */
export function claimSweep(nowMs: number = Date.now()): boolean {
  if (!shouldSweepNow(nowMs, lastSweepAtMs)) return false;
  lastSweepAtMs = nowMs;
  return true;
}

/** Test seam: forget the throttle so one process can be exercised twice. */
export function resetSweepThrottle(): void {
  lastSweepAtMs = 0;
}

/** One sweep, for one user. Returns what the sweeper did. */
export async function runLazySweepForUser(
  userId: string,
  opts: { nowMs?: number; limit?: number } = {},
): Promise<SweepResult> {
  const result = await sweepStaleChatTurns({
    userId,
    limit: opts.limit ?? LAZY_SWEEP_LIMIT,
    ...(opts.nowMs ? { nowMs: opts.nowMs } : {}),
  });
  // A quiet sweep writes nothing and says nothing; only a sweep that closed or
  // failed something leaves a line, so the log stays readable.
  if (result.swept > 0 || result.failed > 0) {
    logger.info({ msg: 'chat_turn_lazy_sweep', userId, ...result });
  }
  return result;
}

/**
 * The entry point the chat routes call inside `after()`. Never throws: a sweep
 * that fails must not be the reason a chat turn looks broken.
 */
export async function sweepOwnStaleTurns(userId: string): Promise<void> {
  if (!userId || userId === GUEST_ID) return;
  if (!claimSweep()) return;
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
