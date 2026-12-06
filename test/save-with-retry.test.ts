import { describe, it, expect, vi, afterEach } from 'vitest';
import { saveWithRetry, SaveTimeoutError, withTimeout } from '@/src/lib/firestore/save-with-retry';

afterEach(() => {
  vi.useRealTimers();
});

describe('saveWithRetry', () => {
  it('resolves on the first attempt without waiting', async () => {
    const write = vi.fn().mockResolvedValue('ok');
    await expect(saveWithRetry(write, { timeoutMs: 1000 })).resolves.toBe('ok');
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('retries once when the first attempt times out, then succeeds', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const write = vi.fn(() => {
      calls += 1;
      // First attempt never settles (the queued-write case); second one lands.
      return calls === 1 ? new Promise<string>(() => {}) : Promise.resolve('ok');
    });
    const promise = saveWithRetry(write, { timeoutMs: 100, attempts: 2 });
    await vi.advanceTimersByTimeAsync(150);
    await expect(promise).resolves.toBe('ok');
    expect(write).toHaveBeenCalledTimes(2);
  });

  it('rejects with SaveTimeoutError when every attempt times out', async () => {
    vi.useFakeTimers();
    const write = vi.fn(() => new Promise<string>(() => {}));
    const promise = saveWithRetry(write, { timeoutMs: 100, attempts: 2 });
    const assertion = expect(promise).rejects.toBeInstanceOf(SaveTimeoutError);
    await vi.advanceTimersByTimeAsync(400);
    await assertion;
    expect(write).toHaveBeenCalledTimes(2);
  });

  it('does not retry a rejection — a refused write is an answer, not a timeout', async () => {
    const denied = new Error('permission-denied');
    const write = vi.fn().mockRejectedValue(denied);
    await expect(saveWithRetry(write, { timeoutMs: 1000, attempts: 2 })).rejects.toBe(denied);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('reports the attempt number before each try', async () => {
    const seen: number[] = [];
    const write = vi.fn().mockResolvedValue('ok');
    await saveWithRetry(write, { timeoutMs: 1000, onAttempt: (n) => seen.push(n) });
    expect(seen).toEqual([1]);
  });
});

describe('withTimeout', () => {
  it('rejects after the timeout when the promise never settles', async () => {
    vi.useFakeTimers();
    const promise = withTimeout(new Promise<string>(() => {}), 50);
    const assertion = expect(promise).rejects.toBeInstanceOf(SaveTimeoutError);
    await vi.advanceTimersByTimeAsync(60);
    await assertion;
  });

  it('passes a rejection through unchanged', async () => {
    const boom = new Error('boom');
    await expect(withTimeout(Promise.reject(boom), 1000)).rejects.toBe(boom);
  });
});
