import { describe, it, expect } from 'vitest';
import { raceWithCeiling, LlmCeilingError } from '@/src/lib/llm/attempt-budget';

/**
 * A model call (or a Firestore read) that never settles used to hold a chat turn
 * open until the route's own deadline killed it, leaving no error, no log line
 * and a 50s silence. An abort signal does not help when the thing being awaited
 * ignores it. These cases pin the hard stop that now sits in front of the await:
 * the caller gets a real error inside its budget.
 */
describe('raceWithCeiling', () => {
  it('fails a call that never resolves, inside the ceiling', async () => {
    const never = new Promise<string>(() => {});
    const started = Date.now();

    await expect(raceWithCeiling(never, 50, 'financial-modeling:generateText')).rejects.toBeInstanceOf(
      LlmCeilingError,
    );
    const elapsed = Date.now() - started;
    expect(elapsed).toBeGreaterThanOrEqual(40);
    expect(elapsed).toBeLessThan(1_000);
  });

  it('names the step and the ceiling it broke', async () => {
    const never = new Promise<string>(() => {});
    await expect(raceWithCeiling(never, 30, 'agent:step')).rejects.toMatchObject({
      name: 'LlmCeilingError',
      label: 'agent:step',
      ceilingMs: 30,
    });
  });

  it('passes a value through untouched when the call is faster', async () => {
    await expect(raceWithCeiling(Promise.resolve('answer'), 500, 'step')).resolves.toBe('answer');
  });

  it('passes a rejection through untouched when the call fails first', async () => {
    const boom = Promise.reject(new Error('quota'));
    await expect(raceWithCeiling(boom, 500, 'step')).rejects.toThrow('quota');
  });

  it('does not fire after the call has already settled', async () => {
    await raceWithCeiling(Promise.resolve('ok'), 20, 'step');
    await new Promise((resolve) => setTimeout(resolve, 60));
    // Reaching here without an unhandled rejection is the assertion.
    expect(true).toBe(true);
  });

  it('leaves the promise alone when no ceiling is given', async () => {
    await expect(raceWithCeiling(Promise.resolve('ok'), 0, 'step')).resolves.toBe('ok');
  });
});
