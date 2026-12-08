import { describe, it, expect } from 'vitest';
import { claimAbortWithWait, ABORT_WAIT_ATTEMPTS } from '@/src/lib/chat/abort-wait';
import type { AbortClaim } from '@/src/lib/chat/turn-registry';

const noSleep = async () => {};

function scripted(verdicts: AbortClaim['verdict'][]) {
  let i = 0;
  const calls: number[] = [];
  const claim = async (): Promise<AbortClaim> => {
    calls.push(i);
    const v = verdicts[Math.min(i, verdicts.length - 1)];
    i += 1;
    return { verdict: v } as AbortClaim;
  };
  return { claim, calls };
}

describe('a stop waits for the record it is stopping', () => {
  it('refunds once the record appears, instead of answering not_found', async () => {
    const { claim, calls } = scripted(['not_found', 'not_found', 'refund']);
    const r = await claimAbortWithWait('t1', 'u1', { claim, sleep: noSleep });
    expect(r.verdict).toBe('refund');
    expect(calls.length).toBe(3);
  });

  it('gives up inside the bound and still answers not_found', async () => {
    const { claim, calls } = scripted(['not_found']);
    const r = await claimAbortWithWait('t1', 'u1', { claim, sleep: noSleep });
    expect(r.verdict).toBe('not_found');
    expect(calls.length).toBe(ABORT_WAIT_ATTEMPTS);
  });

  it('does not wait on a real answer', async () => {
    for (const v of ['too_late', 'already_settled', 'foreign', 'charge_unknown'] as const) {
      const { claim, calls } = scripted([v]);
      const r = await claimAbortWithWait('t1', 'u1', { claim, sleep: noSleep });
      expect(r.verdict).toBe(v);
      expect(calls.length).toBe(1);
    }
  });

  it('respects the wall-clock ceiling', async () => {
    const { claim } = scripted(['not_found']);
    let now = 0;
    const realNow = Date.now;
    Date.now = () => now;
    const sleep = async (ms: number) => {
      now += ms;
    };
    try {
      const r = await claimAbortWithWait('t1', 'u1', { claim, sleep });
      expect(r.waitedMs).toBeLessThanOrEqual(1000);
    } finally {
      Date.now = realNow;
    }
  });
});
