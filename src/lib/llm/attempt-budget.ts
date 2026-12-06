/**
 * Time budget for a single gateway model call.
 *
 * The gateway allows up to three attempts (primary model, then cheaper
 * fallbacks), each with its own timeout. A per-attempt ceiling alone lets the
 * attempts add up to far more than the route's deadline, and a chat turn then
 * ends in silence instead of an error. A total budget fixes that: every
 * attempt is clamped to what is left, and when nothing is left the call fails.
 */

export const DEFAULT_ATTEMPT_TIMEOUT_MS = 60_000;

/** Thrown when a call's total budget is spent before another attempt fits. */
export class LlmBudgetExceededError extends Error {
  readonly agent: string;
  readonly budgetMs: number;

  constructor(agent: string, budgetMs: number) {
    super(`LLM budget of ${budgetMs}ms exhausted for ${agent}`);
    this.name = 'LlmBudgetExceededError';
    this.agent = agent;
    this.budgetMs = budgetMs;
  }
}

/**
 * Timeout for the next attempt, or null when the call has no budget left.
 * Without a budget this is just the per-attempt ceiling, which is the old
 * behaviour.
 */
export function attemptBudgetMs(input: {
  budgetMs?: number;
  startedAt: number;
  now: number;
  perAttemptMs?: number;
}): number | null {
  const perAttempt =
    input.perAttemptMs && input.perAttemptMs > 0 ? input.perAttemptMs : DEFAULT_ATTEMPT_TIMEOUT_MS;
  if (!input.budgetMs || input.budgetMs <= 0) return perAttempt;
  const remaining = input.budgetMs - (input.now - input.startedAt);
  if (remaining <= 0) return null;
  return Math.min(perAttempt, remaining);
}

/** Thrown when a call or step is cut off by its own ceiling. */
export class LlmCeilingError extends Error {
  readonly label: string;
  readonly ceilingMs: number;

  constructor(label: string, ceilingMs: number) {
    super(`${label} exceeded its ${ceilingMs}ms ceiling`);
    this.name = 'LlmCeilingError';
    this.label = label;
    this.ceilingMs = ceilingMs;
  }
}

/**
 * Resolve with `promise`, or reject with {@link LlmCeilingError} once `ceilingMs`
 * has passed — whichever happens first.
 *
 * An abort signal only helps if the thing being awaited honours it. A provider
 * SDK, a Firestore read or a worker fetch can ignore it and never settle, and
 * then a route sits silent until its own deadline. This puts a hard stop in
 * front of the await itself, so the caller gets a real error it can act on.
 */
export function raceWithCeiling<T>(promise: Promise<T>, ceilingMs: number, label: string): Promise<T> {
  if (!Number.isFinite(ceilingMs) || ceilingMs <= 0) return promise;
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new LlmCeilingError(label, ceilingMs));
    }, ceilingMs);
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
