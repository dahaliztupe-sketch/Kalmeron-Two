/**
 * القصّ يظهر ولا يُخفى.
 *
 * العيب الذي كشفه سطر السجل في 2026-12-07: محفظة على سلّم قديم تحمل 2,872
 * بحدّ 3,000، والسطح يعرض min(2872, 100) = 100، فيرى صاحبها «100 من 100»
 * قبل كل سؤال وبعده ويظنّ أن عدّاده لا يتحرّك. القصّ نفسه لم يكن خطأً؛ الخطأ
 * أن يقع بلا إعلان. هذه الاختبارات تثبّت أن العرض يعلن الرقم المخزَّن حين
 * يختلف، وأن الوضع الطبيعي لا يطلق إنذاراً كاذباً.
 */
import { describe, it, expect } from 'vitest';
import { balanceView } from '@/src/lib/billing/balance-view';

describe('the clamp is visible', () => {
  it('an old-ladder wallet says so instead of hiding the stored number', () => {
    const view = balanceView('free', null, { monthlyBalance: 2872, monthlyLimit: 3000, rolledOverCredits: 0 });
    expect(view.monthlyBalance).toBe(100);
    expect(view.monthlyLimit).toBe(100);
    expect(view.clamped).toBe(true);
    expect(view.storedMonthly).toBe(2872);
    expect(view.storedLimit).toBe(3000);
  });

  it('a wallet inside its plan limit is not flagged', () => {
    const view = balanceView('free', null, { monthlyBalance: 41, monthlyLimit: 100, rolledOverCredits: 0 });
    expect(view.monthlyBalance).toBe(41);
    expect(view.clamped).toBe(false);
    expect(view.storedMonthly).toBe(41);
  });

  it('a ledger figure above the plan limit is flagged the same way', () => {
    const view = balanceView('free', { used: 0, limit: 3000, remaining: 2872, available: true }, null);
    expect(view.monthlyBalance).toBe(100);
    expect(view.clamped).toBe(true);
    expect(view.source).toBe('ledger');
  });

  it('the credits endpoint exposes the flag, so no surface has to guess', async () => {
    const { readFileSync } = await import('node:fs');
    const route = readFileSync('app/api/user/credits/route.ts', 'utf8');
    expect(route).toContain('legacy: view.clamped');
    expect(route).toContain('storedMonthly: view.storedMonthly');
    const ui = readFileSync('components/billing/BillingTab.tsx', 'utf8');
    expect(ui).toContain('data?.legacy');
  });
});
