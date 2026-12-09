/**
 * جسم الرفض عند نفاد الرصيد، في مكان واحد.
 *
 * كان يُبنى ثلاث مرات: في `app/api/chat/route.ts`، و`app/api/council/route.ts`،
 * و`app/api/chat/stream/route.ts`. الأولان متطابقان حرفياً، والثالث ينقصه سطر
 * التجدّد والاقتراح، فالمستخدم يرى رفضين مختلفين للسبب نفسه حسب أي زر ضغط.
 *
 * وكانت الثلاثة لا ترسل رقماً واحداً يعرضه السطح: صفحة المحادثة تقرأ
 * `remainingBalance` (أو `balance`) من جسم الـ 402، ولم يكن أي مسار يكتبه،
 * فيظهر الشعار بلا رقم أبداً. الرقم الآن يُحسب من المحفظة التي قرأها الخصم
 * نفسه (`wallet.beforeMonthly` + `wallet.beforeRollover`)، وهو الرقم الذي
 * يحسبه الخصم في رسالته، فلا يختلف عن المعروض.
 */
export interface RefusalWalletLike {
  beforeMonthly?: number | null;
  beforeRollover?: number | null;
}

export interface CreditRefusalInput {
  message: string;
  resetsAt?: string;
  wallet?: RefusalWalletLike | null;
}

export interface CreditRefusalBody {
  error: 'Insufficient credits';
  code: 'credits_exhausted';
  message: string;
  resetsAt?: string;
  remainingBalance?: number;
  suggestion: string;
}

export const CREDIT_REFUSAL_SUGGESTION =
  'ترقية الحساب أو شراء أرصدة إضافية من صفحة الفوترة.';

const RESET_MARK = 'يتجدّد رصيدك';

/** ما تستطيع المحفظة إنفاقه فعلاً: الشهري ثم المرحّل، بلا قصّ. */
export function remainingSpendable(
  wallet?: RefusalWalletLike | null,
): number | undefined {
  const monthly = wallet?.beforeMonthly;
  const rollover = wallet?.beforeRollover;
  const known = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (!known(monthly) && !known(rollover)) return undefined;
  return (known(monthly) ? monthly : 0) + (known(rollover) ? rollover : 0);
}

export function creditRefusalBody(input: CreditRefusalInput): CreditRefusalBody {
  const resetsAt = input.resetsAt;
  // سطر التجدّد يُضاف مرة واحدة: رسالة الخصم لا تحمله اليوم، لكنها قد تحمله
  // غداً، وسطران عن التاريخ نفسه أسوأ من سطر واحد.
  const resetNote =
    resetsAt && !input.message.includes(RESET_MARK)
      ? ` يتجدّد رصيدك في ${resetsAt.slice(0, 10)}.`
      : '';
  const body: CreditRefusalBody = {
    error: 'Insufficient credits',
    code: 'credits_exhausted',
    message: input.message + resetNote,
    suggestion: CREDIT_REFUSAL_SUGGESTION,
  };
  if (resetsAt) body.resetsAt = resetsAt;
  const remaining = remainingSpendable(input.wallet);
  if (remaining !== undefined) body.remainingBalance = remaining;
  return body;
}
