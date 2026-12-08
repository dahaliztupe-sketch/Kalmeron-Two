/**
 * The stop button, waiting for the record it is stopping.
 *
 * Measured on production 2026-12-08 (82a46fc): the turn record is written
 * before the charge now, but the request still has to verify the token and pass
 * two rate limits first. A stop fired at 1.2s answered `not_found` and the
 * credit stood; at 1.4s it refunded. Writing the record before auth was
 * rejected: unauthenticated writes on a money document are a worse trade than a
 * short wait.
 *
 * So the stop re-reads a few times, inside a hard bound, and then answers with
 * whatever it found. The bound matters as much as the retry: this endpoint must
 * never become slow, and a wrong or foreign id must still come back quickly
 * enough for a person to read the answer.
 */
import { claimAbort, type AbortClaim } from './turn-registry';

/**
 * Four reads, a quarter second apart: about 750ms of waiting, never more.
 * The same bound covers both waits: for the record to appear, and for its
 * charge to be noted.
 */
export const ABORT_WAIT_ATTEMPTS = 4;
export const ABORT_WAIT_DELAY_MS = 250;
/** The ceiling for the whole loop, including the reads themselves. */
export const ABORT_WAIT_TOTAL_MS = 1000;

export interface AbortWaitResult extends AbortClaim {
  attempts: number;
  waitedMs: number;
}

export async function claimAbortWithWait(
  requestId: string,
  userId: string,
  opts: {
    attempts?: number;
    delayMs?: number;
    totalMs?: number;
    claim?: (requestId: string, userId: string) => Promise<AbortClaim>;
    sleep?: (ms: number) => Promise<void>;
  } = {},
): Promise<AbortWaitResult> {
  const attempts = Math.max(1, opts.attempts ?? ABORT_WAIT_ATTEMPTS);
  const delayMs = Math.max(0, opts.delayMs ?? ABORT_WAIT_DELAY_MS);
  const totalMs = Math.max(0, opts.totalMs ?? ABORT_WAIT_TOTAL_MS);
  const claim = opts.claim ?? claimAbort;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  const started = Date.now();
  let claim_ = await claim(requestId, userId);
  let used = 1;
  // Two states are worth waiting for: a record that is not written yet, and one
  // whose charge has not been noted yet (`pending`). Everything else is an
  // answer: `foreign`, `too_late` and `already_settled` do not change by waiting,
  // and an old record with no charge breakdown never gains one.
  const worthWaiting = (c: AbortClaim) =>
    c.verdict === 'not_found' || (c.verdict === 'charge_unknown' && c.pending === true);
  while (worthWaiting(claim_) && used < attempts) {
    if (Date.now() - started + delayMs > totalMs) break;
    await sleep(delayMs);
    claim_ = await claim(requestId, userId);
    used += 1;
  }
  return { ...claim_, attempts: used, waitedMs: Date.now() - started };
}
