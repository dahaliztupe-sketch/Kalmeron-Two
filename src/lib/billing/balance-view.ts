/**
 * رقم واحد للرصيد في كل سطح: الحد من الإعداد، والمتبقي من العدّاد الذي يحجز
 * منه الخادم. لا رقم مخزَّن يغلب الإعداد.
 *
 * الشكوى التي وُلد منها الملف: بعد تغيير السلم إلى 100 للمجاني، ظلّت بطاقات
 * الرصيد تقول «من 3,000 رسالة» و«2,875» لأن `/api/user/credits` كان يفضّل
 * `monthlyLimit` المخزَّن في المحفظة على إعداد الخطة، بينما عدّاد المحادثة
 * (المنفَّذ فعلاً) يقول «41 من 100». رقمان لعملة واحدة.
 *
 * القاعدة هنا: المحفظة تُقرأ كفرق (كم بقي)، والحد الوحيد المسموح عرضه هو ما في
 * `PLANS`. وأي متبقٍّ شهري مخزَّن يُقصّ عند الحد، فلا يمكن أن يعرض سطح رقماً
 * أكبر من خطة لم تُبَع.
 *
 * الاستثناء الوحيد، والمهم: الرصيد المرحّل لا يُقصّ. هو رصيد دُفع ثمنه، والخصم
 * ينفقه كاملاً (`consumeCredits` يستهلك الشهري ثم المرحّل بلا سقف)، والتسوية
 * تُبقيه كما هو، وقرار 2026-12-07 أوقف اقتطاعه عمداً حتى لا يُحرق فائض تخفيض
 * في أول تصفير شهري. قصّه هنا كان آخر مكان يقتطعه: محفظة مؤسس فيها 4,900 في
 * الترحيل كانت تُعرض 200 إجمالاً، بينما المحفظة تسمح بـ 5,000، ورسالة الرفض
 * نفسها تقول 4,900. رقمان لعملة واحدة، من جديد. انظر test/balance-view.test.ts.
 */
import { PLANS, type PlanId } from '@/src/lib/billing/plans';

export interface StoredWalletLike {
  monthlyBalance?: number;
  monthlyLimit?: number;
  rolledOverCredits?: number;
}

export interface TurnBalanceLike {
  used: number;
  limit: number;
  remaining: number;
  available: boolean;
  /** تاريخ التجديد، حين يوفّره العدّاد. */
  resetsAt?: string;
}

export interface BalanceView {
  /** الحد المعروض: دائماً من الإعداد. */
  monthlyLimit: number;
  /** المتبقي: من العدّاد إن توفّر، وإلا من المحفظة مقصوصاً عند الحد. */
  monthlyBalance: number;
  /** رصيد مرحّل مخزَّن كما هو: لا يُقصّ عند حد الشهر (انظر أعلى الملف). */
  rolledOverCredits: number;
  total: number;
  /** من أين جاء المتبقي — للتشخيص فقط. */
  source: 'ledger' | 'wallet';
  /**
   * الرقم المخزَّن أكبر من حدّ الخطة، فالمعروض مقصوص. القصّ الصامت هو العيب:
   * محفظة على سلم قديم تحمل 2,872 بحدّ 3,000 تُعرض 100 ثابتة، فيظنّ صاحبها أن
   * عدّاده لا يتحرك. هذا العلم يجعل السطح يقول ذلك بدل أن يخفيه.
   */
  clamped: boolean;
  /** الرصيد المخزَّن كما هو، حين يختلف عن المعروض. */
  storedMonthly: number | null;
  /** الحدّ المخزَّن، حين يختلف عن حدّ الخطة. */
  storedLimit: number | null;
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** الحد الوحيد المسموح عرضه لخطة. */
export function planLimit(planId: PlanId): number {
  return num(PLANS[planId]?.monthlyCredits);
}

export function balanceView(
  planId: PlanId,
  turns: TurnBalanceLike | null | undefined,
  stored: StoredWalletLike | null | undefined,
): BalanceView {
  const limit = planLimit(planId);
  const ledgerOk = Boolean(turns && turns.available);
  const raw = ledgerOk ? num(turns?.remaining) : num(stored?.monthlyBalance);
  const monthlyBalance = clamp(raw, 0, limit);
  // لا قصّ: الرصيد المرحّل رصيد مدفوع ينفقه الخصم كاملاً. القصّ هنا كان يخفي
  // عن صاحبه رصيداً يملكه، ويخالف رسالة الرفض التي تعدّه كاملاً.
  const rolledOverCredits = Math.max(0, Math.round(num(stored?.rolledOverCredits)));
  const storedMonthly = stored ? num(stored.monthlyBalance) : null;
  const storedLimit = stored ? num(stored.monthlyLimit) : null;
  return {
    monthlyLimit: limit,
    monthlyBalance,
    rolledOverCredits,
    total: monthlyBalance + rolledOverCredits,
    source: ledgerOk ? 'ledger' : 'wallet',
    // القصّ يقع حين يتجاوز المخزَّن الحدّ. لا يُخفى بعد اليوم.
    clamped: raw > limit,
    storedMonthly,
    storedLimit,
  };
}
