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

/** Four reads, a quarter second apart: about 750ms of waiting, never more. */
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
  // Only a missing record is worth waiting for: `foreign`, `too_late` and
  // `already_settled` are answers, and re-reading them changes nothing.
  while (claim_.verdict === 'not_found' && used < attempts) {
    if (Date.now() - started + delayMs > totalMs) break;
    await sleep(delayMs);
    claim_ = await claim(requestId, userId);
    used += 1;
  }
  return { ...claim_, attempts: used, waitedMs: Date.now() - started };
}
