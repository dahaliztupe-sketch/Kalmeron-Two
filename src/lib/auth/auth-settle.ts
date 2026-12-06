/**
 * Firebase يبلّغ عن مستخدم فارغ في لحظات الانتقال: استعادة جلسة عند فتح
 * الصفحة، أو تجديد رمز. في تشغيل عشرة تحميلات لـ/profile ظهر التسلسل
 * auth_state(signedIn=true) ثم signedIn=false ثم signedIn=true في تحميلين،
 * فقذف AuthGuard المستخدم إلى /auth/login ثم قادته صفحة الدخول إلى /dashboard.
 *
 * القاعدة: خروج واحد لم يُثبت بعد ليس خروجاً. ننتظر نافذة قصيرة، وإن عادت
 * الجلسة ألغينا الانتقال ولم يحدث أي تنقّل.
 */

/** كم ينتظر التطبيق قبل أن يصدّق أن الجلسة انتهت فعلاً. */
export const AUTH_SIGNED_OUT_SETTLE_MS = 1_500;

/** هل ننتقل إلى /auth/login؟ لا، ما دام الخروج مرشّحاً غير مستقر. */
export function shouldNavigateToLogin(signedIn: boolean, signedOutPending: boolean): boolean {
  return !signedIn && !signedOutPending;
}
