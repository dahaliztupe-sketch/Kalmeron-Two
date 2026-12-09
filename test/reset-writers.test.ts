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
  const rows: { name: string; wallet: any; monthly: any; rollover: any }[] = [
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
    // حالة لا ينتجها أي كاتب (كل محفظة تُنشأ بحدّ)، لكنها في الجدول لأن سؤال
    // «ماذا يُكتب حين لا حدّ؟» هو بالضبط ما يتغيّر عند تبديل الحساب.
    { name: 'بلا حدّ شهري', wallet: { monthlyBalance: 40, rolledOverCredits: 0 }, monthly: undefined, rollover: 0 },
  ];

  it.each(rows)('$name: نفس ما يكتبه الكاتب اليوم', async ({ wallet, monthly, rollover }) => {
    state.wallets = [{ id: 'u1', ...wallet }];
    state.updates = [];
    const { resetMonthlyCredits } = await import('@/src/lib/billing/reset-scheduler');
    const before = Math.floor(Date.now() / 1000);
    await resetMonthlyCredits();
    const patch = state.updates[0].patch;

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
