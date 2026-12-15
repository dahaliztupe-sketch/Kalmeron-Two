import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * مبلغ الخصم والردّ يجب أن يكون رقماً موجباً قبل أن تفتح أي معاملة.
 *
 * `NaN` يمرّ من كل مقارنة (`NaN <= 0` غير صحيح)، فيُكتب في الرصيد ويصير كل خصم
 * بعده بلا رفض؛ والمبلغ السالب يزيد الرصيد. وفي الردّ، دلو سالب واحد
 * (`rollover: -5` مع `monthly: 10`) يجعل المجموع موجباً فيمرّ الفحص القديم ثم
 * يُخصم من الترحيل أثناء ردّ. هذه الحالات كلها منعت من قبل أن تُكتب أي وثيقة.
 */
const state: any = { wallet: null as any, txs: [] as any[] };

vi.mock('@/src/lib/firebase-admin', () => {
  const docRef = () => ({
    get: async () => ({ exists: !!state.wallet, data: () => state.wallet }),
    set: async (patch: any) => {
      state.wallet = { ...(state.wallet ?? {}), ...patch };
    },
    update: async (patch: any) => {
      state.wallet = { ...(state.wallet ?? {}), ...patch };
    },
  });
  return {
    adminDb: {
      collection: () => ({ doc: docRef }),
      runTransaction: async (fn: any) =>
        fn({
          get: async () => ({ data: () => state.wallet }),
          update: (_r: any, patch: any) => {
            state.wallet = { ...(state.wallet ?? {}), ...patch };
          },
          set: (_r: any, doc: any) => {
            state.txs.push(doc);
          },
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

const RESET_AT = Date.parse('2027-01-05T00:00:00Z');

function freshWallet(overrides: Record<string, unknown> = {}) {
  return {
    plan: 'free',
    dailyBalance: 100,
    dailyLimit: 100,
    dailyResetAt: { toMillis: () => RESET_AT },
    monthlyBalance: 100,
    monthlyLimit: 100,
    monthlyResetAt: { toMillis: () => RESET_AT },
    rolledOverCredits: 0,
    lifetimeEarned: 100,
    lifetimeConsumed: 0,
    unlimited: false,
    ...overrides,
  };
}

describe('مبلغ الخصم غير الصالح لا يفتح معاملة', () => {
  beforeEach(() => {
    state.txs = [];
    state.wallet = freshWallet();
  });

  it('يرفض NaN', async () => {
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const res = await new CreditManager('u1').consumeCredits(Number.NaN, 'Supervisor', 'flash', 0);
    expect(res.success).toBe(false);
    expect(state.wallet.monthlyBalance).toBe(100);
    expect(Number.isNaN(state.wallet.lifetimeConsumed)).toBe(false);
    expect(state.txs).toHaveLength(0);
  });

  it('يرفض المبلغ السالب', async () => {
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const res = await new CreditManager('u1').consumeCredits(-5, 'Supervisor', 'flash', 0);
    expect(res.success).toBe(false);
    expect(state.wallet.monthlyBalance).toBe(100);
    expect(state.txs).toHaveLength(0);
  });

  it('وثيقة بلا حقل شهري تُقرأ صفراً لا NaN', async () => {
    state.wallet = freshWallet({ monthlyBalance: undefined });
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const res = await new CreditManager('u1').consumeCredits(1, 'Supervisor', 'flash', 0);
    expect(res.success).toBe(false);
    expect(Number.isNaN(state.wallet.monthlyBalance)).toBe(false);
  });
});

describe('الردّ لا يخصم أبداً', () => {
  beforeEach(() => {
    state.txs = [];
    state.wallet = freshWallet({ monthlyBalance: 0, rolledOverCredits: 50 });
  });

  it('دلو سالب في الردّ لا يمرّ', async () => {
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const res = await new CreditManager('u1').refundCredits(
      { daily: 0, monthly: 10, rollover: -5, unlimited: false },
      'test',
    );
    expect(res.outcome).toBe('nothing_charged');
    expect(state.wallet.rolledOverCredits).toBe(50);
    expect(state.wallet.monthlyBalance).toBe(0);
    expect(state.txs).toHaveLength(0);
  });
});
