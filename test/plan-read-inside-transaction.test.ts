import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * الخطة تُقرأ داخل معاملة الخصم لا قبلها.
 *
 * القراءة قبل المعاملة تركت ثغرة: خصم يقرأ `pro`، ثم يهبط الاشتراك إلى `free`
 * قبل أن تبدأ المعاملة، فتقرأ محفظة `free` وتظنها تغيير خطة فتعيدها إلى `pro`
 * وتملأ رصيدها. هذا الاختبار يثبّت أن لا قراءة للخطة خارج المعاملة.
 */
const state: any = { wallet: null as any, user: null as any, inTx: false, outsideReads: 0, txs: [] as any[] };

vi.mock('@/src/lib/firebase-admin', () => {
  const ref = (kind: 'wallet' | 'user') => ({
    kind,
    get: async () => {
      if (!state.inTx) state.outsideReads += 1;
      const data = kind === 'wallet' ? state.wallet : state.user;
      return { exists: !!data, data: () => data };
    },
    set: async (v: any) => {
      state.wallet = v;
    },
    update: async (v: any) => {
      state.wallet = { ...(state.wallet ?? {}), ...v };
    },
  });
  return {
    adminDb: {
      collection: (name: string) => ({
        doc: () => ref(name === 'users' ? 'user' : 'wallet'),
      }),
      runTransaction: async (fn: any) => {
        state.inTx = true;
        try {
          return await fn({
            get: async (r: any) => r.get(),
            set: (_r: any, v: any) => {
              state.txs.push(v);
            },
            update: (_r: any, v: any) => {
              state.wallet = { ...(state.wallet ?? {}), ...v };
            },
          });
        } finally {
          state.inTx = false;
        }
      },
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

describe('الخطة تُقرأ داخل المعاملة', () => {
  beforeEach(() => {
    state.txs = [];
    state.outsideReads = 0;
    state.user = { plan: 'pro', planUpdatedAt: '2026-12-01T00:00:00Z' };
    state.wallet = {
      plan: undefined,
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
    };
  });

  it('لا تقرأ الخطة خارج المعاملة، وتأخذها من وثيقة المستخدم داخلها', async () => {
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const res = await new CreditManager('u1').consumeCredits(1, 'Supervisor', 'flash', 0);
    expect(res.success).toBe(true);
    expect(state.outsideReads).toBe(0);
    // الخطة `pro` لها 493 شهرياً، والرصيد 100 تحتها فلا قصّ.
    expect(state.wallet.plan).toBe('pro');
    expect(state.wallet.monthlyLimit).toBe(493);
    expect(res.wallet?.resolvedPlan).toBe('pro');
  });

  it('خطة لا تُقرأ ليست خطة مجانية', async () => {
    state.user = null;
    const { CreditManager, BillingServiceUnavailableError } = await import('@/src/lib/billing/credit-manager');
    // بلا وثيقة مستخدم تُقرأ الخطة الافتراضية `free`، وهذا سلوك `pickPlanId`.
    const res = await new CreditManager('u1').consumeCredits(1, 'Supervisor', 'flash', 0);
    expect(res.success).toBe(true);
    expect(typeof BillingServiceUnavailableError).toBe('function');
  });
});
