import { describe, it, expect } from 'vitest';
import { planTransition, type PlanTransition, type WalletLike } from '@/src/lib/billing/plan-transition';
import { PLANS, PLAN_ORDER, getPlan, type PlanId } from '@/src/lib/billing/plans';

/**
 * فحص ظلّي (2026-12-09): الحساب القديم مكتوب هنا كما كان قبل التبديل، ويُقارن
 * بالتنفيذ الجديد على شبكة محافظ أوسع من جدول التوصيف. الغرض إثبات التكافؤ لا
 * تثبيت السلوك: لو اختلف صفّ واحد فالمخرجات تغيّرت، وهذا سبب للتوقّف لا لإعادة
 * ضبط القيمة المتوقعة.
 */
function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function legacyTransition(planId: PlanId, wallet: WalletLike): PlanTransition {
  const plan = getPlan(planId);
  const rolledBefore = num(wallet.rolledOverCredits);
  if (plan.unlimited) {
    return {
      dailyBalance: num(wallet.dailyBalance),
      monthlyBalance: num(wallet.monthlyBalance),
      rolledOverCredits: rolledBefore,
      dailyLimit: plan.dailyCredits,
      monthlyLimit: plan.monthlyCredits,
      unlimited: true,
      movedToRollover: 0,
    };
  }
  const monthlyLimit = num(plan.monthlyCredits);
  const dailyLimit = num(plan.dailyCredits);
  const monthlyBefore = num(wallet.monthlyBalance);
  const moved = Math.max(0, monthlyBefore - monthlyLimit);
  return {
    monthlyBalance: monthlyLimit,
    dailyBalance: dailyLimit,
    rolledOverCredits: rolledBefore + moved,
    dailyLimit,
    monthlyLimit,
    unlimited: false,
    movedToRollover: moved,
  };
}

const balances = [-10, 0, 1, 99, 100, 101, 245, 246, 247, 492, 493, 494, 1234, 1235, 1236, 2875, 5000, 999999];
const rollovers = [-5, 0, 7, 250];

describe('planTransition — فحص ظلّي مقابل الحساب القديم', () => {
  const cases: Array<{ planId: PlanId; wallet: WalletLike }> = [];
  for (const planId of PLAN_ORDER) {
    for (const monthlyBalance of balances) {
      for (const rolledOverCredits of rollovers) {
        cases.push({ planId, wallet: { monthlyBalance, dailyBalance: monthlyBalance, rolledOverCredits } });
      }
    }
  }

  it(`matches the old arithmetic on ${cases.length} wallets`, () => {
    const diffs = cases
      .map(({ planId, wallet }) => ({
        planId,
        wallet,
        before: legacyTransition(planId, wallet),
        after: planTransition(planId, wallet),
      }))
      .filter((c) => JSON.stringify(c.before) !== JSON.stringify(c.after));
    expect(diffs).toEqual([]);
  });

  it('keeps every plan in the grid at its own monthly ceiling', () => {
    for (const planId of PLAN_ORDER) {
      const plan = PLANS[planId];
      if (plan.unlimited) continue;
      const t = planTransition(planId, { monthlyBalance: 5000, dailyBalance: 5000, rolledOverCredits: 0 });
      expect(t.monthlyLimit).toBe(plan.monthlyCredits);
      expect(t.monthlyBalance).toBe(plan.monthlyCredits);
    }
  });
});
