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

  it('rolls over a refund that crossed the monthly reset instead of dropping it', async () => {
    // خصم من فترة سابقة، والتصفير الشهري وقع قبل الردّ: الفترة الجديدة رصيدها
    // كامل، فالسقف كان يمنع الردّ ويضيع الكريدت. الآن يُرحَّل: نفس الكريدت،
    // ولا يتجاوز الشهري حدّه.
    const chargedAt = new Date('2026-11-05T00:00:00Z').getTime();
    state.wallet = {
      ...baseWallet,
      monthlyBalance: 100,
      rolledOverCredits: 0,
      // الشهر الجديد بدأ بعد الخصم.
      monthlyResetAt: { toMillis: () => new Date('2026-12-05T00:00:00Z').getTime() },
    };
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const result = await new CreditManager('u1').refundCredits(
      { daily: 0, monthly: 5, rollover: 0, unlimited: false, periodResetAt: chargedAt } as never,
      'test',
    );
    expect(state.wallet.monthlyBalance).toBe(100);
    expect(state.wallet.rolledOverCredits).toBe(5);
    expect(result.moved.amount).toBe(5);
    expect(state.tx[0].rolloverRefunded).toBe(5);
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

/**
 * جدول توصيف لكاتب الردّ قبل تبديل سقفه بقاعدة `wallet-rules`.
 *
 * شرط المالك (2026-12-09): الجدول يُثبَّت أولاً، والقيم المتوقّعة مكتوبة هنا،
 * وأي صفّ يتغيّر مخرجه يعود إليه قبل التبديل. الصفوف تشمل ما يقرأه مسار
 * الإيقاف: ردّ بعد إيقاف، وردّ عند السقف، وردّ يقع بعد تصفير شهري، وحالات
 * `nothing_charged` و`unlimited` و`wallet_missing`.
 */
describe('جدول توصيف لكاتب الردّ', () => {
  const cases: {
    name: string;
    wallet: any;
    charged: any;
    expectOutcome: string;
    expectMonthly?: number;
    expectRollover?: number;
    expectMoved?: number;
  }[] = [
    {
      name: 'ردّ بعد إيقاف والمحفظة فيها مكان',
      wallet: { ...baseWallet, monthlyBalance: 40, dailyBalance: 40 },
      charged: { daily: 0, monthly: 1, rollover: 0, unlimited: false },
      expectOutcome: 'moved',
      expectMonthly: 41,
      expectMoved: 1,
    },
    {
      name: 'ردّ والمحفظة عند السقف',
      wallet: { ...baseWallet },
      charged: { daily: 0, monthly: 1, rollover: 0, unlimited: false },
      expectOutcome: 'moved',
      expectMonthly: 100,
      expectMoved: 0,
    },
    {
      name: 'ردّ يقع بعد تصفير شهري (المحفظة أُعيدت إلى الحدّ)',
      wallet: { ...baseWallet, monthlyBalance: 100, rolledOverCredits: 12 },
      charged: { daily: 0, monthly: 1, rollover: 0, unlimited: false },
      expectOutcome: 'moved',
      expectMonthly: 100,
      expectRollover: 12,
      expectMoved: 0,
    },
    {
      name: 'ردّ إلى محفظة على سلم قديم (حدّها المخزَّن 3,000)',
      wallet: { ...baseWallet, monthlyLimit: 3_000, monthlyBalance: 2_875, dailyLimit: 3_000, dailyBalance: 2_875 },
      charged: { daily: 0, monthly: 1, rollover: 0, unlimited: false },
      expectOutcome: 'moved',
      expectMonthly: 2_876,
      expectMoved: 1,
    },
    {
      name: 'ردّ إلى الترحيل',
      wallet: { ...baseWallet, monthlyBalance: 100 },
      charged: { daily: 0, monthly: 0, rollover: 1, unlimited: false },
      expectOutcome: 'moved',
      expectMonthly: 100,
      expectRollover: 1,
      expectMoved: 1,
    },
    {
      name: 'لا شيء يُردّ',
      wallet: { ...baseWallet },
      charged: { daily: 0, monthly: 0, rollover: 0, unlimited: false },
      expectOutcome: 'nothing_charged',
    },
    {
      name: 'خطة غير محدودة',
      wallet: { ...baseWallet },
      charged: { daily: 0, monthly: 0, rollover: 0, unlimited: true },
      expectOutcome: 'unlimited',
    },
  ];

  it.each(cases)('$name', async ({ wallet, charged, expectOutcome, expectMonthly, expectRollover, expectMoved }) => {
    state.wallet = { ...wallet };
    state.tx = [];
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const result = await new CreditManager('u1').refundCredits(charged as never, 'test');
    expect(result.outcome).toBe(expectOutcome);
    if (expectMonthly !== undefined) expect(state.wallet.monthlyBalance).toBe(expectMonthly);
    if (expectRollover !== undefined) expect(state.wallet.rolledOverCredits).toBe(expectRollover);
    if (expectMoved !== undefined) expect(result.moved.amount).toBe(expectMoved);
  });

  it('محفظة غائبة ليست ردّاً بصفر', async () => {
    state.wallet = null;
    state.tx = [];
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const result = await new CreditManager('u1').refundCredits(
      { daily: 0, monthly: 1, rollover: 0, unlimited: false } as never,
      'test',
    );
    expect(result.outcome).toBe('wallet_missing');
    expect(state.tx).toHaveLength(0);
  });
});
