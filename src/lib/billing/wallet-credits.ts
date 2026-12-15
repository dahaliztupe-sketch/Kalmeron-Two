/**
 * رصيد الرسائل: مصدر واحد للرقم الذي يراه المستخدم في كل مكان.
 *
 * قبل هذا الملف كان الرقم يُحسب في كل سطح بطريقته: شريط الترويج يقسم
 * `dailyBalance / dailyLimit`، وشاشة الاستخدام تطرح الرصيد من الحد، وشاشة
 * الاستخدام نفسها ترسم «رصيداً» مشتقاً من التكلفة بالدولار (`cost * 1000`).
 * النتيجة رقم واحد بأربع قيم، وشريط يقول «3,000 / 100» لأن البسط مقيس بوحدة
 * والحد بوحدة أخرى.
 *
 * القرار: الرصيد يعني الرسائل، والمحفظة (`/api/user/credits`) هي كاتبه الوحيد.
 * لا يُشتق أي رصيد من التكلفة، والتكلفة تبقى مالاً في سطر التكلفة.
 */

export interface WalletLike {
  dailyBalance?: number;
  dailyLimit?: number;
  monthlyBalance?: number;
  monthlyLimit?: number;
  rolledOverCredits?: number;
  unlimited?: boolean;
}

export interface CreditView {
  unlimited: boolean;
  remainingToday: number;
  limitToday: number;
  usedToday: number;
  remainingMonth: number;
  /** الرصيد المُرحَّل من أشهر سابقة: قابل للإنفاق، وليس جزءاً من حدّ الخطة. */
  rolloverMonth: number;
  /** ما يمكن إنفاقه فعلاً هذا الشهر: الشهري + المُرحَّل. */
  spendableMonth: number;
  limitMonth: number;
  usedMonth: number;
  /** نسبة المستهلك من حد اليوم، 0-100. */
  usedTodayPct: number;
  /** نسبة المستهلك من الحد الشهري، 0-100. */
  usedMonthPct: number;
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function pct(used: number, limit: number): number {
  if (limit <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((used / limit) * 100)));
}

/** يحوّل المحفظة إلى الأرقام التي تُعرض. المصدر الوحيد: المحفظة. */
export function creditView(wallet: WalletLike | null | undefined): CreditView {
  const unlimited = Boolean(wallet?.unlimited);
  const limitToday = num(wallet?.dailyLimit);
  const remainingToday = num(wallet?.dailyBalance);
  const limitMonth = num(wallet?.monthlyLimit);
  const remainingMonth = num(wallet?.monthlyBalance);
  // الترحيل قابل للإنفاق (wallet-rules: يُستهلك بعد الشهري)، فإسقاطه من
  // المعروض يجعل رصيداً حقيقياً يقرأ صفراً: محفظة بـ0 شهري و250 مُرحّلة كانت
  // تُعرض «0 من 100» و«100 مستخدم».
  const rolloverMonth = Math.max(0, num(wallet?.rolledOverCredits));
  const spendableMonth = remainingMonth + rolloverMonth;
  const usedToday = Math.max(0, limitToday - remainingToday);
  const usedMonth = Math.max(0, limitMonth - remainingMonth);

  return {
    unlimited,
    remainingToday,
    limitToday,
    usedToday,
    remainingMonth,
    rolloverMonth,
    spendableMonth,
    limitMonth,
    usedMonth,
    usedTodayPct: pct(usedToday, limitToday),
    usedMonthPct: pct(usedMonth, limitMonth),
  };
}

/**
 * الرقم المخزَّن أكبر من حدّ الخطة الحالية، فالسطح يعرض الحدّ لا الرصيد.
 *
 * `/api/user/credits` يقول ذلك صراحةً في `legacy`، وكانت صفحة الاستخدام تُسقط
 * الحقل: صاحب محفظة على سلم قديم يرى 100 ثابتة ولا يعرف أن عدّاده الحقيقي أعلى
 * وأن المعروض مقصوص. القصّ الصامت هو العيب؛ هذا السطر يجعله مقروءاً.
 */
export function legacyBalanceNotice(legacy: unknown): string | null {
  if (legacy !== true) return null;
  return "رصيدك المخزَّن أكبر من حدّ خطتك الحالية، فالمعروض هنا مقصوص عند الحد. لا يعني ذلك أنك استهلكت الفرق.";
}

/** الصيغة الوحيدة لرقم الرصيد: أرقام لاتينية داخل نص عربي، بفواصل الآلاف. */
export function formatCredits(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return Math.round(value).toLocaleString("ar-EG-u-nu-latn");
}

/**
 * «٤٥ / ٢٠٠» — مستخدم / حد، بهذا الترتيب دائماً.
 *
 * العزل ثنائي الاتجاه (U+2066 … U+2069) ليس تزييناً: داخل فقرة عربية يعكس
 * المتصفح ترتيب الأرقام والفاصل فيظهر «200 / 45» بدل «45 / 200». ظهر هذا
 * مرتين على الشاشة («3,000 / 125» ثم «100 / 60») والنص نفسه كان صحيحاً.
 */
export function formatCreditPair(used: number, limit: number): string {
  return `\u2066${formatCredits(used)} / ${formatCredits(limit)}\u2069`;
}

/** نص الرصيد المتبقي كما يظهر في العدّاد والشريط: «١٢٣ رسالة اليوم». */
export function formatRemainingToday(view: CreditView): string {
  if (view.unlimited) return "غير محدود";
  return `${formatCredits(view.remainingToday)} رسالة اليوم`;
}

/** سطر توضيحي تحت الرقم: «من ٢٠٠ رسالة». */
export function formatLimitHint(view: CreditView): string {
  if (view.unlimited) return "بلا حد يومي";
  return `من ${formatCredits(view.limitToday)} رسالة`;
}
