import { describe, it, expect } from 'vitest';
import {
  MONTH_SECONDS,
  clampMonthly,
  monthlyCeiling,
  nextPeriod,
  refundCeiling,
  spendable,
  splitCharge,
} from '@/src/lib/billing/wallet-rules';

/**
 * القواعد الثلاث في مكان واحد، ومختبَرة على الحواف التي كلّفت يوماً كاملاً في
 * 2026-12-07: استرداد يرفع الرصيد فوق الحد، تخفيض يحرق رصيداً مدفوعاً، تصفير
 * شهري يأكل الترحيل.
 */
describe('القاعدة 1: الرصيد الشهري لا يتجاوز حدّ الخطة', () => {
  it('الحدّ من الخطة نفسها', () => {
    expect(monthlyCeiling('free')).toBe(100);
    expect(monthlyCeiling('starter')).toBe(246);
  });

  it('القصّ عند الحدّ وعند الصفر، ولا سالب', () => {
    expect(clampMonthly(2_872, 'free')).toBe(100);
    expect(clampMonthly(-40, 'free')).toBe(0);
    expect(clampMonthly(41, 'free')).toBe(41);
    expect(clampMonthly(undefined, 'free')).toBe(0);
    expect(clampMonthly(Number.NaN, 'free')).toBe(0);
  });
});

describe('القاعدة 2: الترحيل قابل للإنفاق بلا سقف', () => {
  it('محفظة مؤسس بعد التخفيض: 4,900 في الترحيل تُنفق كاملة', () => {
    expect(spendable({ monthlyBalance: 0, rolledOverCredits: 4_900 })).toEqual({
      monthly: 0,
      rollover: 4_900,
      total: 4_900,
    });
  });

  it('محفظة فارغة أو مجهولة تقرأ صفراً، لا سالباً', () => {
    expect(spendable(null)).toEqual({ monthly: 0, rollover: 0, total: 0 });
    expect(spendable({ monthlyBalance: -5, rolledOverCredits: -9 })).toEqual({
      monthly: 0,
      rollover: 0,
      total: 0,
    });
  });
});

describe('توزيع الخصم: الشهري ثم الترحيل', () => {
  it('الشهري وحده يكفي', () => {
    expect(splitCharge({ monthlyBalance: 10, rolledOverCredits: 500 }, 1)).toEqual({
      monthly: 1,
      rollover: 0,
      shortfall: 0,
    });
  });

  it('الشهري ينفد فيُكمل الترحيل', () => {
    expect(splitCharge({ monthlyBalance: 1, rolledOverCredits: 500 }, 3)).toEqual({
      monthly: 1,
      rollover: 2,
      shortfall: 0,
    });
  });

  it('لا رصيد: كل المبلغ نقص', () => {
    expect(splitCharge({ monthlyBalance: 0, rolledOverCredits: 0 }, 1)).toEqual({
      monthly: 0,
      rollover: 0,
      shortfall: 1,
    });
  });

  it('الترحيل وحده يكفي حين نفد الشهري', () => {
    expect(splitCharge({ monthlyBalance: 0, rolledOverCredits: 4_900 }, 1)).toEqual({
      monthly: 0,
      rollover: 1,
      shortfall: 0,
    });
  });
});

describe('القاعدة 3: معنى تاريخ التجدّد', () => {
  const now = 1_796_800_000;

  it('يعيد الشهري إلى الحدّ ويضيف غير المستهلك إلى الترحيل', () => {
    const next = nextPeriod({ monthlyBalance: 60, monthlyLimit: 100, rolledOverCredits: 0 }, now);
    expect(next.monthlyBalance).toBe(100);
    expect(next.rolledOverCredits).toBe(60);
    expect(next.resetAtSeconds).toBe(now + MONTH_SECONDS);
  });

  it('سقف الإضافة ٢× الحدّ، ولا يقتطع ترحيلاً موجوداً', () => {
    const next = nextPeriod({ monthlyBalance: 100, monthlyLimit: 100, rolledOverCredits: 4_900 }, now);
    expect(next.rolledOverCredits).toBe(4_900);
  });

  it('لا شيء مستهلك: لا زيادة في الترحيل', () => {
    const next = nextPeriod({ monthlyBalance: 0, monthlyLimit: 100, rolledOverCredits: 12 }, now);
    expect(next.rolledOverCredits).toBe(12);
  });
});

describe('سقف الردّ: حدّ المحفظة المخزَّن، لا حدّ الخطة', () => {
  it('محفظة على سلم قديم تحتفظ بردّها: 2,875 + 1 = 2,876', () => {
    expect(refundCeiling(2_875, 1, 3_000)).toBe(2_876);
  });

  it('لا يتجاوز الحدّ المخزَّن', () => {
    expect(refundCeiling(3_000, 1, 3_000)).toBe(3_000);
  });

  it('محفظة بلا حدّ مخزَّن: الردّ يمرّ كما هو', () => {
    expect(refundCeiling(40, 1, undefined)).toBe(41);
    expect(refundCeiling(40, 1, 0)).toBe(41);
  });
});
