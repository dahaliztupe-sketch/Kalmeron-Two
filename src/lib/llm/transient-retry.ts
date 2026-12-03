/**
 * Retry a model call that failed for a reason that is not the request's fault.
 *
 * Gemini answers 503 UNAVAILABLE ("This model is currently experiencing high
 * demand") and 429 RESOURCE_EXHAUSTED under load. Those clear on their own in a
 * second or two. Without a retry, one of them turns a guest's role step into a
 * 502 they cannot do anything about, which is what happened on 2026-12-03.
 *
 * Deliberately small: three attempts, short backoff, and only for errors that
 * look transient. Anything else is rethrown at once so a real bug is not hidden
 * behind retries.
 */
export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const TRANSIENT_PATTERN =
  /UNAVAILABLE|high demand|overloaded|DEADLINE_EXCEEDED|RESOURCE_EXHAUSTED|ETIMEDOUT|ECONNRESET|EAI_AGAIN|fetch failed|socket hang up/i;

export function isTransientModelError(err: unknown): boolean {
  const status =
    (err as { status?: unknown })?.status ??
    (err as { code?: unknown })?.code ??
    (err as { response?: { status?: unknown } })?.response?.status;
  if (typeof status === 'number' && [429, 500, 502, 503, 504].includes(status)) return true;
  const message = String((err as Error)?.message ?? err ?? '');
  return TRANSIENT_PATTERN.test(message);
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function withTransientRetry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const attempts = Math.max(1, options.attempts ?? 3);
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? 400);
  const sleep = options.sleep ?? defaultSleep;

  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt === attempts || !isTransientModelError(err)) throw err;
      await sleep(baseDelayMs * attempt);
    }
  }
  throw lastError;
}
