import { describe, it, expect } from 'vitest';
import { planTransition, type WalletLike, type PlanTransition } from '@/src/lib/billing/plan-transition';
import type { PlanId } from '@/src/lib/billing/plans';

/**
 * جدول توصيف لـ`planTransition` قبل تبديل حساباته إلى `wallet-rules`.
 *
 * القيم المتوقعة مكتوبة هنا بالأرقام، لا مشتقّة في الاختبار. الغرض أن يمرّ
 * التبديل على هذا الجدول بلا تغيير في أي صف: نفس المخرجات، حقلاً بحقل.
 *
 * الحالة التي كشفها الجدول وقت كتابته (2026-12-07): محفظة مؤسس فيها 5,000
 * تُخفَّض إلى free، فكانت تكتب 5,000 بحدّ 100 وتقصّها التسوية في الليلة نفسها.
 * الصفّان C و H يثبّتان السلوك الحالي: الفائض ينتقل إلى الترحيل.
 *
 * ملاحظة على الخطة غير المحدودة (الصفّان G و L): `monthlyCredits` فيها صفر،
 * لكن الأرصدة تبقى كما هي، فلا قصّ ولا ترحيل.
 */
type Row = [label: string, planId: PlanId, wallet: WalletLike, expected: PlanTransition];

const rows: Row[] = [
  [
    'A. محفظة فارغة على free',
    'free',
    {},
    { dailyBalance: 100, monthlyBalance: 100, rolledOverCredits: 0, dailyLimit: 100, monthlyLimit: 100, unlimited: false, movedToRollover: 0 },
  ],
  [
    'B. بالضبط عند الحدّ (free، 100/100)',
    'free',
    { monthlyBalance: 100, dailyBalance: 100, rolledOverCredits: 0 },
    { dailyBalance: 100, monthlyBalance: 100, rolledOverCredits: 0, dailyLimit: 100, monthlyLimit: 100, unlimited: false, movedToRollover: 0 },
  ],
  [
    'C. تخفيض مع ترحيل قائم (founder 5,000 ← free)',
    'free',
    { monthlyBalance: 5000, dailyBalance: 1235, rolledOverCredits: 250 },
    { dailyBalance: 100, monthlyBalance: 100, rolledOverCredits: 5150, dailyLimit: 100, monthlyLimit: 100, unlimited: false, movedToRollover: 4900 },
  ],
  [
    'D. ترحيل سالب (founder 5,000 ← free)',
    'free',
    { monthlyBalance: 5000, dailyBalance: 1235, rolledOverCredits: -30 },
    { dailyBalance: 100, monthlyBalance: 100, rolledOverCredits: 4870, dailyLimit: 100, monthlyLimit: 100, unlimited: false, movedToRollover: 4900 },
  ],
  [
    'E. ترقية تملأ الحدّ (free 40 ← pro)',
    'pro',
    { monthlyBalance: 40, dailyBalance: 40, rolledOverCredits: 0 },
    { dailyBalance: 493, monthlyBalance: 493, rolledOverCredits: 0, dailyLimit: 493, monthlyLimit: 493, unlimited: false, movedToRollover: 0 },
  ],
  [
    'F. بالضبط عند الحدّ (founder، 1,235/1,235)',
    'founder',
    { monthlyBalance: 1235, dailyBalance: 1235, rolledOverCredits: 0 },
    { dailyBalance: 1235, monthlyBalance: 1235, rolledOverCredits: 0, dailyLimit: 1235, monthlyLimit: 1235, unlimited: false, movedToRollover: 0 },
  ],
  [
    'G. خطة غير محدودة لا تُمسّ',
    'enterprise',
    { monthlyBalance: 42, dailyBalance: 3, rolledOverCredits: 5 },
    { dailyBalance: 3, monthlyBalance: 42, rolledOverCredits: 5, dailyLimit: 0, monthlyLimit: 0, unlimited: true, movedToRollover: 0 },
  ],
  [
    'H. سلم قديم: 2,875 مخزّنة ← free',
    'free',
    { monthlyBalance: 2875, dailyBalance: 2875, rolledOverCredits: 0 },
    { dailyBalance: 100, monthlyBalance: 100, rolledOverCredits: 2775, dailyLimit: 100, monthlyLimit: 100, unlimited: false, movedToRollover: 2775 },
  ],
  [
    'I. ترقية من free إلى founder',
    'founder',
    { monthlyBalance: 100, dailyBalance: 100, rolledOverCredits: 0 },
    { dailyBalance: 1235, monthlyBalance: 1235, rolledOverCredits: 0, dailyLimit: 1235, monthlyLimit: 1235, unlimited: false, movedToRollover: 0 },
  ],
  [
    'J. تخفيض founder ← pro مع ترحيل 100',
    'pro',
    { monthlyBalance: 1235, dailyBalance: 1235, rolledOverCredits: 100 },
    { dailyBalance: 493, monthlyBalance: 493, rolledOverCredits: 842, dailyLimit: 493, monthlyLimit: 493, unlimited: false, movedToRollover: 742 },
  ],
  [
    'K. حقول NaN تُقرأ صفراً',
    'free',
    { monthlyBalance: Number.NaN, dailyBalance: Number.NaN, rolledOverCredits: Number.NaN },
    { dailyBalance: 100, monthlyBalance: 100, rolledOverCredits: 0, dailyLimit: 100, monthlyLimit: 100, unlimited: false, movedToRollover: 0 },
  ],
  [
    'L. خطة غير محدودة برصيد ضخم',
    'enterprise',
    { monthlyBalance: 999999, dailyBalance: 0, rolledOverCredits: 10 },
    { dailyBalance: 0, monthlyBalance: 999999, rolledOverCredits: 10, dailyLimit: 0, monthlyLimit: 0, unlimited: true, movedToRollover: 0 },
  ],
  [
    'M. رصيد شهري صفر مع ترحيل قائم (free)',
    'free',
    { monthlyBalance: 0, dailyBalance: 0, rolledOverCredits: 40 },
    { dailyBalance: 100, monthlyBalance: 100, rolledOverCredits: 40, dailyLimit: 100, monthlyLimit: 100, unlimited: false, movedToRollover: 0 },
  ],
  [
    'N. خطة غير معروفة تسقط إلى free',
    'nope' as PlanId,
    { monthlyBalance: 300, dailyBalance: 300, rolledOverCredits: 0 },
    { dailyBalance: 100, monthlyBalance: 100, rolledOverCredits: 200, dailyLimit: 100, monthlyLimit: 100, unlimited: false, movedToRollover: 200 },
  ],
];

describe('planTransition — جدول التوصيف', () => {
  it.each(rows)('%s', (_label, planId, wallet, expected) => {
    expect(planTransition(planId, wallet)).toEqual(expected);
  });

  it('covers every field of the result on every row', () => {
    const fields = Object.keys(planTransition('free', {})).sort();
    for (const [, , , expected] of rows) {
      expect(Object.keys(expected).sort()).toEqual(fields);
    }
  });
});
