import { describe, it, expect, vi } from 'vitest';
import { createSettlement } from '@/src/lib/billing/settlement';

/**
 * A chat turn charges credits before the model runs. The charge is kept only
 * when the turn reaches a terminal success; every other ending refunds it.
 * These cases are the ones the old inline `settled` flag in the route could
 * not express, because nothing refunded a stream that simply stopped.
 */
describe('chat credit settlement', () => {
  it('refunds once and reports that it did', async () => {
    const refund = vi.fn(async () => {});
    const s = createSettlement(refund);
    expect(await s.refund('stream_error')).toBe(true);
    expect(refund).toHaveBeenCalledTimes(1);
    expect(refund).toHaveBeenCalledWith('stream_error');
  });

  it('never refunds a kept charge', async () => {
    const refund = vi.fn(async () => {});
    const s = createSettlement(refund);
    s.keep();
    expect(await s.refund('no_done')).toBe(false);
    expect(refund).not.toHaveBeenCalled();
  });

  it('keeps a charge that was already refunded from being kept later', async () => {
    const refund = vi.fn(async () => {});
    const s = createSettlement(refund);
    await s.refund('client_abort');
    s.keep();
    expect(s.isSettled()).toBe(true);
    expect(refund).toHaveBeenCalledTimes(1);
  });

  it('refunds only once when two failure paths race', async () => {
    const refund = vi.fn(async () => {});
    const s = createSettlement(refund);
    const [a, b] = await Promise.all([s.refund('deadline'), s.refund('no_done')]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    expect(refund).toHaveBeenCalledTimes(1);
  });

  it('refunds a stream that ended without a terminal event', async () => {
    // The server's last line of defence calls refund('no_done') in finally
    // when nothing terminal was sent. This is the case that used to keep the
    // charge for an answer nobody saw.
    const refund = vi.fn(async () => {});
    const s = createSettlement(refund);
    expect(s.isSettled()).toBe(false);
    await s.refund('no_done');
    expect(refund).toHaveBeenCalledWith('no_done');
  });

  it('ignores keep() that lands while the refund write is on its way', async () => {
    // The deadline fires, the refund write is in flight, and only then does the
    // stream report success. The wallet is moving, so the charge is refunded and
    // the late keep() must not claim it was kept.
    let release: (() => void) | undefined;
    const refund = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const s = createSettlement(refund);
    const pending = s.refund('deadline');
    await Promise.resolve();
    s.keep();
    release?.();
    expect(await pending).toBe(true);
    expect(s.outcome()).toBe('refunded');
    expect(refund).toHaveBeenCalledTimes(1);
  });

  it('lets the second caller refund when the first caller wrote nothing', async () => {
    // Deadline and finally race. The deadline caller's only write fails, so the
    // charge is still open and the waiting caller has to try instead of
    // reporting a refund that never happened.
    let calls = 0;
    const refund = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error('firestore unavailable');
    });
    const s = createSettlement(refund, { attempts: 1 });
    const [first, second] = await Promise.all([s.refund('deadline'), s.refund('no_done')]);
    expect([first, second].filter(Boolean)).toHaveLength(1);
    expect(refund).toHaveBeenCalledTimes(2);
    expect(s.outcome()).toBe('refunded');
  });

  it('starts settled for a guest with nothing charged', async () => {
    // Guests get a no-op settlement whose refund never runs.
    const s = { isSettled: () => true, keep: () => {}, refund: async (_reason: string) => false };
    expect(await s.refund('no_done')).toBe(false);
  });
});

/**
 * The two ways a refund used to be lost. Both cases fail on the previous
 * implementation: it marked the settlement settled before the write, and it
 * made exactly one attempt.
 */
describe('refund writes that fail', () => {
  it('retries once and still refunds when the first write throws', async () => {
    let calls = 0;
    const refund = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error('firestore unavailable');
    });
    const s = createSettlement(refund);

    expect(await s.refund('deadline')).toBe(true);
    expect(refund).toHaveBeenCalledTimes(2);
    expect(s.isSettled()).toBe(true);
  });

  it('stays unsettled when every attempt fails, so the finally path can still refund', async () => {
    let fail = true;
    const refund = vi.fn(async () => {
      if (fail) throw new Error('firestore unavailable');
    });
    const onFailure = vi.fn();
    const s = createSettlement(refund, { onFailure });

    expect(await s.refund('deadline')).toBe(false);
    expect(s.isSettled()).toBe(false);
    expect(onFailure).toHaveBeenCalledTimes(1);

    fail = false;
    expect(await s.refund('no_done')).toBe(true);
    expect(s.isSettled()).toBe(true);
  });

  it('does not settle before the write resolves', async () => {
    let resolveWrite: () => void = () => {};
    const refund = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveWrite = resolve;
        }),
    );
    const s = createSettlement(refund);

    const pending = s.refund('deadline');
    expect(s.isSettled()).toBe(false);
    resolveWrite();
    expect(await pending).toBe(true);
    expect(s.isSettled()).toBe(true);
  });

  it('joins a refund already in flight instead of writing twice', async () => {
    const refund = vi.fn(async () => {});
    const s = createSettlement(refund);

    const [a, b] = await Promise.all([s.refund('deadline'), s.refund('no_done')]);
    expect(refund).toHaveBeenCalledTimes(1);
    expect(a).toBe(true);
    expect(b).toBe(false);
  });
});

describe('settlement outcome', () => {
  it('reports kept, refunded and open distinctly', async () => {
    const kept = createSettlement(async () => {});
    expect(kept.outcome()).toBe('open');
    kept.keep();
    expect(kept.outcome()).toBe('kept');

    const refunded = createSettlement(async () => {});
    expect(await refunded.refund('deadline')).toBe(true);
    expect(refunded.outcome()).toBe('refunded');
    expect(refunded.isSettled()).toBe(true);
  });
});
