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
import { clampMonthly } from '@/src/lib/billing/wallet-rules';

export interface WalletShape {
  plan?: string;
  unlimited?: boolean;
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

/** الخطط التي لها سلم رقمي. المؤسسات بلا حد، فلا تُلمس. */
const LADDER: PlanId[] = ['free', 'starter', 'pro', 'founder'];

export function reconcileWallet(planId: PlanId, wallet: WalletShape): ReconcileResult {
  const before = {
    monthlyLimit: wallet.monthlyLimit,
    monthlyBalance: wallet.monthlyBalance,
    dailyLimit: wallet.dailyLimit,
    dailyBalance: wallet.dailyBalance,
    rolledOverCredits: wallet.rolledOverCredits,
  };
  const plan = PLANS[planId];
  // بلا سلم (مؤسسات) أو محفظة بلا حد: لا شيء يُقصّ. التصفير هنا كان سيمحو رصيداً.
  if (!plan || plan.unlimited || wallet.unlimited || !LADDER.includes(planId)) {
    return {
      changed: false,
      before,
      after: {
        monthlyLimit: num(wallet.monthlyLimit),
        monthlyBalance: num(wallet.monthlyBalance),
        dailyLimit: num(wallet.dailyLimit),
        dailyBalance: num(wallet.dailyBalance),
        rolledOverCredits: num(wallet.rolledOverCredits),
      },
    };
  }
  const monthlyLimit = num(plan.monthlyCredits);
  const dailyLimit = num(plan.dailyCredits);
  const after = {
    monthlyLimit,
    // الحدّ من القاعدة الواحدة (wallet-rules)، والتقريب يبقى هنا لأنه شأن
    // الكتابة لا شأن القاعدة: `clampMonthly` يقصّ ولا يقرّب.
    monthlyBalance: clampMonthly(Math.round(num(wallet.monthlyBalance)), planId),
    dailyLimit,
    dailyBalance: clamp(num(wallet.dailyBalance), dailyLimit),
    // الترحيل لا يُقصّ عند حدّ الخطة: صار يحمل الفائض المدفوع عند التخفيض
    // (قرار صاحب المنتج، 2026-12-07). قصّه هنا كان سيمحو ما دفعه المستخدم في
    // الليلة التالية للتخفيض مباشرة.
    rolledOverCredits: Math.max(0, Math.round(num(wallet.rolledOverCredits))),
  };
  const changed =
    num(before.monthlyLimit) !== after.monthlyLimit ||
    num(before.monthlyBalance) !== after.monthlyBalance ||
    num(before.dailyLimit) !== after.dailyLimit ||
    num(before.dailyBalance) !== after.dailyBalance ||
    num(before.rolledOverCredits) !== after.rolledOverCredits;
  return { changed, before, after };
}
