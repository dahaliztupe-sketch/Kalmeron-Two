/**
 * ما يجب أن يقوله سطر السجل حين يُطلب ردّ رصيد.
 *
 * السبب: `app/api/chat/abort/route.ts` كان يكتب `amount: 1` في كل إيقاف، سواء
 * كان الخصم المسجَّل رسالة واحدة أو صفراً (دور زائر لا محفظة له) أو خطة
 * `unlimited` لا يُردّ عليها شيء أصلاً. سطر يقلّب رقمه ثابتاً لا يُدقَّق به: لا
 * يُعرف من السجل كم ردّاً وقع فعلاً، ولا كم إيقافاً لم يحرّك شيئاً.
 *
 * القاعدة التي يخدمها هذا: لا نُعلن ردّاً لم يقع. حين لا يُطلب من المحفظة شيء
 * يخرج السطر باسم مختلف (`credits_refund_skipped`) وبسببه، فيُقرأ السجل كما هو.
 *
 * حدّ معروف: `refundCredits` لا تُرجع شيئاً، فهي تتجاهل محفظة غير موجودة بصمت.
 * هذا السطر يقول ما طُلب من المحفظة، لا ما تحرّك فيها؛ والحالة الثانية تحتاج
 * قيمة إرجاع من `CreditManager`، وهي مسار مال يُتفق على شكله قبل كتابته.
 */
import type { ChargedBreakdown } from '@/src/lib/billing/credit-manager';

export interface RefundLogFields {
  /** مجموع ما سيُطلب ردّه: daily + monthly + rollover. */
  amount: number;
  daily: number;
  monthly: number;
  rollover: number;
  unlimited: boolean;
  /** true حين لا شيء يُطلب من المحفظة، فيُكتب سطر مختلف. */
  nothingToRefund: boolean;
  /** سبب عدم وجود شيء يُردّ، حين لا يوجد. */
  cause?: 'unlimited_plan' | 'nothing_charged';
}

export function refundLogFields(charged: ChargedBreakdown): RefundLogFields {
  const daily = Number(charged.daily) || 0;
  const monthly = Number(charged.monthly) || 0;
  const rollover = Number(charged.rollover) || 0;
  const unlimited = Boolean(charged.unlimited);
  const amount = daily + monthly + rollover;
  const nothingToRefund = unlimited || amount <= 0;
  return {
    amount: nothingToRefund ? 0 : amount,
    daily,
    monthly,
    rollover,
    unlimited,
    nothingToRefund,
    ...(nothingToRefund
      ? { cause: unlimited ? ('unlimited_plan' as const) : ('nothing_charged' as const) }
      : {}),
  };
}
