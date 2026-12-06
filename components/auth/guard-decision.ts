/**
 * قرار AuthGuard كدالة نقية — حتى يمكن إثباته بالاختبار بلا متصفح.
 *
 * الترتيب الصحيح، وهو ما كان مكسوراً: انتظر انتهاء حالة الدخول، ثم انتظر نتيجة
 * قراءة مستند المستخدم، ولا تفترض "غير مكتمل الملف" إلا إذا نجحت القراءة وقالت
 * ذلك. فشل القراءة (شبكة، انتهاء صلاحية رمز، تعارض لحظي بعد كتابة) ليس جواباً،
 * وكان يُفسَّر سابقاً كـ"مستخدم جديد" فيُقذف مستخدم مستندُه سليم إلى /onboarding.
 */
export type GuardAction = "wait" | "login" | "onboarding" | "profile-error" | "render";

export interface GuardInput {
  /** حالة تسجيل الدخول نفسها لم تُحسم بعد. */
  loading: boolean;
  signedIn: boolean;
  requireProfile: boolean;
  /** قراءة مستند المستخدم ما زالت جارية. */
  dbUserLoading: boolean;
  /** وصل المستند فعلاً (لا يعني أنه مكتمل). */
  dbUserPresent: boolean;
  profileCompleted: boolean;
  /** القراءة فشلت بعد إعادة المحاولة — لا نعرف حالة الملف. */
  profileFetchFailed: boolean;
  /** أكمل المستخدم onboarding للتوّ والكتابة ما زالت في الطريق. */
  justOnboarded: boolean;
  /**
   * Firebase أبلغ عن مستخدم فارغ لكن نافذة الاستقرار لم تنتهِ بعد. خروج
   * مرشّح كهذا لا يُنقل المستخدم بسببه: الانتظار أرخص من قذفه إلى الدخول.
   */
  signedOutPending: boolean;
}

export function decideGuardAction(input: GuardInput): GuardAction {
  if (input.loading) return "wait";
  // خروج لم يستقر بعد ليس خروجاً: ننتظر بدل التنقّل.
  if (!input.signedIn) return input.signedOutPending ? "wait" : "login";
  if (!input.requireProfile) return "render";

  // لا قرار قبل أن تنتهي قراءة المستند: dbUser === null هنا لا يعني "جديد".
  if (input.dbUserLoading) return "wait";

  // ملف معروف ومكتمل: نرسمه حتى لو فشلت قراءة أحدث — البيانات التي بين أيدينا صحيحة.
  if (input.dbUserPresent && input.profileCompleted) return "render";

  // كتابة onboarding للتوّ: لا ترجع بالشخص إلى الشاشة التي جاء منها.
  if (input.justOnboarded) return "render";

  // فشل قراءة ≠ ملف ناقص. خطأ في مكانه مع إعادة محاولة، ولا تنقّل إلى صفحة
  // أخرى — لا onboarding ولا login — لأن التنقّل يخفي السبب ويبدّل الصفحة
  // تحت المستخدم.
  if (input.profileFetchFailed) return "profile-error";

  if (!input.dbUserPresent || !input.profileCompleted) return "onboarding";
  return "render";
}
