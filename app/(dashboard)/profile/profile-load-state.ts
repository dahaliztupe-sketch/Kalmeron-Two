/**
 * حالة تحميل صفحة الملف الشخصي كدالة نقية.
 *
 * سبب وجود الملف: صفحة /profile كانت تُظهر "جاري تحميل بياناتك..." إلى الأبد.
 * كان التأثير يعود مبكراً بلا تغيير أي حالة (`if (!user?.uid || !db) return;`)
 * و`loading` يبدأ true، وقراءة Firestore لم تكن محدودة بزمن. فلا خطأ ولا نهاية،
 * وهذا أسوأ من رسالة خطأ.
 *
 * القاعدة الآن: التحميل ليس حالة نهائية أبداً. بلا جلسة، أو بفشل قراءة، النتيجة
 * خطأ مرئي مع إعادة محاولة — لا دوّار لا ينتهي.
 */
export type ProfileLoadError = "" | "session" | "read";

export type ProfileLoadState = "loading" | "ready" | "error-session" | "error-read";

/** سقف زمني لقراءة المستند. بعدها نعلن الفشل بدل الانتظار بلا نهاية. */
export const PROFILE_READ_TIMEOUT_MS = 10_000;

export function resolveProfileLoadState(input: {
  loading: boolean;
  /** uid + مقبض Firestore موجودان. */
  hasSession: boolean;
  error: ProfileLoadError;
}): ProfileLoadState {
  if (!input.hasSession) return "error-session";
  if (input.error === "session") return "error-session";
  if (input.error === "read") return "error-read";
  if (input.loading) return "loading";
  return "ready";
}
