/**
 * تصنيف فشل قراءة مستند المستخدم في Firestore.
 *
 * سبب وجود الملف: قراءة الملف الشخصي كانت تفشل أحياناً بلا أن نعرف السبب.
 * بلا رمز الخطأ لا نستطيع التمييز بين سباق على رمز الدخول (permission-denied
 * قبل تجديد الرمز) وبين خلل نقل (unavailable). هنا نستخرج الرمز ونقرّر هل
 * تستحق المحاولة مرة أخرى، كدالة نقية يمكن إثباتها بالاختبار.
 */

/** سقف زمني لقراءة مستند المستخدم في AuthContext. بعدها نعدّها فاشلة. */
export const AUTH_PROFILE_READ_TIMEOUT_MS = 10_000;

/**
 * الأكواد التي تعني "لم نصل إلى جواب" لا "الجواب لا".
 * permission-denied على جلسة مُستعادة غالباً رمز لم يُجدَّد بعد، وunavailable
 * انقطاع نقل مؤقت. deadline-exceeded هو رمزنا حين يتجاوز القراءة سقف الزمن.
 */
const RETRYABLE_CODES = new Set([
  "permission-denied",
  "unauthenticated",
  "unavailable",
  "deadline-exceeded",
  "cancelled",
  "internal",
  "resource-exhausted",
]);

/** رمز خطأ Firestore كما يصل، أو "deadline-exceeded" لمهلة عندنا. */
export function profileReadErrorCode(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;
  const code = (error as { code?: unknown }).code;
  if (typeof code === "string" && code.length > 0) return code;
  const name = (error as { name?: unknown }).name;
  if (name === "SaveTimeoutError") return "deadline-exceeded";
  return null;
}

/**
 * محاولة واحدة إضافية فقط: أي رمز قابل لإعادة المحاولة في المحاولة الأولى،
 * ولا إعادة محاولة بعد الثانية. رمز غير معروف لا يُعاد — نُظهر الخطأ بدل
 * أن نخفي الفشل الحقيقي وراء تكرار.
 */
export function shouldRetryProfileRead(code: string | null, attempt: number): boolean {
  if (attempt >= 2) return false;
  if (!code) return false;
  return RETRYABLE_CODES.has(code);
}

export interface ProfileReadEvent {
  type: "read_ok" | "read_failed" | "auth_state" | "token_refresh";
  attempt?: number;
  code?: string | null;
  ms?: number;
  signedIn?: boolean;
  source?: string;
  at?: number;
}

const DIAG_KEY = "kal_profile_diag";
const DIAG_MAX = 40;

/**
 * سجل تشخيصي صغير في sessionStorage: يجعل "كم قراءة فشلت وبأي رمز" قابلاً
 * للقياس من المتصفح بعد كل تحميل، بلا حساب ولا تخزين خارج الجهاز.
 */
export function recordProfileReadEvent(event: ProfileReadEvent): void {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    const raw = window.sessionStorage.getItem(DIAG_KEY);
    const list: ProfileReadEvent[] = raw ? (JSON.parse(raw) as ProfileReadEvent[]) : [];
    list.push({ ...event, at: Date.now() });
    window.sessionStorage.setItem(DIAG_KEY, JSON.stringify(list.slice(-DIAG_MAX)));
  } catch {
    /* diagnostics are best-effort and must never break auth */
  }
}

/**
 * سطر تشخيصي قصير لشاشة الخطأ: آخر فشل، بلا أي بيانات شخصية.
 * الغرض: الحادثة التالية تُقرأ من لقطة شاشة، بدل أن نبقى نخمّن بين سباق على
 * رمز الدخول وخلل نقل. لا يُعرض شيء حين لا يوجد فشل مسجّل.
 */
export function lastProfileFailureDetail(events: ProfileReadEvent[]): string | null {
  const last = [...events].reverse().find((e) => e.type === "read_failed");
  if (!last) return null;
  const parts: string[] = [];
  if (last.code) parts.push(last.code);
  if (typeof last.ms === "number") parts.push(`${last.ms} ms`);
  if (typeof last.attempt === "number") parts.push(`attempt ${last.attempt}`);
  return parts.length ? parts.join(" · ") : null;
}

export function readProfileReadEvents(): ProfileReadEvent[] {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return [];
    const raw = window.sessionStorage.getItem(DIAG_KEY);
    return raw ? (JSON.parse(raw) as ProfileReadEvent[]) : [];
  } catch {
    return [];
  }
}

/**
 * رمز فشل قراءة الملف عبر /api/me.
 *
 * الخادم يرسل { error } صريحاً (deadline-exceeded, unavailable, unauthenticated).
 * وإن لم يصل جسم مفهوم نحكم من رمز الحالة: 5xx يعني "لم نصل إلى جواب" فيستحق
 * محاولة، و4xx يعني أن الطلب نفسه لا يصلح فلا نُكرره.
 */
export function profileFetchErrorCode(status: number, bodyError: unknown): string {
  if (typeof bodyError === "string" && bodyError.length > 0) return bodyError;
  if (status >= 500) return "unavailable";
  if (status === 401 || status === 403) return "unauthenticated";
  if (status === 408) return "deadline-exceeded";
  return `http-${status}`;
}

/** هل هذا الرمز يعني "الجلسة لم تعد صالحة" فيستحق تجديد الرمز قبل المحاولة؟ */
export function isAuthCode(code: string | null): boolean {
  return code === "unauthenticated" || code === "permission-denied";
}
