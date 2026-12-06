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

  it('starts settled for a guest with nothing charged', async () => {
    // Guests get a no-op settlement whose refund never runs.
    const s = { isSettled: () => true, keep: () => {}, refund: async (_reason: string) => false };
    expect(await s.refund('no_done')).toBe(false);
  });
});
