import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * كاتبا التصفير لم يُنفّذهما اختبار قط: المهمة اليومية وحدها تشغّلهما، وهي
 * تعمل الليلة على أرصدة حقيقية. هنا يُثبَّت ما يكتبانه فعلاً.
 */
const state: any = { wallets: [] as any[], updates: [] as any[], warnings: [] as any[] };

vi.mock('@/src/lib/firebase-admin', () => ({
  adminDb: {
    collection: () => ({
      where: () => ({
        get: async () => {
          const docs = state.wallets.map((w: any) => ({
            // `id` هنا لأن الكاتب يسجّل معرّف الوثيقة عند التخطي، والـ snapshot
            // الحقيقي يحمله إلى جانب `ref`.
            id: w.id,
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
  const stub: any = {
    info: () => {},
    warn: (payload: any) => state.warnings.push(payload),
    error: () => {},
    debug: () => {},
  };
  stub.child = () => stub;
  return { logger: stub };
});

describe('reset writers', () => {
  beforeEach(() => {
    state.wallets = [];
    state.updates = [];
    state.warnings = [];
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

/**
 * جدول توصيف: مخرَج الكاتب الحالي قبل تبديل حسابه بـ `wallet-rules.nextPeriod`.
 *
 * شرط المالك (2026-12-09): الجدول يُثبَّت أولاً، ويجب أن يمرّ كما هو بعد
 * التبديل. أي صفّ يتغيّر مخرجه يعود إليه، ولا تُعدَّل قيمته المتوقّعة لتصبح
 * الاختبار أخضر.
 */
describe('جدول توصيف لكاتب التصفير الشهري', () => {
  const MONTH = 2_592_000;
  // القيم المتوقّعة مكتوبة صراحةً: هي حصيلة صيغة اليوم، لا صيغة أُعيد اشتقاقها
  // في الاختبار (صيغة ثانية في الاختبار كانت ستُخفي الفرق الذي نبحث عنه).
  const rows: { name: string; wallet: any; monthly?: any; rollover?: any; skipped?: boolean }[] = [
    { name: 'محفظة فارغة', wallet: { monthlyBalance: 0, monthlyLimit: 100, rolledOverCredits: 0 }, monthly: 100, rollover: 0 },
    { name: 'بالضبط عند الحدّ', wallet: { monthlyBalance: 100, monthlyLimit: 100, rolledOverCredits: 0 }, monthly: 100, rollover: 100 },
    {
      name: 'تخفيض ومعه ترحيل كبير',
      wallet: { monthlyBalance: 100, monthlyLimit: 100, rolledOverCredits: 4_900 },
      monthly: 100,
      rollover: 4_900,
    },
    { name: 'ترحيل سالب', wallet: { monthlyBalance: 30, monthlyLimit: 100, rolledOverCredits: -50 }, monthly: 100, rollover: 30 },
    {
      name: 'شهري أكبر من الحدّ (سلم قديم)',
      wallet: { monthlyBalance: 2_872, monthlyLimit: 100, rolledOverCredits: 0 },
      monthly: 100,
      rollover: 200,
    },
    // حالة لا ينتجها أي كاتب (كل محفظة تُنشأ بحدّ). قرار صاحب المنتج 2026-12-09:
    // تُترك كما هي، وتُسجَّل، وتكمل بقيّة الحزمة — لا تُكتب صفراً ولا تُسقط الحزمة.
    { name: 'بلا حدّ شهري', wallet: { monthlyBalance: 40, rolledOverCredits: 0 }, skipped: true },
  ];

  it.each(rows)('$name: نفس ما يكتبه الكاتب اليوم', async ({ wallet, monthly, rollover, skipped }) => {
    state.wallets = [{ id: 'u1', ...wallet }];
    state.updates = [];
    state.warnings = [];
    const { resetMonthlyCredits } = await import('@/src/lib/billing/reset-scheduler');
    const before = Math.floor(Date.now() / 1000);
    const result = await resetMonthlyCredits();

    if (skipped) {
      // لا كتابة على هذه المحفظة، وسطر تحذير واحد بمعرّفها وحده.
      expect(state.updates).toHaveLength(0);
      expect(state.warnings).toHaveLength(1);
      expect(state.warnings[0].msg).toBe('monthly_reset_skipped_no_limit');
      expect(state.warnings[0].walletId).toBe('u1');
      expect(result.usersReset).toBe(0);
      return;
    }

    const patch = state.updates[0].patch;
    expect(result.usersReset).toBe(1);

    expect(patch.monthlyBalance).toBe(monthly);
    expect(patch.rolledOverCredits).toBe(rollover);
    // تاريخ التجدّد بعد شهر من الآن، لا تقويم شهر منفصل.
    expect(patch.monthlyResetAt.seconds - before).toBeGreaterThanOrEqual(MONTH - 5);
    expect(patch.monthlyResetAt.seconds - before).toBeLessThanOrEqual(MONTH + 5);
    expect(Object.keys(patch).sort()).toEqual(
      ['lastUpdated', 'monthlyBalance', 'monthlyResetAt', 'rolledOverCredits'].sort(),
    );
  });
});

/**
 * فحص ظلّ: `nextPeriod` مقابل صيغة الكاتب الحالية، على محافظ مولَّدة.
 *
 * يثبت أن التبديل لا يحرّك شيئاً على أي محفظة ينتجها المنتج فعلاً (حدّ شهري
 * موجود وعدد صحيح). الحالة الوحيدة التي تختلف — محفظة بلا حدّ شهري أصلاً —
 * ليست مولَّدة ولا تُخفى: هي في جدول التوصيف أعلاه، ومسجّلة كسؤال للمالك قبل
 * التبديل، لأن الكاتب اليوم يكتب فيها `undefined` (وهو ما ترفضه Firestore عند
 * commit) بينما `nextPeriod` يكتب صفراً.
 */
describe('فحص ظلّ: nextPeriod مقابل صيغة الكاتب', () => {
  it('يتطابقان على محافظ مولَّدة', async () => {
    const { nextPeriod } = await import('@/src/lib/billing/wallet-rules');
    const { nextRollover } = await import('@/src/lib/billing/rollover');
    let seed = 7;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    for (let i = 0; i < 500; i += 1) {
      const monthlyLimit = [100, 246, 999][rand(3)];
      const wallet = {
        monthlyBalance: rand(monthlyLimit * 2),
        monthlyLimit,
        rolledOverCredits: rand(5_000),
      };
      const old = {
        monthlyBalance: wallet.monthlyLimit,
        rolledOverCredits: nextRollover({
          rolledOverCredits: wallet.rolledOverCredits,
          unusedMonthly: wallet.monthlyBalance,
          monthlyLimit: wallet.monthlyLimit,
        }),
      };
      const now = 1_700_000_000 + rand(1_000_000);
      const next = nextPeriod(wallet, now);
      expect({ monthlyBalance: next.monthlyBalance, rolledOverCredits: next.rolledOverCredits }).toEqual(old);
      expect(next.resetAtSeconds).toBe(now + 2_592_000);
    }
  });
});

describe('قرار 2026-12-09: محفظة بلا حدّ لا تُسقط الحزمة', () => {
  it('المحافظ السليمة تُكتب، والمشوّهة تُترك وتُسجَّل، والعدد يقول الحقيقة', async () => {
    state.wallets = [
      { id: 'bad', monthlyBalance: 40, rolledOverCredits: 0 },
      { id: 'good', monthlyBalance: 40, monthlyLimit: 100, rolledOverCredits: 10 },
    ];
    state.updates = [];
    state.warnings = [];
    const { resetMonthlyCredits } = await import('@/src/lib/billing/reset-scheduler');
    const result = await resetMonthlyCredits();

    expect(state.updates).toHaveLength(1);
    expect(state.updates[0].id).toBe('good');
    expect(state.updates[0].patch.monthlyBalance).toBe(100);
    expect(state.updates[0].patch.rolledOverCredits).toBe(50);

    expect(state.warnings).toHaveLength(1);
    expect(state.warnings[0]).toEqual({ msg: 'monthly_reset_skipped_no_limit', walletId: 'bad' });
    // لا معرّف مستخدم آخر في السطر: معرّف وثيقة المحفظة وحده.
    expect(Object.keys(state.warnings[0]).sort()).toEqual(['msg', 'walletId']);

    expect(result.usersReset).toBe(1);
  });
});
