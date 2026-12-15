import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * الخصم يقول ماذا قرأ وماذا كتب.
 *
 * الشكوى 2026-12-07: سطر `chat_charge` يقول `success: true` و`monthly: 1`،
 * وبعد دقيقة يقرأ المستخدم 100 من 100. بين الخصم والقراءة يمكن أن يقع أحد
 * أمرين: الكتابة لم تصل، أو وصلت ثم ملأ شيء آخر الوثيقة. لا سطر في السجل كان
 * يفرّق بينهما، فيبقى كل تفسير تخميناً. هذا الملف يثبّت الرقم قبل والرقم بعد،
 * ويثبّت أن خصمين متتاليين ينزلان بالرصيد ولا يعودان إلى الحد.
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

describe('الخصم يعلن الرقم قبل والرقم بعد', () => {
  beforeEach(() => {
    state.txs = [];
    state.wallet = freshWallet();
  });

  it('خصم واحد من 100 يكتب 99 ويعلنها', async () => {
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const res = await new CreditManager('u1').consumeCredits(1, 'Supervisor', 'flash', 0);
    expect(res.success).toBe(true);
    expect(res.wallet?.beforeMonthly).toBe(100);
    expect(res.wallet?.afterMonthly).toBe(99);
    expect(res.wallet?.storedPlan).toBe('free');
    expect(res.wallet?.resolvedPlan).toBe('free');
    expect(state.wallet.monthlyBalance).toBe(99);
  });

  it('خصمان متتاليان ينزلان بالرصيد، ولا يعود إلى الحد بينهما', async () => {
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const mgr = new CreditManager('u1');
    const first = await mgr.consumeCredits(1, 'Supervisor', 'flash', 0);
    const second = await mgr.consumeCredits(1, 'Supervisor', 'flash', 0);
    expect(first.wallet?.afterMonthly).toBe(99);
    expect(second.wallet?.beforeMonthly).toBe(99);
    expect(second.wallet?.afterMonthly).toBe(98);
    expect(state.wallet.monthlyBalance).toBe(98);
  });

  it('وثيقة بخطة لا نعرفها تُقصّ عند حدّ خطتها وترحّل الفائض', async () => {
    // خطة قديمة أُعيدت تسميتها أو أُزيلت: الوثيقة تحمل رصيداً فوق حدّ أي خطة
    // معروفة و`unlimited` من زمن آخر. بلا هذا القصّ يبقى الرصيد 3000 بحدّ
    // 100، وتبقى `unlimited` تعطي دورات مجانية بلا نهاية.
    state.wallet = freshWallet({
      plan: 'legacy-plan',
      monthlyBalance: 3000,
      monthlyLimit: 3000,
      rolledOverCredits: 0,
      unlimited: true,
    });
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const res = await new CreditManager('u1').consumeCredits(1, 'Supervisor', 'flash', 0);
    expect(res.success).toBe(true);
    expect(state.wallet.monthlyLimit).toBe(100);
    expect(state.wallet.unlimited).toBe(false);
    expect(state.wallet.monthlyBalance).toBe(99);
    expect(state.wallet.rolledOverCredits).toBe(2900);
  });

  it('محفظة بلا حقل خطة لا تُملأ إلى الحد قبل كل خصم', async () => {
    // وثيقة قديمة قد لا تحمل `plan`. كان مسار «اختلفت الخطة» يعيد الملء إلى
    // الحد قبل الخصم، فيقرأ المستخدم 100 بعد كل خصم مهما استهلك.
    state.wallet = freshWallet({ plan: undefined, monthlyBalance: 97 });
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const res = await new CreditManager('u1').consumeCredits(1, 'Supervisor', 'flash', 0);
    expect(res.success).toBe(true);
    expect(res.wallet?.afterMonthly).toBe(96);
    expect(state.wallet.monthlyBalance).toBe(96);
  });
});
