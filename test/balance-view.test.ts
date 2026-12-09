/**
 * رقم واحد للرصيد: الحد لا يأتي إلا من الإعداد.
 *
 * الشكوى: بطاقات الرصيد عرضت «من 3,000 رسالة» و«2,875» بينما عدّاد المحادثة
 * يقول «41 من 100»، لأن المحفظة المخزَّنة كانت تغلب الإعداد. هذا الملف يفشل
 * إن عاد أي سطح يقدر يعرض حدّاً ليس في `PLANS`.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PLANS, type PlanId } from '@/src/lib/billing/plans';
import { balanceView, planLimit } from '@/src/lib/billing/balance-view';

const PLANS_ORDER: PlanId[] = ['free', 'starter', 'pro', 'founder'];

/** محفظة قديمة: حدّها 3,000 من عصر ما قبل السلم. */
const STALE_WALLET = { monthlyLimit: 3000, monthlyBalance: 2875, rolledOverCredits: 0 };

describe('الحد لا يأتي إلا من الإعداد', () => {
  it('لكل خطة: الحد المعروض هو رصيدها في الإعداد', () => {
    for (const id of PLANS_ORDER) {
      expect(planLimit(id), id).toBe(PLANS[id].monthlyCredits);
      const view = balanceView(id, null, STALE_WALLET);
      expect(view.monthlyLimit, id).toBe(PLANS[id].monthlyCredits);
    }
  });

  it('محفظة مخزَّنة بحدّ 3,000 لا تُغيّر الحد المعروض', () => {
    const view = balanceView('free', { used: 59, limit: 100, remaining: 41, available: true }, STALE_WALLET);
    expect(view.monthlyLimit).toBe(100);
    expect(view.monthlyBalance).toBe(41);
  });

  it('متبقٍّ مخزَّن أكبر من الحد يُقصّ عند الحد، ولا يُمنح', () => {
    const view = balanceView('free', { used: 0, limit: 100, remaining: 100, available: false }, STALE_WALLET);
    expect(view.monthlyBalance).toBe(100);
    expect(view.source).toBe('wallet');
  });

  it('العدّاد هو المصدر حين يتوفّر، والمحفظة بديل مقصوص فقط', () => {
    const ledger = balanceView('free', { used: 59, limit: 100, remaining: 41, available: true }, STALE_WALLET);
    expect(ledger.source).toBe('ledger');
    expect(ledger.monthlyBalance).toBe(41);
  });

  it('الرصيد المرحّل لا يُقصّ عند حد الشهر، والإجمالي مجموعهما', () => {
    // قرار 2026-12-07: الرصيد المدفوع لا يُحرَق عند التخفيض، فينتقل إلى الترحيل.
    // قصّه عند العرض كان آخر مكان يقتطعه، ويخالف ما ينفقه الخصم فعلاً.
    const view = balanceView('starter', { used: 1, limit: 246, remaining: 245, available: true }, {
      monthlyBalance: 245,
      rolledOverCredits: 9_000,
    });
    expect(view.rolledOverCredits).toBe(9_000);
    expect(view.total).toBe(245 + 9_000);
  });

  it('المعروض يساوي ما تستطيع المحفظة إنفاقه: محفظة مؤسس بعد التخفيض', () => {
    // 4,900 في الترحيل بحدّ 100: الخصم ينفق 4,900، ورسالة الرفض تقول 4,900،
    // فيجب أن يقول السطح الرقم نفسه.
    const view = balanceView('free', { used: 100, limit: 100, remaining: 0, available: true }, {
      monthlyBalance: 0,
      monthlyLimit: 100,
      rolledOverCredits: 4_900,
    });
    expect(view.monthlyBalance).toBe(0);
    expect(view.rolledOverCredits).toBe(4_900);
    expect(view.total).toBe(4_900);
  });

  it('الترحيل السالب أو غير الرقمي يُقرأ صفراً', () => {
    const view = balanceView('free', null, { monthlyBalance: 10, rolledOverCredits: -50 });
    expect(view.rolledOverCredits).toBe(0);
  });

  it('لا متبقٍّ سالب', () => {
    const view = balanceView('free', { used: 140, limit: 100, remaining: -40, available: true }, null);
    expect(view.monthlyBalance).toBe(0);
  });
});

describe('المسار لا يفضّل حدّاً مخزَّناً', () => {
  it('/api/user/credits يبني الرصيد من balanceView', () => {
    const route = readFileSync('app/api/user/credits/route.ts', 'utf8');
    expect(route).toContain('balanceView(');
    // لا حد من المحفظة في الردّ.
    expect(route).not.toMatch(/monthlyLimit:\s*w\?\./);
    expect(route).not.toMatch(/dailyLimit:\s*w\?\./);
  });
});
