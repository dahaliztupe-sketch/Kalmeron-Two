/**
 * تغيير الخطة على محفظة قائمة.
 *
 * القاعدة التي اختارها صاحب المنتج في 2026-12-07: الرصيد المدفوع لا يُحرَق عند
 * التخفيض. الفائض فوق حدّ الخطة الجديدة ينتقل إلى `rolledOverCredits`، فيبقى
 * قابلاً للاستهلاك بدل أن تمحوه تسوية الليل.
 *
 * قبل ذلك كان `Math.max(الرصيد، حدّ الخطة)` يرفع الرصيد عند الترقية ولا ينزله
 * أبداً عند التخفيض: محفظة مؤسس فيها 5,000 تصبح 5,000 بحدّ 100، فتُعرض 100/100
 * وتقصّها التسوية إلى 100 في الليلة نفسها. رصيد دُفع ثمنه يختفي بلا رسالة.
 */
import type { PlanId } from '@/src/lib/billing/plans';
import { getPlan } from '@/src/lib/billing/plans';
import { clampMonthly, monthlyCeiling } from '@/src/lib/billing/wallet-rules';

export interface WalletLike {
  dailyBalance?: number;
  monthlyBalance?: number;
  rolledOverCredits?: number;
  unlimited?: boolean;
}

export interface PlanTransition {
  dailyBalance: number;
  monthlyBalance: number;
  rolledOverCredits: number;
  dailyLimit: number;
  monthlyLimit: number;
  unlimited: boolean;
  /** الفائض الذي انتقل إلى الترحيل في هذه الخطوة، للاختبار وللسجل. */
  movedToRollover: number;
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export function planTransition(planId: PlanId, wallet: WalletLike): PlanTransition {
  const plan = getPlan(planId);
  const rolledBefore = num(wallet.rolledOverCredits);

  // خطة بلا حد: لا سقف ولا فائض، والأرصدة تبقى كما هي.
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

  // الحدّ الشهري من قاعدة واحدة (`monthlyCeiling`)، والفائض هو ما يتركه القصّ
  // عند الحدّ (`clampMonthly`). الحسابان كانا مكتوبين هنا مباشرة، والتبديل لا
  // يغيّر أي صف من جدول التوصيف في test/plan-transition-table.test.ts.
  const monthlyLimit = monthlyCeiling(planId);
  const dailyLimit = num(plan.dailyCredits);
  const monthlyBefore = num(wallet.monthlyBalance);
  const moved = Math.max(0, monthlyBefore - clampMonthly(monthlyBefore, planId));

  return {
    // الترقية تملأ الحدّ الجديد، والتخفيض يقصّ إلى الحدّ بعد ترحيل الفائض.
    monthlyBalance: monthlyLimit,
    dailyBalance: dailyLimit,
    rolledOverCredits: rolledBefore + moved,
    dailyLimit,
    monthlyLimit,
    unlimited: false,
    movedToRollover: moved,
  };
}
