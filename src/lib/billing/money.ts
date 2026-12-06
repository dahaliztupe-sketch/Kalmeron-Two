/**
 * المال في المنتج بعملة واحدة: الجنيه المصري.
 *
 * التكلفة الداخلية تُحسب بالدولار (المزوّدون يسعّرون بالدولار)، لكن ما يراه
 * المستخدم مالاً يجب أن يكون بعملة سوقه. هذا الملف هو المكان الوحيد الذي
 * يعرف سعر التحويل، حتى لا يخترع كل سطح سعره الخاص.
 *
 * السعر مأخوذ من زوج السعر المعلن في خطة Starter (199 ج.م مقابل 7 دولار).
 * إن تغيّر التسعير يجب تغييره هنا مرة واحدة. لا يُستخدم هذا السعر في أي
 * حساب يُخصم من المستخدم: الخصم بالرصيد (رسائل)، لا بالمال.
 */
import { formatCurrency } from "@/src/lib/format/currency";

export const EGP_PER_USD = 199 / 7;

export function usdToEgp(usd: number): number {
  if (!Number.isFinite(usd)) return 0;
  return usd * EGP_PER_USD;
}

/** تكلفة بالدولار تُعرض للمستخدم بالجنيه، بصيغة واحدة في كل الشاشات. */
export function formatEgpFromUsd(usd: number, opts: { fractionDigits?: number } = {}): string {
  return formatCurrency(usdToEgp(usd), {
    currency: "EGP",
    locale: "ar",
    fractionDigits: opts.fractionDigits ?? 2,
  });
}
