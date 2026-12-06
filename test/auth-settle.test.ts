import { describe, expect, it } from "vitest";
import {
  AUTH_SIGNED_OUT_SETTLE_MS,
  shouldNavigateToLogin,
} from "@/src/lib/auth/auth-settle";
import { decideGuardAction } from "@/components/auth/guard-decision";

/**
 * في تشغيل عشرة تحميلات لـ/profile ظهر هذا التسلسل في تحميلين:
 * auth_state(signedIn=true) ثم signedIn=false ثم signedIn=true.
 * Firebase يبلّغ عن مستخدم فارغ في لحظة انتقال، وAuthGuard كان ينقل فوراً إلى
 * /auth/login، ثم تقود صفحة الدخول المستخدم المسجّل إلى /dashboard.
 *
 * هذه الاختبارات تثبّت القاعدة: خروج واحد لم يستقر ليس خروجاً، ولا تنقّل بسببه.
 */
const base = {
  loading: false,
  signedIn: false,
  requireProfile: true,
  dbUserLoading: false,
  dbUserPresent: false,
  profileCompleted: false,
  profileFetchFailed: false,
  justOnboarded: false,
  signedOutPending: false,
};

describe("a transient signed-out callback does not navigate", () => {
  it("waits while the signed-out state is unsettled, then navigates once it settles", () => {
    expect(decideGuardAction({ ...base, signedOutPending: true })).toBe("wait");
    expect(decideGuardAction({ ...base, signedOutPending: false })).toBe("login");
  });

  it("does not navigate to login when the session comes back in the same window", () => {
    // خروج مرشّح ثم عودة الجلسة: الحالة النهائية مسجّل دخول، ولا انتقال إطلاقاً.
    const duringTransient = decideGuardAction({ ...base, signedOutPending: true });
    const afterReturn = decideGuardAction({ ...base, signedIn: true, signedOutPending: false, dbUserPresent: true, profileCompleted: true });
    expect(duringTransient).toBe("wait");
    expect(afterReturn).toBe("render");
  });

  it("exposes a real settle window", () => {
    expect(Number.isFinite(AUTH_SIGNED_OUT_SETTLE_MS)).toBe(true);
    expect(AUTH_SIGNED_OUT_SETTLE_MS).toBeGreaterThanOrEqual(500);
    expect(AUTH_SIGNED_OUT_SETTLE_MS).toBeLessThanOrEqual(5_000);
  });

  it("agrees with the guard decision", () => {
    expect(shouldNavigateToLogin(false, true)).toBe(false);
    expect(shouldNavigateToLogin(false, false)).toBe(true);
    expect(shouldNavigateToLogin(true, true)).toBe(false);
  });
});
