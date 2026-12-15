import { describe, it, expect } from 'vitest';
import { addCallUsage, emptyUsage } from '@/src/lib/billing/route-usage';

/**
 * عدّاد الاستهلاك لا ينقص.
 *
 * `addCallUsage` كانت تجمع `costUsd` كما وصل، فتكلفة سالبة (أو NaN من حساب
 * خاطئ عند المزوّد) تنقص المجموع المسجَّل، ثم يُكتب الرقم الناقص في
 * `usage_daily` ويُقرأ كأن المستخدم استهلك أقل.
 */
describe('addCallUsage', () => {
  it('counts the call but not a negative cost', () => {
    const acc = emptyUsage();
    addCallUsage(acc, { inputTokens: 10, outputTokens: 5, costUsd: -3 });
    expect(acc.calls).toBe(1);
    expect(acc.costUsd).toBe(0);
    expect(acc.pricedCalls).toBe(0);
  });

  it('ignores a non-finite cost', () => {
    const acc = emptyUsage();
    addCallUsage(acc, { costUsd: Number.NaN });
    expect(acc.costUsd).toBe(0);
    expect(acc.pricedCalls).toBe(0);
  });

  it('still counts a real cost', () => {
    const acc = emptyUsage();
    addCallUsage(acc, { inputTokens: 10, costUsd: 0.002 });
    expect(acc.costUsd).toBeCloseTo(0.002, 9);
    expect(acc.pricedCalls).toBe(1);
  });
});
