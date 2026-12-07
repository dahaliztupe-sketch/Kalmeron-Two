/**
 * تسوية المحافظ القديمة على السلم الحالي.
 *
 * المشكلة: محافظ أُنشئت قبل تغيير السلم تحمل `monthlyLimit: 3000` ورصيداً
 * 2,875. لا أحد دفع مقابل 3,000 رسالة، فلا يجوز منحها: الرصيد المخزَّن يُقصّ
 * عند حدّ الخطة، لا يُرفَع إليه.
 *
 * العملية حسابية بحتة (بلا Firestore) حتى تُختبر، والسكربت يطبّقها. تكرار
 * التشغيل لا يغيّر شيئاً بعد المرة الأولى: النتيجة نفسها.
 */
import { PLANS, type PlanId } from '@/src/lib/billing/plans';

export interface WalletShape {
  plan?: string;
  dailyBalance?: number;
  dailyLimit?: number;
  monthlyBalance?: number;
  monthlyLimit?: number;
  rolledOverCredits?: number;
}

export interface ReconcileResult {
  changed: boolean;
  before: { monthlyLimit?: number; monthlyBalance?: number; dailyLimit?: number; dailyBalance?: number; rolledOverCredits?: number };
  after: { monthlyLimit: number; monthlyBalance: number; dailyLimit: number; dailyBalance: number; rolledOverCredits: number };
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function clamp(value: number, max: number): number {
  return Math.min(Math.max(0, Math.round(value)), max);
}

export function reconcileWallet(planId: PlanId, wallet: WalletShape): ReconcileResult {
  const plan = PLANS[planId] ?? PLANS.free;
  const monthlyLimit = num(plan.monthlyCredits);
  const dailyLimit = num(plan.dailyCredits);
  const after = {
    monthlyLimit,
    monthlyBalance: clamp(num(wallet.monthlyBalance), monthlyLimit),
    dailyLimit,
    dailyBalance: clamp(num(wallet.dailyBalance), dailyLimit),
    rolledOverCredits: clamp(num(wallet.rolledOverCredits), monthlyLimit),
  };
  const before = {
    monthlyLimit: wallet.monthlyLimit,
    monthlyBalance: wallet.monthlyBalance,
    dailyLimit: wallet.dailyLimit,
    dailyBalance: wallet.dailyBalance,
    rolledOverCredits: wallet.rolledOverCredits,
  };
  const changed =
    num(before.monthlyLimit) !== after.monthlyLimit ||
    num(before.monthlyBalance) !== after.monthlyBalance ||
    num(before.dailyLimit) !== after.dailyLimit ||
    num(before.dailyBalance) !== after.dailyBalance ||
    num(before.rolledOverCredits) !== after.rolledOverCredits;
  return { changed, before, after };
}
