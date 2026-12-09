/**
 * قواعد المحفظة في مكان واحد: هل يجوز أن يتجاوز الرصيد حدّ الخطة، وهل الترحيل
 * قابل للإنفاق، وماذا يعني تاريخ التجدّد.
 *
 * كانت هذه الأسئلة الثلاثة تُشتق في خمسة ملفات، وكلٌّ منها يقرّر بنفسه:
 * `credit-manager.ts` (الخصم والاسترداد)، `reset-scheduler.ts`،
 * `plan-transition.ts`، مسار الاسترداد في `app/api/chat/route.ts`،
 * و`reconcile.ts`. أخطاء يوم واحد (2026-12-07) كلها كانت حواف في هذه الأسئلة
 * نفسها: استرداد يرفع الرصيد فوق الحد، وتخفيض يحرق رصيداً مدفوعاً، وتصفير
 * شهري يأكل الترحيل. وموضع سادس، العرض في `balance-view.ts`، كان إلى اليوم
 * يقصّ الترحيل عند حدّ الشهر ويخالف ما ينفقه الخصم فعلاً (#647).
 *
 * الملف دالّات نقية فقط: لا Firestore، ولا وقت من الساعة، ولا كتابة. كل كاتب
 * يستدعيها بدل أن يعيد الحساب، فيصبح الخطأ غير قابل للتمثيل بدل أن يُرقّع
 * واحداً واحداً.
 *
 * ما لا يفعله هذا الملف عمداً: لا يغيّر ما يكتبه أي كاتب ولا ترتيبه، ولا يعطي
 * حقلاً معنى جديداً. التبديل يجري كاتباً واحداً في كل تغيير، مع اختبار توصيف
 * يثبّت مخرج الكاتب الحالي قبل التبديل.
 */
import { getPlan, type PlanId } from '@/src/lib/billing/plans';
import { nextRollover } from '@/src/lib/billing/rollover';

export interface WalletNumbers {
  monthlyBalance?: number | null;
  monthlyLimit?: number | null;
  rolledOverCredits?: number | null;
  unlimited?: boolean | null;
}

/** ما تستطيع المحفظة إنفاقه فعلاً، كما هو مخزَّن: لا قصّ ولا تقريب. */
export interface Spendable {
  monthly: number;
  rollover: number;
  total: number;
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/**
 * القاعدة 1: الحد الشهري الوحيد المسموح عرضه أو الكتابة عليه هو ما في الخطة.
 * الرصيد الشهري لا يتجاوزه أبداً؛ الفائض يذهب إلى الترحيل لا إلى الحرق.
 */
export function monthlyCeiling(planId: PlanId): number {
  return num(getPlan(planId)?.monthlyCredits);
}

/**
 * قصّ الرصيد الشهري عند الحدّ. لا تقريب هنا: التقريب شأن الكاتب الذي يخزّن،
 * وهذا القصّ هو القاعدة وحدها.
 */
export function clampMonthly(value: unknown, planId: PlanId): number {
  return Math.min(monthlyCeiling(planId), Math.max(0, num(value)));
}

/**
 * القاعدة 2: الترحيل قابل للإنفاق دائماً وبلا سقف، ويُستهلك بعد الشهري.
 * هذا ما ينفقه الخصم، وهو الرقم الذي يجب أن تقوله كل واجهة وكل رفض.
 */
export function spendable(wallet?: WalletNumbers | null): Spendable {
  const monthly = Math.max(0, num(wallet?.monthlyBalance));
  const rollover = Math.max(0, num(wallet?.rolledOverCredits));
  return { monthly, rollover, total: monthly + rollover };
}

export interface ChargeSplit {
  monthly: number;
  rollover: number;
  /** ما لم يكفِ الرصيد لتغطيته. صفر يعني أن الخصم يقع كاملاً. */
  shortfall: number;
}

/**
 * توزيع الخصم على الدلاء: الشهري أولاً لأنه الرقم الذي يراه المستخدم، ثم
 * الترحيل. الخطة غير المحدودة لا تصل إلى هنا: كاتبها يعود قبل التوزيع.
 */
export function splitCharge(wallet: WalletNumbers | null | undefined, amount: number): ChargeSplit {
  let remaining = Math.max(0, num(amount));
  const monthlyAvailable = Math.max(0, num(wallet?.monthlyBalance));
  const rolloverAvailable = Math.max(0, num(wallet?.rolledOverCredits));

  const monthly = Math.min(monthlyAvailable, remaining);
  remaining -= monthly;
  const rollover = Math.min(rolloverAvailable, remaining);
  remaining -= rollover;

  return { monthly, rollover, shortfall: remaining };
}

/**
 * سقف الردّ: **حدّ المحفظة المخزَّن**، لا حدّ الخطة. وهذا فرق مقصود.
 *
 * قرار المالك 2026-12-09: التبديل إلى القواعد يجب أن يكون بلا تغيير في السلوك،
 * ومحفظة على سلم قديم (حدّها المخزَّن 3,000 ورصيدها 2,875) دُفع مقابل رصيدها
 * فعلاً، فلا يجوز أن يُمنع عنها ردّ رسالة فشلت. لو قُصَّ الردّ عند حدّ الخطة
 * (100) لكان الردّ صفراً، وهو رفض ردّ حقيقي.
 *
 * الأثر المعروف، ومسجَّل في NEEDS_HUMAN البند 29: الردّ قد يرفع المحفظة إلى
 * 2,876، ثم تقصّها تسوية الليل إلى 100، فيظهر رصيد ويختفي. ذلك فعل التسوية لا
 * فعل الردّ، وإصلاحه تغيير في التسوية لا هنا.
 */
export function refundCeiling(
  currentMonthly: number,
  refundAmount: number,
  storedMonthlyLimit: unknown,
): number {
  const target = Math.max(0, num(currentMonthly)) + Math.max(0, num(refundAmount));
  const limit = num(storedMonthlyLimit);
  return limit > 0 ? Math.min(limit, target) : target;
}

/** مدة الدورة الشهرية كما يكتبها الجدول اليوم: ثلاثون يوماً بالثواني. */
export const MONTH_SECONDS = 2_592_000;

export interface NextPeriod {
  monthlyBalance: number;
  rolledOverCredits: number;
  /** الثواني التي يُكتب بها `monthlyResetAt` بعد هذه الدورة. */
  resetAtSeconds: number;
}

/**
 * القاعدة 3: التصفير الشهري يعيد الرصيد الشهري إلى الحدّ، ويضيف غير المستهلك
 * إلى الترحيل بسقف على الإضافة وحدها (٢× الحدّ)، ولا يقتطع ترحيلاً موجوداً.
 * القاعدة نفسها في `rollover.ts`؛ هذا الملف يجمعها مع بقيّة القواعد لا يكرّرها.
 */
export function nextPeriod(
  wallet: WalletNumbers | null | undefined,
  nowSeconds: number,
): NextPeriod {
  const monthlyLimit = num(wallet?.monthlyLimit);
  return {
    monthlyBalance: monthlyLimit,
    rolledOverCredits: nextRollover({
      rolledOverCredits: wallet?.rolledOverCredits,
      unusedMonthly: num(wallet?.monthlyBalance),
      monthlyLimit,
    }),
    resetAtSeconds: Math.floor(num(nowSeconds)) + MONTH_SECONDS,
  };
}
