/**
 * المال في المنتج: لا تحويل بين عملتين.
 *
 * أسعار الخطط تُعرض كما هي مضبوطة في كل عملة، ولا تُحوَّل من عملة إلى أخرى.
 * وتكاليف الاستخدام يفوترها المزوّد بالدولار، فتُعرض بالدولار مع تسمية العملة
 * حتى يوجد سعر صرف من المستخدم. وسعرٌ مشتق من زوج أسعار الخطتين ليس سعر صرف:
 * قد يكون السعر المحلي تسعيراً مقصوداً لا تحويلاً، فينتج رقماً خاطئاً بنسبة
 * كبيرة على كل أرقام المال في المنتج. رقم خاطئ بالجنيه أسوأ من رقم صحيح
 * بالدولار مسمّى.
 *
 * `EGP_PER_USD` هو الإعداد الوحيد: عندما يعطي المستخدم سعراً، يُكتب هنا ويظهر
 * المال بالجنيه في كل الشاشات من تلقاء نفسه. تركه null يعني: اعرض ما يفوتره
 * المزوّد وسمِّ عملته.
 */
import { formatCurrency, CURRENCY_LABEL_AR, type CurrencyCode } from "@/src/lib/format/currency";

/** سعر الصرف الذي يعطيه المستخدم. لا قيمة مشتقة، ولا قيمة افتراضية. */
export const EGP_PER_USD: number | null = null;

export interface CostView {
  text: string;
  currency: CurrencyCode;
  /** اسم العملة بالعربية، لِتُكتب بجانب الرقم عندما يقف وحده. */
  currencyName: string;
}

function costCurrency(): CurrencyCode {
  return EGP_PER_USD === null ? "USD" : "EGP";
}

/**
 * تكلفة مسجّلة بالدولار (كما يفوترها المزوّد) → ما يُعرض للمستخدم.
 * بلا سعر صرف: الرقم كما هو بالدولار، والعملة مسمّاة.
 */
export function formatCostFromUsd(
  usd: number,
  opts: { fractionDigits?: number } = {},
): CostView {
  const fractionDigits = opts.fractionDigits ?? 2;
  const currency = costCurrency();
  if (!Number.isFinite(usd)) {
    return { text: "—", currency, currencyName: CURRENCY_LABEL_AR[currency] };
  }
  const amount = EGP_PER_USD === null ? usd : usd * EGP_PER_USD;
  return {
    text: formatCurrency(amount, { currency, locale: "ar", fractionDigits }),
    currency,
    currencyName: CURRENCY_LABEL_AR[currency],
  };
}

export function formatCostTextFromUsd(usd: number, opts: { fractionDigits?: number } = {}): string {
  return formatCostFromUsd(usd, opts).text;
}

/** اسم عملة التكلفة الحالية، لِتُكتب في عنوان العمود أو أسفل الرقم. */
export function costCurrencyName(): string {
  return CURRENCY_LABEL_AR[costCurrency()];
}
