/**
 * A Firestore write from the browser can sit pending for a long time without
 * failing: the web SDK queues the mutation and flushes it late. In production a
 * profile save was observed taking ~33 seconds with no error and no change in
 * the UI beyond a spinner, so a user could leave or press save again.
 *
 * `saveWithRetry` bounds that wait: each attempt gets a timeout, a timed-out
 * attempt is retried once, and anything else (a permission error, for example)
 * fails immediately instead of being retried.
 */

export class SaveTimeoutError extends Error {
  constructor(public readonly timeoutMs: number) {
    super(`save timed out after ${timeoutMs}ms`);
    this.name = 'SaveTimeoutError';
  }
}

export function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new SaveTimeoutError(timeoutMs)), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export interface SaveRetryOptions {
  /** Per-attempt timeout. Default 15000ms. */
  timeoutMs?: number;
  /** Total attempts, including the first. Default 2. */
  attempts?: number;
  /** Called before each attempt with the 1-based attempt number. */
  onAttempt?: (attempt: number) => void;
}

export async function saveWithRetry<T>(
  write: () => Promise<T>,
  options: SaveRetryOptions = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 15_000;
  const attempts = Math.max(1, options.attempts ?? 2);

  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    options.onAttempt?.(attempt);
    try {
      return await withTimeout(write(), timeoutMs);
    } catch (error) {
      lastError = error;
      // Only a timeout is worth retrying; a rejection is the server's answer.
      if (!(error instanceof SaveTimeoutError)) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new SaveTimeoutError(timeoutMs);
}
