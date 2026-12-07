import { describe, it, expect } from 'vitest';
import { nextRollover } from '@/src/lib/billing/rollover';
import { planTransition } from '@/src/lib/billing/plan-transition';
import { PLANS } from '@/src/lib/billing/plans';

/**
 * القرار «الرصيد المدفوع لا يُحرَق عند التخفيض» كان سيُلغى بعد ثلاثين يوماً:
 * السقف القديم (2× حدّ الخطة) في التصفير الشهري كان يقتطع الفائض المُرحّل.
 */
describe('nextRollover', () => {
  it('does not eat credits moved into rollover by a downgrade', () => {
    const free = PLANS.free;
    const moved = planTransition('free', { monthlyBalance: 5000, dailyBalance: 200, rolledOverCredits: 0 });
    const after = nextRollover({
      rolledOverCredits: moved.rolledOverCredits,
      unusedMonthly: moved.monthlyBalance,
      monthlyLimit: free.monthlyCredits,
    });
    expect(after).toBe(4900);
  });

  it('still caps the month-to-month addition', () => {
    expect(nextRollover({ rolledOverCredits: 50, unusedMonthly: 100, monthlyLimit: 100 })).toBe(150);
    expect(nextRollover({ rolledOverCredits: 190, unusedMonthly: 100, monthlyLimit: 100 })).toBe(200);
  });

  it('never reduces what is already there', () => {
    expect(nextRollover({ rolledOverCredits: 9000, unusedMonthly: 0, monthlyLimit: 100 })).toBe(9000);
  });

  it('treats missing numbers as zero', () => {
    expect(nextRollover({})).toBe(0);
    expect(nextRollover({ rolledOverCredits: null, unusedMonthly: null, monthlyLimit: null })).toBe(0);
  });
});
