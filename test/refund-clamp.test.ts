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

  it('records what landed in the row, not what was requested', async () => {
    // الرصيد عند السقف: الطلب رسالة شهرياً، والحركة صفر. الصفّ يقول صفراً
    // ويحفظ الطلب في حقل مستقل، فلا يقرأ محاسب زيادة لم تدخل.
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const result = await new CreditManager('u1').refundCredits(
      { daily: 0, monthly: 1, rollover: 0, unlimited: false } as never,
      'test',
    );
    expect(result.outcome).toBe('moved');
    expect(result.moved.amount).toBe(0);
    expect(state.tx[0].amount).toBe(0);
    expect(state.tx[0].monthlyRefunded).toBe(0);
    expect(state.tx[0].requestedAmount).toBe(1);
  });

  it('records the moved credit when the wallet has room', async () => {
    state.wallet = { ...baseWallet, monthlyBalance: 40, dailyBalance: 40 };
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const result = await new CreditManager('u1').refundCredits(
      { daily: 0, monthly: 1, rollover: 0, unlimited: false } as never,
      'test',
    );
    expect(result.moved.amount).toBe(1);
    expect(state.tx[0].amount).toBe(1);
    expect(state.tx[0].requestedAmount).toBe(1);
  });

  it('moves lifetimeConsumed by what landed, not by what was requested', async () => {
    // الرصيد عند السقف: الردّ صفر، فالرقم المشتقّ لا ينقص. قبل هذا كان ينقص
    // بمقدار الطلب فيصير أقل من الرصيد الفعلي.
    state.wallet = { ...baseWallet, monthlyBalance: 100, lifetimeConsumed: 1 };
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const clamped = await new CreditManager('u1').refundCredits(
      { daily: 0, monthly: 1, rollover: 0, unlimited: false } as never,
      'test',
    );
    expect(clamped.moved.amount).toBe(0);
    expect(state.wallet.lifetimeConsumed).toBe(1);

    // وفي الحالة العادية ينقص بمقدار الوحدة التي دخلت.
    state.wallet = { ...baseWallet, monthlyBalance: 40, lifetimeConsumed: 5 };
    const moved = await new CreditManager('u1').refundCredits(
      { daily: 0, monthly: 1, rollover: 0, unlimited: false } as never,
      'test',
    );
    expect(moved.moved.amount).toBe(1);
    expect(state.wallet.lifetimeConsumed).toBe(4);
  });

  it('reports a missing wallet as its own outcome instead of a zero refund', async () => {
    state.wallet = null;
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const result = await new CreditManager('u1').refundCredits(
      { daily: 0, monthly: 1, rollover: 0, unlimited: false } as never,
      'test',
    );
    expect(result.outcome).toBe('wallet_missing');
    expect(state.tx.length).toBe(0);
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
