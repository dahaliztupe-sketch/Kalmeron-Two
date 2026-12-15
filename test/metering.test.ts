import { describe, it, expect, vi } from 'vitest';

const usage: Record<string, any> = {};
const state: any = { commits: 0, failTierRead: false };
vi.mock('@/src/lib/firebase-admin', () => ({
  adminDb: {
    collection: (col: string) => ({
      doc: (id: string) => ({
        get: async () => {
          const k = `${col}/${id}`;
          if (col === 'workspaces' && state.failTierRead) throw new Error('firestore unavailable');
          return { exists: !!usage[k], data: () => usage[k] };
        },
        set: async (data: any) => {
          const k = `${col}/${id}`;
          const prev = usage[k] || {};
          // simulate FieldValue.increment
          for (const [key, val] of Object.entries(data)) {
            if (val && typeof val === 'object' && (val as any)._inc !== undefined) {
              prev[key] = (prev[key] || 0) + (val as any)._inc;
            } else {
              prev[key] = val;
            }
          }
          usage[k] = prev;
        },
      }),
    }),
    batch: () => {
      const ops: Array<() => Promise<void>> = [];
      return {
        set: (ref: any, data: any) => {
          ops.push(() => ref.set(data));
        },
        commit: async () => {
          state.commits += 1;
          for (const op of ops) await op();
        },
      };
    },
  },
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    increment: (n: number) => ({ _inc: n }),
    serverTimestamp: () => new Date(),
  },
}));

describe('metering', () => {
  it('records and checks quota for free tier', async () => {
    const { recordUsage, checkQuota, TIER_LIMITS } = await import('@/src/lib/billing/metering');
    await recordUsage({ workspaceId: 'ws-free', outputTokens: 1000, costUSD: 0.1 });
    const q = await checkQuota('ws-free');
    expect(q.ok).toBe(true);
    expect(q.tier).toBe('free');
    expect(q.limits).toEqual(TIER_LIMITS.free);
    expect(q.usage.monthlyTokens).toBe(1000);
  });

  it('blocks when daily runs exceed free tier', async () => {
    const { recordUsage, checkQuota, TIER_LIMITS } = await import('@/src/lib/billing/metering');
    for (let i = 0; i < TIER_LIMITS.free.dailyAgentRuns; i++) {
      await recordUsage({ workspaceId: 'ws-over', outputTokens: 10 });
    }
    const q = await checkQuota('ws-over');
    expect(q.ok).toBe(false);
    expect(q.reason).toBe('daily_agent_runs_exceeded');
  });
});

describe('metering writes', () => {
  it('writes the daily and monthly counters in one commit', async () => {
    const { recordUsage } = await import('@/src/lib/billing/metering');
    state.commits = 0;
    await recordUsage({ workspaceId: 'ws-atomic', outputTokens: 10, costUSD: 0.01 });
    expect(state.commits).toBe(1);
    const keys = Object.keys(usage).filter((k) => k.includes('ws-atomic'));
    expect(keys).toHaveLength(2);
  });

  it('never decreases a counter from a negative or non-numeric amount', async () => {
    const { recordUsage } = await import('@/src/lib/billing/metering');
    await recordUsage({ workspaceId: 'ws-neg', outputTokens: 100, costUSD: 0.1 });
    await recordUsage({
      workspaceId: 'ws-neg',
      outputTokens: -500,
      inputTokens: Number.NaN,
      costUSD: -1,
    });
    const daily = Object.entries(usage).find(([k]) => k.startsWith('usage_daily/ws-neg'))![1];
    expect(daily.totalTokens).toBe(100);
    expect(daily.costUSD).toBeCloseTo(0.1, 6);
  });

  it('an unreadable tier is an error, not the free plan', async () => {
    const { getWorkspaceTier, MeteringUnavailableError } = await import('@/src/lib/billing/metering');
    state.failTierRead = true;
    await expect(getWorkspaceTier('ws-x')).rejects.toBeInstanceOf(MeteringUnavailableError);
    state.failTierRead = false;
    await expect(getWorkspaceTier('ws-x')).resolves.toBe('free');
  });
});
