import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * الردّ بعد التصفير كان يصنع رصيداً من لا شيء.
 *
 * التسلسل: خصم 1 عند 23:59 (الرصيد 99)، مهمة التصفير تعيده 100 عند 00:05،
 * ثم يفشل الدور فيُردّ الـ1 عند 00:06 فيصبح 101 والحد 100. المستخدم يرى
 * 101/100، وتسوية الليل تقصّه إلى 100 فيرى رصيداً اختفى بلا أن يستهلكه.
 */
const state: any = { wallet: null as any, tx: [] as any[] };

vi.mock('@/src/lib/firebase-admin', () => {
  const docRef = () => ({
    get: async () => ({ exists: !!state.wallet, data: () => state.wallet }),
    set: async (patch: any) => { state.wallet = { ...(state.wallet ?? {}), ...patch }; },
    update: async (patch: any) => { state.wallet = { ...(state.wallet ?? {}), ...patch }; },
  });
  return {
    adminDb: {
      collection: () => ({ doc: docRef }),
      runTransaction: async (fn: any) =>
        fn({
          get: async () => ({ data: () => state.wallet }),
          update: (_ref: any, patch: any) => {
            state.wallet = { ...(state.wallet ?? {}), ...patch };
          },
          set: (_ref: any, doc: any) => { state.tx.push(doc); },
        }),
    },
    adminAuth: {},
  };
});

vi.mock('@/src/lib/logger', () => {
  const stub: any = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
  stub.child = () => stub;
  return { logger: stub };
});

const baseWallet = {
  plan: 'free',
  dailyBalance: 100,
  dailyLimit: 100,
  monthlyBalance: 100,
  monthlyLimit: 100,
  rolledOverCredits: 0,
  lifetimeEarned: 100,
  lifetimeConsumed: 1,
  unlimited: false,
};

describe('refundCredits', () => {
  beforeEach(() => {
    state.wallet = { ...baseWallet };
    state.tx = [];
  });

  it('never pushes a bucket above its plan limit', async () => {
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    await new CreditManager('u1').refundCredits(
      { daily: 0, monthly: 1, rollover: 0, unlimited: false } as never,
      'test',
    );
    expect(state.wallet.monthlyBalance).toBe(100);
    expect(state.wallet.dailyBalance).toBe(100);
  });

  it('still returns the credit when the wallet has room', async () => {
    state.wallet = { ...baseWallet, monthlyBalance: 40, dailyBalance: 40 };
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    await new CreditManager('u1').refundCredits(
      { daily: 0, monthly: 1, rollover: 0, unlimited: false } as never,
      'test',
    );
    expect(state.wallet.monthlyBalance).toBe(41);
  });

  it('leaves rollover uncapped, because rollover is meant to accumulate', async () => {
    state.wallet = { ...baseWallet, rolledOverCredits: 500 };
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    await new CreditManager('u1').refundCredits(
      { daily: 0, monthly: 0, rollover: 1, unlimited: false } as never,
      'test',
    );
    expect(state.wallet.rolledOverCredits).toBe(501);
  });
});
