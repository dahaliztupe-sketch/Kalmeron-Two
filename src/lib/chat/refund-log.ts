/**
 * ما يجب أن يقوله سطر السجل حين يُطلب ردّ رصيد.
 *
 * السبب الأول (2026-12-08): `app/api/chat/abort/route.ts` كان يكتب `amount: 1`
 * في كل إيقاف، سواء كان الخصم المسجَّل رسالة أو صفراً أو خطة `unlimited`. سطر
 * ثابت الرقم لا يُدقَّق به.
 *
 * السبب الثاني (بعد قرار صاحب المنتج 22:04): `refundCredits` صارت تُرجع ما
 * تحرّك فعلاً، فصار السطر يوصف الحركة لا الطلب. وبقي ما كان صامتاً: محفظة يجب
 * أن توجد ولم توجد — وهي ليست «رُدّ صفراً» بل خلل قائم بذاته، له سطره واسمه،
 * ويُكتب على وثيقة الدور ليقرأه فحص الاتساق.
 *
 * هذا الملف وصفٌ فقط: لا يقرّر من يُردّ له ولا كم.
 */
import type { ChargedBreakdown, RefundResult } from '@/src/lib/billing/credit-manager';

export interface RefundLogFields {
  /** مجموع التفصيل المسجَّل على الدور: ما طُلب ردّه. */
  requestedAmount: number;
  /** ما تحرّك في المحفظة فعلاً. */
  amount: number;
  daily: number;
  monthly: number;
  rollover: number;
  unlimited: boolean;
  /** true حين لم يتحرّك شيء، فيُكتب سطر مختلف عن `credits_refunded`. */
  nothingToRefund: boolean;
  outcome: RefundResult['outcome'];
  /** خلل الردّ، حين وقع: محفظة غائبة. */
  anomaly?: 'wallet_missing';
  /** الخطة كما قرأتها المحفظة؛ غائبة حين لا محفظة. */
  plan?: string;
  /** سبب عدم تحرّك شيء، حين لا يتحرّك. */
  cause?: 'unlimited_plan' | 'nothing_charged';
}

export function refundLogFields(charged: ChargedBreakdown, result: RefundResult): RefundLogFields {
  const daily = Number(charged.daily) || 0;
  const monthly = Number(charged.monthly) || 0;
  const rollover = Number(charged.rollover) || 0;
  const requestedAmount = daily + monthly + rollover;
  const moved = result.moved;
  const amount = Number(moved?.amount) || 0;
  const cause: RefundLogFields['cause'] =
    result.outcome === 'unlimited'
      ? 'unlimited_plan'
      : result.outcome === 'nothing_charged'
        ? 'nothing_charged'
        : undefined;
  return {
    requestedAmount,
    amount,
    daily: Number(moved?.daily) || 0,
    monthly: Number(moved?.monthly) || 0,
    rollover: Number(moved?.rollover) || 0,
    unlimited: Boolean(charged.unlimited),
    nothingToRefund: result.outcome !== 'moved',
    outcome: result.outcome,
    ...(result.outcome === 'wallet_missing' ? { anomaly: 'wallet_missing' as const } : {}),
    ...(result.plan ? { plan: result.plan } : {}),
    ...(cause ? { cause } : {}),
  };
}
