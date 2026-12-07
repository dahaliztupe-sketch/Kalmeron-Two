import { describe, it, expect } from 'vitest';
import { planTransition } from '@/src/lib/billing/plan-transition';
import { reconcileWallet } from '@/src/lib/billing/reconcile';
import { creditView } from '@/src/lib/billing/wallet-credits';
import { PLANS } from '@/src/lib/billing/plans';

/**
 * الرصيد المدفوع لا يُحرَق عند التخفيض (قرار صاحب المنتج، 2026-12-07).
 *
 * الحالة التي كشفت العطل: محفظة مؤسس فيها 5,000، ثم تخفيض إلى free بحدّ 100.
 * الكود القديم كتب 5,000 كما هي مع حدّ 100، فعرضت الشاشة 100/100، ثم قصّتها
 * تسوية الليل إلى 100. أربعة آلاف وتسعمائة رسالة دُفع ثمنها اختفت بلا رسالة.
 */
describe('planTransition', () => {
  const founder = PLANS.founder;
  const free = PLANS.free;
  const starter = PLANS.starter;

  it('moves the excess into rollover instead of deleting it', () => {
    const t = planTransition('free', {
      monthlyBalance: 5000,
      dailyBalance: founder.dailyCredits,
      rolledOverCredits: 0,
    });
    expect(t.monthlyBalance).toBe(free.monthlyCredits);
    expect(t.movedToRollover).toBe(5000 - free.monthlyCredits);
    expect(t.rolledOverCredits).toBe(5000 - free.monthlyCredits);
  });

  it('survives the reconcile that runs the same night', () => {
    const t = planTransition('free', { monthlyBalance: 5000, dailyBalance: 200, rolledOverCredits: 0 });
    const after = reconcileWallet('free', {
      plan: 'free',
      monthlyBalance: t.monthlyBalance,
      monthlyLimit: t.monthlyLimit,
      dailyBalance: t.dailyBalance,
      dailyLimit: t.dailyLimit,
      rolledOverCredits: t.rolledOverCredits,
    });
    expect(after.after.rolledOverCredits).toBe(5000 - free.monthlyCredits);
    expect(after.after.monthlyBalance).toBe(free.monthlyCredits);
  });

  it('leaves the display agreeing with the enforcer', () => {
    const t = planTransition('free', { monthlyBalance: 5000, dailyBalance: 200, rolledOverCredits: 0 });
    const view = creditView({
      monthlyBalance: t.monthlyBalance,
      monthlyLimit: t.monthlyLimit,
      dailyBalance: t.dailyBalance,
      dailyLimit: t.dailyLimit,
      unlimited: t.unlimited,
    });
    expect(view.usedMonth).toBe(0);
    expect(view.limitMonth).toBe(free.monthlyCredits);
    expect(view.remainingMonth).toBe(free.monthlyCredits);
    expect(t.rolledOverCredits).toBeGreaterThan(0);
  });

  it('still tops the balance up on an upgrade', () => {
    const t = planTransition('starter', { monthlyBalance: 100, dailyBalance: 100, rolledOverCredits: 7 });
    expect(t.monthlyBalance).toBe(starter.monthlyCredits);
    expect(t.rolledOverCredits).toBe(7);
    expect(t.movedToRollover).toBe(0);
  });

  it('does not touch an unlimited plan', () => {
    const t = planTransition('enterprise', { monthlyBalance: 42, dailyBalance: 3, rolledOverCredits: 5 });
    expect(t.unlimited).toBe(true);
    expect(t.monthlyBalance).toBe(42);
    expect(t.rolledOverCredits).toBe(5);
  });
});
