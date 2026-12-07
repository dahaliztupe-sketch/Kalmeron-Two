/**
 * الدلو اليومي: بقيّة من حدّ ثانٍ لم يعد معروضاً.
 *
 * كان الحد اليومي رقماً معلناً في صفحة الأسعار («200 رسالة يومياً»)، فُنفّذ
 * ليطابق الوعد. ثم صار للمستخدم حدٌّ واحد: الشهري. صفحة الأسعار لم تعد تعد
 * برقم يومي، ودلو اليوم يساوي الحد الشهري في `PLANS`، فلا يمكن أن يمنع شيئاً
 * قبل أن ينفد الشهري. الكود يبقى لأنه داخل معاملة الخصم، وحذفه تغيير في مسار
 * الأرصدة لا يشتريه شيء الآن؛ و`daily-cap.test.ts` يثبّت أنه لا يسبق الشهري.
 *
 * التدوير lazy لأن cron إعادة التصفير قد لا يعمل (يحتاج CRON_SECRET): إن مرّ
 * وقت التصفير، يُعاد الرصيد إلى حده قبل أي قرار، فلا يحبس الدلو مستخدماً.
 */

/** أقصى مدة للدلو اليومي: 24 ساعة من آخر تصفير، كما يفعل reset-scheduler. */
export const DAILY_WINDOW_MS = 86_400_000;

export interface DailyBucketInput {
  dailyBalance?: number;
  dailyLimit?: number;
  /** وقت التصفير القادم بالمللي ثانية، أو null إن لم يكن معروفاً. */
  dailyResetAtMs?: number | null;
  unlimited?: boolean;
}

export interface DailyBucketState {
  dailyBalance: number;
  dailyResetAtMs: number | null;
  /** هل أُعيد الرصيد في هذه القراءة؟ */
  rolled: boolean;
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** يعيد الدلو اليومي إلى حده إن مرّ وقته. لا يمسّ الخطط غير المحدودة. */
export function rollDailyBucket(input: DailyBucketInput, nowMs: number): DailyBucketState {
  const limit = num(input.dailyLimit);
  const balance = num(input.dailyBalance);
  const resetAt = typeof input.dailyResetAtMs === 'number' ? input.dailyResetAtMs : null;

  if (input.unlimited) {
    return { dailyBalance: balance, dailyResetAtMs: resetAt, rolled: false };
  }
  // بلا وقت تصفير معروف: نثبّت وقتاً من الآن ولا نصرف رصيداً لم يُمنح.
  if (resetAt === null) {
    return { dailyBalance: balance, dailyResetAtMs: nowMs + DAILY_WINDOW_MS, rolled: false };
  }
  if (nowMs < resetAt) {
    return { dailyBalance: balance, dailyResetAtMs: resetAt, rolled: false };
  }
  return { dailyBalance: limit, dailyResetAtMs: nowMs + DAILY_WINDOW_MS, rolled: true };
}

export type DailyRefusal = 'daily_cap';

export interface DailyDecision {
  allowed: boolean;
  reason?: DailyRefusal;
  remaining: number;
  limit: number;
}

/**
 * هل يسمح الحد اليومي بهذا الخصم؟ يُطبَّق فقط حين يطلبه المستدعي
 * (`enforce: true`)، أي على مسار الرسائل الذي يعلن عنه الحد.
 */
export function dailyDecision(args: {
  enforce: boolean;
  unlimited: boolean;
  remaining: number;
  limit: number;
  amount: number;
}): DailyDecision {
  const remaining = num(args.remaining);
  const limit = num(args.limit);
  const amount = num(args.amount);
  if (!args.enforce || args.unlimited || amount <= 0) {
    return { allowed: true, remaining, limit };
  }
  if (remaining >= amount) return { allowed: true, remaining, limit };
  return { allowed: false, reason: 'daily_cap', remaining, limit };
}

/** نص الرفض: يقول الحد، ولا يعِد بساعة تجديد لا نضمنها. */
export function dailyCapMessage(limit: number): string {
  return `وصلت حدّك اليومي (${limit} رصيداً). رصيدك الشهري كما هو، ويتجدّد اليومي تلقائياً بعد 24 ساعة من آخر تجديد.`;
}
