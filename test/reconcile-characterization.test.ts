import { describe, it, expect } from 'vitest';
import { reconcileWallet } from '@/src/lib/billing/reconcile';
import { clampMonthly, monthlyCeiling } from '@/src/lib/billing/wallet-rules';

/**
 * جدول توصيف لكاتب التسوية قبل تبديل قصّه بـ `wallet-rules.clampMonthly`.
 *
 * شرط المالك (2026-12-09): القيم المتوقّعة مكتوبة صراحةً هنا، ولا تُعدَّل
 * لتصبح الأخضر. أي صفّ يتغيّر مخرجه يعود إليه.
 */
const rows: { name: string; plan: any; wallet: any; after: any; changed: boolean }[] = [
  {
    name: 'محفظة فارغة',
    plan: 'free',
    wallet: { monthlyBalance: 0, monthlyLimit: 100, rolledOverCredits: 0 },
    after: { monthlyLimit: 100, monthlyBalance: 0, dailyLimit: 100, dailyBalance: 0, rolledOverCredits: 0 },
    // `changed` هنا يعني أن الحقول اليومية تُطبَّع أيضاً، لا أن الرصيد تحرّك.
    changed: true,
  },
  {
    name: 'بالضبط عند الحدّ',
    plan: 'free',
    wallet: { monthlyBalance: 100, monthlyLimit: 100, rolledOverCredits: 0 },
    after: { monthlyLimit: 100, monthlyBalance: 100, dailyLimit: 100, dailyBalance: 0, rolledOverCredits: 0 },
    changed: true,
  },
  {
    name: 'سلم قديم: 2,875 بحدّ 3,000',
    plan: 'free',
    wallet: { monthlyBalance: 2_875, monthlyLimit: 3_000, rolledOverCredits: 0 },
    after: { monthlyLimit: 100, monthlyBalance: 100, dailyLimit: 100, dailyBalance: 0, rolledOverCredits: 0 },
    changed: true,
  },
  {
    name: 'تخفيض ومعه ترحيل كبير',
    plan: 'free',
    wallet: { monthlyBalance: 0, monthlyLimit: 100, rolledOverCredits: 4_900 },
    after: { monthlyLimit: 100, monthlyBalance: 0, dailyLimit: 100, dailyBalance: 0, rolledOverCredits: 4_900 },
    changed: true,
  },
  {
    name: 'ترحيل سالب',
    plan: 'free',
    wallet: { monthlyBalance: 10, monthlyLimit: 100, rolledOverCredits: -50 },
    after: { monthlyLimit: 100, monthlyBalance: 10, dailyLimit: 100, dailyBalance: 0, rolledOverCredits: 0 },
    changed: true,
  },
  {
    name: 'رصيد كسري: التقريب جزء من الكتابة',
    plan: 'free',
    wallet: { monthlyBalance: 41.6, monthlyLimit: 100, rolledOverCredits: 3.4 },
    after: { monthlyLimit: 100, monthlyBalance: 42, dailyLimit: 100, dailyBalance: 0, rolledOverCredits: 3 },
    changed: true,
  },
  {
    name: 'خطة بلا سلم (مؤسسات): لا تُلمس',
    plan: 'enterprise',
    wallet: { monthlyBalance: 2_875, monthlyLimit: 3_000, rolledOverCredits: 0 },
    after: { monthlyLimit: 3_000, monthlyBalance: 2_875, dailyLimit: 0, dailyBalance: 0, rolledOverCredits: 0 },
    changed: false,
  },
  {
    name: 'محفظة غير محدودة: لا تُلمس',
    plan: 'free',
    wallet: { unlimited: true, monthlyBalance: 2_875, monthlyLimit: 3_000, rolledOverCredits: 0 },
    after: { monthlyLimit: 3_000, monthlyBalance: 2_875, dailyLimit: 0, dailyBalance: 0, rolledOverCredits: 0 },
    changed: false,
  },
];

describe('جدول توصيف لكاتب التسوية', () => {
  it.each(rows)('$name', ({ plan, wallet, after, changed }) => {
    const result = reconcileWallet(plan, wallet);
    expect(result.after).toEqual(after);
    expect(result.changed).toBe(changed);
  });
});

describe('فحص ظلّ: clampMonthly مقابل قصّ الكاتب', () => {
  it('يتطابقان على محافظ مولَّدة', () => {
    let seed = 11;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const oldClamp = (value: number, max: number) => Math.min(Math.max(0, Math.round(value)), max);
    for (let i = 0; i < 500; i += 1) {
      const planId = (['free', 'starter', 'pro', 'founder'] as const)[rand(4)];
      const value = rand(5_000) - 100;
      expect(clampMonthly(Math.round(value), planId)).toBe(oldClamp(value, monthlyCeiling(planId)));
    }
  });
});
