import { describe, it, expect, vi } from 'vitest';
import { createAbortHandler } from '../src/lib/chat/abort-settlement';

/**
 * Behaviour of a stopped turn, not the presence of its code.
 *
 * The old coverage for this rule read route.ts as text and asserted that the
 * refund branch existed. It passed while the branch never ran in production:
 * the stream cancel callback is not called when a visitor disconnects mid
 * generation. These tests call the decision directly, with the trigger as an
 * argument, so "the path fired" is what is being checked.
 */
function harness(delivered: number, opts: { refundOk?: boolean } = {}) {
  const refund = vi.fn(async () => opts.refundOk ?? true);
  const keep = vi.fn();
  const log = vi.fn();
  const cleanup = vi.fn();
  let chars = delivered;
  const handle = createAbortHandler({
    deliveredChars: () => chars,
    maxRefundableChars: 200,
    settleRefund: refund,
    settleKeep: keep,
    cleanup,
    log,
  });
  return { handle, refund, keep, log, cleanup, setChars: (n: number) => (chars = n) };
}

describe('a stopped turn', () => {
  it('refunds a stop that landed before anything readable, from either signal', async () => {
    for (const via of ['request_signal', 'stream_cancel'] as const) {
      const h = harness(0);
      const res = await h.handle(via);
      expect(res).toEqual({ refunded: true, duplicate: false });
      expect(h.refund).toHaveBeenCalledWith('client_abort');
      expect(h.keep).not.toHaveBeenCalled();
      expect(h.log).toHaveBeenCalledWith(
        expect.objectContaining({ msg: 'chat_aborted', via, deliveredChars: 0, refundable: true }),
      );
    }
  });

  it('keeps the charge once a paragraph reached the screen', async () => {
    const h = harness(201);
    const res = await h.handle('request_signal');
    expect(res.refunded).toBe(false);
    expect(h.keep).toHaveBeenCalledTimes(1);
    expect(h.refund).not.toHaveBeenCalled();
    expect(h.log).toHaveBeenCalledWith(
      expect.objectContaining({ deliveredChars: 201, refundable: false }),
    );
  });

  it('treats the 200th character as still refundable', async () => {
    const h = harness(200);
    await h.handle('request_signal');
    expect(h.refund).toHaveBeenCalledTimes(1);
    expect(h.keep).not.toHaveBeenCalled();
  });

  it('settles once when both signals arrive', async () => {
    const h = harness(0);
    const first = await h.handle('request_signal');
    const second = await h.handle('stream_cancel');
    expect(first.duplicate).toBe(false);
    expect(second).toEqual({ refunded: false, duplicate: true });
    expect(h.refund).toHaveBeenCalledTimes(1);
    expect(h.log).toHaveBeenCalledTimes(1);
    expect(h.cleanup).toHaveBeenCalledTimes(1);
  });

  it('clears the deadline before settling, even if the settlement fails', async () => {
    const h = harness(0, { refundOk: false });
    const res = await h.handle('request_signal');
    expect(res.refunded).toBe(false);
    expect(h.cleanup).toHaveBeenCalledTimes(1);
  });
});
