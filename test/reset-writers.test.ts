import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * كاتبا التصفير لم يُنفّذهما اختبار قط: المهمة اليومية وحدها تشغّلهما، وهي
 * تعمل الليلة على أرصدة حقيقية. هنا يُثبَّت ما يكتبانه فعلاً.
 */
const state: any = { wallets: [] as any[], updates: [] as any[] };

vi.mock('@/src/lib/firebase-admin', () => ({
  adminDb: {
    collection: () => ({
      where: () => ({
        get: async () => {
          const docs = state.wallets.map((w: any) => ({
            ref: { id: w.id },
            data: () => w,
          }));
          return { size: docs.length, forEach: (fn: any) => docs.forEach(fn) };
        },
      }),
    }),
    batch: () => ({
      update: (ref: any, patch: any) => state.updates.push({ id: ref.id, patch }),
      commit: async () => {},
    }),
  },
  adminAuth: {},
}));

vi.mock('@/src/lib/logger', () => {
  const stub: any = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
  stub.child = () => stub;
  return { logger: stub };
});

describe('reset writers', () => {
  beforeEach(() => {
    state.wallets = [];
    state.updates = [];
  });

  it('daily reset refills the daily bucket to its limit', async () => {
    state.wallets = [{ id: 'u1', dailyBalance: 5, dailyLimit: 100, monthlyBalance: 40, monthlyLimit: 100 }];
    const { resetDailyCredits } = await import('@/src/lib/billing/reset-scheduler');
    const res = await resetDailyCredits();
    expect(res.usersReset).toBe(1);
    expect(state.updates[0].patch.dailyBalance).toBe(100);
    expect(state.updates[0].patch.dailyResetAt).toBeTruthy();
  });

  it('monthly reset refills the month and rolls the unused forward', async () => {
    state.wallets = [{ id: 'u1', monthlyBalance: 40, monthlyLimit: 100, rolledOverCredits: 10, dailyBalance: 0, dailyLimit: 100 }];
    const { resetMonthlyCredits } = await import('@/src/lib/billing/reset-scheduler');
    const res = await resetMonthlyCredits();
    expect(res.usersReset).toBe(1);
    expect(state.updates[0].patch.monthlyBalance).toBe(100);
    expect(state.updates[0].patch.rolledOverCredits).toBe(50);
  });

  it('monthly reset leaves a large rollover untouched', async () => {
    state.wallets = [{ id: 'u1', monthlyBalance: 100, monthlyLimit: 100, rolledOverCredits: 4900, dailyBalance: 0, dailyLimit: 100 }];
    const { resetMonthlyCredits } = await import('@/src/lib/billing/reset-scheduler');
    await resetMonthlyCredits();
    expect(state.updates[0].patch.rolledOverCredits).toBe(4900);
  });
});
