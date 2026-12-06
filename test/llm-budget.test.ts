import { describe, it, expect } from 'vitest';
import { attemptBudgetMs, DEFAULT_ATTEMPT_TIMEOUT_MS } from '@/src/lib/llm/attempt-budget';

/**
 * A gateway call may try three models. Each attempt used to get the full 60s
 * ceiling, so the attempts could outlast the route's 50s deadline and the turn
 * ended in silence instead of an error. These cases pin the total budget.
 */
describe('attemptBudgetMs', () => {
  it('uses the per-attempt ceiling when there is no total budget', () => {
    expect(attemptBudgetMs({ startedAt: 0, now: 1_000, perAttemptMs: 12_000 })).toBe(12_000);
  });

  it('falls back to the default ceiling when nothing is configured', () => {
    expect(attemptBudgetMs({ startedAt: 0, now: 1_000 })).toBe(DEFAULT_ATTEMPT_TIMEOUT_MS);
  });

  it('clamps the attempt to the budget that is left', () => {
    expect(
      attemptBudgetMs({ budgetMs: 28_000, startedAt: 0, now: 20_000, perAttemptMs: 12_000 }),
    ).toBe(8_000);
  });

  it('keeps the per-attempt ceiling while the budget is larger', () => {
    expect(
      attemptBudgetMs({ budgetMs: 28_000, startedAt: 0, now: 1_000, perAttemptMs: 12_000 }),
    ).toBe(12_000);
  });

  it('reports no room once the budget is spent', () => {
    expect(
      attemptBudgetMs({ budgetMs: 28_000, startedAt: 0, now: 28_000, perAttemptMs: 12_000 }),
    ).toBeNull();
    expect(
      attemptBudgetMs({ budgetMs: 28_000, startedAt: 0, now: 40_000, perAttemptMs: 12_000 }),
    ).toBeNull();
  });

  it('never returns a zero or negative timeout', () => {
    const t = attemptBudgetMs({ budgetMs: 1_000, startedAt: 0, now: 999, perAttemptMs: 12_000 });
    expect(t).toBe(1);
  });
});
