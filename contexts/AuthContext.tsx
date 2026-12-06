"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  getAdditionalUserInfo,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  signOut as firebaseSignOut,
} from "firebase/auth";
import { auth, googleProvider, isFirebaseConfigured } from "@/src/lib/firebase";
import { withTimeout } from "@/src/lib/firestore/save-with-retry";
import {
  AUTH_PROFILE_READ_TIMEOUT_MS,
  isAuthCode,
  profileFetchErrorCode,
  profileReadErrorCode,
  recordProfileReadEvent,
  shouldRetryProfileRead,
} from "@/src/lib/auth/profile-read";
import { AUTH_SIGNED_OUT_SETTLE_MS } from "@/src/lib/auth/auth-settle";
import { reportClientError } from "@/src/lib/report-client-error";
import { toast } from "sonner";

// Resolved once at module-load. When false (mock-auth or missing
// NEXT_PUBLIC_FIREBASE_* env vars in CI / preview deploys), the provider
// renders an inert auth state so client pages like /auth/login, /auth/signup
// and /pricing don't crash into the global error boundary.
const FIREBASE_READY = isFirebaseConfigured();

/**
 * Tell the server this visitor just created an account, so the signup stage of
 * the funnel stops reading zero. Fire-and-forget: analytics must never block or
 * fail a sign-in, and the route is idempotent.
 */
async function markSignupIfNew(user: User): Promise<void> {
  try {
    const token = await user.getIdToken();
    await fetch('/api/auth/mark-signup', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    /* best-effort */
  }
}

// ─── DEV-ONLY test bypass ────────────────────────────────────────────────────
// When NEXT_PUBLIC_DEV_TEST_USER=1 is set (never in production), AuthProvider
// returns a fully-onboarded mock user so automated tests can exercise the
// dashboard and other protected pages without completing Google OAuth.
// IMPORTANT: remove this flag before any production deployment.
const DEV_TEST_USER =
  process.env.NEXT_PUBLIC_DEV_TEST_USER === "1" &&
  process.env.NODE_ENV !== "production";

const MOCK_DB_USER: DBUser = {
  uid: "dev-test-uid-001",
  email: "dev-test@kalmeron.test",
  name: "مؤسس تجريبي",
  company_name: "شركة الاختبار",
  startup_stage: "growth",
  industry: "تقنية المعلومات",
  governorate: "القاهرة",
  goals: ["زيادة المبيعات", "توسيع الفريق"],
  created_at: new Date(),
  profile_completed: true,
};

interface DBUser {
  uid: string;
  email: string;
  name?: string;
  company_name?: string;
  startup_stage?: string;
  industry?: string;
  governorate?: string;
  goals?: string[];
  // حقول يكتبها نموذج الملف الشخصي (camelCase) بجانب حقول onboarding
  // (snake_case). القراءة تقبل الاثنين حتى لا يظهر حقل فارغ بسبب اختلاف التسمية.
  displayName?: string;
  companyName?: string;
  role?: string;
  phone?: string;
  website?: string;
  bio?: string;
  stage?: string;
  created_at: any;
  profile_completed: boolean;
}

interface AuthContextType {
  user: User | null;
  dbUser: DBUser | null;
  loading: boolean;
  /**
   * `true` while we are still fetching the Firestore user document for the
   * currently signed-in user. Components that route based on
   * `dbUser.profile_completed` MUST wait for this to be `false` — otherwise
   * they will see `dbUser === null` and incorrectly treat the user as
   * not-onboarded, sending an existing user back through onboarding.
   */
  dbUserLoading: boolean;
  /**
   * `true` when the Firestore profile read failed (after one automatic
   * retry). A failed read is not an incomplete profile: guards must show a
   * retry instead of sending an existing user through onboarding.
   */
  dbUserError: boolean;
  /**
   * `true` حين أبلغ Firebase عن مستخدم فارغ ولم تنتهِ نافذة الاستقرار بعد.
   * الواجهة لا تنقل المستخدم إلى /auth/login في هذه الحالة: قد تعود الجلسة.
   */
  signedOutPending: boolean;
  /**
   * Sign in with Google. Pass `remember=false` to use session persistence
   * (the user is signed out automatically when they close the browser).
   * Defaults to `true` (persistent across browser restarts).
   */
  signInWithGoogle: (remember?: boolean) => Promise<void>;
  /**
   * Sign in with a full-page redirect instead of a popup. Some browsers and
   * in-app webviews open the popup but never hand the credential back, which
   * leaves the visitor on the login page with nothing to click. This is the
   * manual escape hatch for that case.
   */
  signInWithRedirectFlow: (remember?: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  refreshDBUser: () => Promise<void>;
  mergeDBUser: (patch: Partial<DBUser>) => void;
}

// SECURITY NOTE
// ──────────────
// Auth/session tokens are NEVER stored in localStorage in this app.
// The actual session credential is the Firebase ID token, which is held
// internally by the Firebase SDK in IndexedDB (HTTP-only-equivalent —
// not accessible to scripts on other origins) and on the server side as
// a Firebase session cookie sent with the `httpOnly`, `secure`, and
// `sameSite=lax` flags. See `src/lib/auth/session-cookie.ts`.
//
// The localStorage key below stores ONLY a non-sensitive UX preference
// ("remember me"), as "1" or "0". It is not a session token and cannot
// authenticate any request. This satisfies OWASP guidance on httpOnly
// cookies for session tokens while keeping the remembered-state UX.
const REMEMBER_KEY = "kal_remember_session";

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// ─── Mobile / in-app-browser detection ───────────────────────────────────
// signInWithPopup is unreliable on mobile (popups blocked, cancelled by user
// gesture loss, blank in in-app browsers like Telegram/WhatsApp). On those
// surfaces we fall back to signInWithRedirect which is the Firebase-recommended
// flow for mobile.
function shouldUseRedirect(): boolean {
  if (typeof window === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  // In-app browsers commonly seen in Egypt/MENA where popups silently fail.
  const isInApp =
    /FBAN|FBAV|Instagram|Twitter|Line|MicroMessenger|TikTok|WhatsApp|Telegram|Snapchat/i.test(
      ua
    );
  return isMobile || isInApp;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // ── DEV TEST BYPASS ──────────────────────────────────────────────────────
  // The mock lives in its own component so React hooks are never called
  // conditionally (react-hooks/rules-of-hooks). DEV_TEST_USER is a
  // build-time constant, so exactly one branch renders for the app's
  // lifetime and hook order stays stable.
  if (DEV_TEST_USER) {
    return <MockAuthProvider>{children}</MockAuthProvider>;
  }
  return <FirebaseAuthProvider>{children}</FirebaseAuthProvider>;
}

function MockAuthProvider({ children }: { children: React.ReactNode }) {
  const mockCtx: AuthContextType = {
    user: { uid: MOCK_DB_USER.uid, displayName: MOCK_DB_USER.name ?? null, email: MOCK_DB_USER.email, emailVerified: true, getIdToken: async () => "dev-test-token" } as unknown as User,
    dbUser: MOCK_DB_USER,
    loading: false,
    dbUserLoading: false,
    dbUserError: false,
    signedOutPending: false,
    signInWithGoogle: async () => {},
    signInWithRedirectFlow: async () => {},
    signOut: async () => {},
    refreshDBUser: async () => {},
    mergeDBUser: () => {},
  };
  return <AuthContext.Provider value={mockCtx}>{children}</AuthContext.Provider>;
}

type ProfileFetch =
  | { ok: true; profile: DBUser; created: boolean; ms: number }
  | { ok: false; code: string | null; ms: number };

/**
 * قراءة ملف المستخدم من الخادم (/api/me) بدل Firestore من المتصفح.
 *
 * السبب: قراءة Firestore من العميل لم تكن تعود أحياناً خلال 10 ثوان — خمسة من
 * عشرة تحميلات لـ/profile انتهت بخطأ بسببها. الخادم يتحقق من الرمز ويقرأ
 * المستند بمفاتيح الإدارة، والنتيجة تُخزَّن في السياق للجلسة.
 */
async function fetchProfileFromServer(
  currentUser: User,
  attempt: number,
  source: "initial" | "refresh",
): Promise<ProfileFetch> {
  const startedAt = Date.now();
  const where = source === "refresh" ? "auth:refreshDBUser" : "auth:fetchOrCreateDBUser";
  try {
    const token = await withTimeout(currentUser.getIdToken(), AUTH_PROFILE_READ_TIMEOUT_MS);
    const res = await withTimeout(
      fetch("/api/me", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
      AUTH_PROFILE_READ_TIMEOUT_MS,
    );
    const ms = Date.now() - startedAt;
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
      const code = profileFetchErrorCode(res.status, body?.error);
      recordProfileReadEvent({ type: "read_failed", attempt, code, ms, source });
      console.error("[profile-read] failed", { code, attempt, ms, source, status: res.status });
      reportClientError(new Error(`profile-fetch ${res.status} ${code}`), where, {
        code,
        attempt,
        ms,
        status: res.status,
      });
      return { ok: false, code, ms };
    }
    const body = (await res.json()) as { profile?: DBUser; created?: boolean };
    recordProfileReadEvent({ type: "read_ok", attempt, ms, source });
    return {
      ok: true,
      profile: (body.profile ?? {}) as DBUser,
      created: Boolean(body.created),
      ms,
    };
  } catch (error) {
    const ms = Date.now() - startedAt;
    // مهلة عندنا تُترجم إلى deadline-exceeded، وانقطاع الشبكة إلى unavailable.
    const code = profileReadErrorCode(error) ?? "unavailable";
    recordProfileReadEvent({ type: "read_failed", attempt, code, ms, source });
    console.error("[profile-read] failed", { code, attempt, ms, source });
    reportClientError(error, where, { code, attempt, ms });
    return { ok: false, code, ms };
  }
}

async function refreshTokenForRetry(currentUser: User, attempt: number): Promise<void> {
  try {
    await currentUser.getIdToken(true);
    recordProfileReadEvent({ type: "token_refresh", attempt });
  } catch {
    /* a failed refresh still gets the retry */
  }
}

function logAuthState(signedIn: boolean): void {
  recordProfileReadEvent({ type: "auth_state", signedIn });
}

function FirebaseAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [dbUser, setDbUser] = useState<DBUser | null>(null);
  // When Firebase isn't configured we never go into a loading state — there
  // is no auth listener to wait on, so the UI should immediately render the
  // signed-out experience rather than flashing skeletons forever.
  const [loading, setLoading] = useState(FIREBASE_READY);
  const [dbUserLoading, setDbUserLoading] = useState(false);
  // فشل قراءة المستند بعد إعادة المحاولة. لا يعني أن الملف ناقص — يعني أننا
  // لا نعرفه، وعلى الواجهة أن تقول ذلك بدل أن تعتبر المستخدم جديداً.
  const [dbUserError, setDbUserError] = useState(false);
  const [signedOutPending, setSignedOutPending] = useState(false);
  // مؤقّت نافذة الاستقرار لخروج مرشّح؛ يُلغى إن عادت الجلسة.
  const signedOutTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // Tracks if mergeDBUser was called for the current uid. When true, we will
  // NOT overwrite local optimistic state with a stale Firestore re-fetch —
  // this prevents the post-onboarding bounce where a background fetch races
  // an in-flight write and momentarily reports profile_completed=false.
  const optimisticUidRef = React.useRef<string | null>(null);

  const fetchOrCreateDBUser = async (currentUser: User, attempt = 1): Promise<void> => {
    setDbUserLoading(true);
    try {
      const read = await fetchProfileFromServer(currentUser, attempt, "initial");
      if (!read.ok) {
        // قراءة فاشلة ليست ملفاً ناقصاً. المحاولة الثانية مسموحة فقط لأكواد
        // "لم نصل إلى جواب"، ومعها تجديد صريح لرمز الدخول: الرمز المنتهي يُرفض
        // قبل أن يُجدَّد. بعد الثانية نُعلن الخطأ بدل أن نستمر في المحاولة.
        if (shouldRetryProfileRead(read.code, attempt)) {
          await refreshTokenForRetry(currentUser, attempt);
          await new Promise((resolve) => setTimeout(resolve, 400));
          await fetchOrCreateDBUser(currentUser, attempt + 1);
          return;
        }
        setDbUserError(true);
        return;
      }
      const serverData = read.profile;
      // If we have an optimistic state for this uid AND the server still
      // says profile_completed=false, prefer the optimistic value so the
      // user is not bounced back to /onboarding while their write is
      // in-flight. Once the server catches up, future fetches will agree.
      if (
        optimisticUidRef.current === currentUser.uid &&
        serverData.profile_completed === false
      ) {
        // keep current optimistic dbUser
      } else {
        setDbUser(serverData);
        setDbUserError(false);
        if (serverData.profile_completed) optimisticUidRef.current = null;
      }
    } finally {
      setDbUserLoading(false);
    }
  };

  useEffect(() => {
    // No-op when Firebase isn't configured (mock-auth, missing env vars).
    // We've already initialized loading=false in this branch so consumers
    // see a stable signed-out state immediately.
    if (!FIREBASE_READY) {
      return;
    }
    // Re-apply the user's previously chosen persistence mode BEFORE wiring up
    // the auth listener. Firebase persists this internally, but calling it
    // explicitly guarantees consistent behaviour across browsers/edge cases
    // (e.g. Safari ITP clearing IndexedDB).
    try {
      const stored =
        typeof window !== "undefined"
          ? window.localStorage.getItem(REMEMBER_KEY)
          : null;
      // Default to "remember" when no preference has been recorded yet.
      const remember = stored !== "0";
      void setPersistence(
        auth,
        remember ? browserLocalPersistence : browserSessionPersistence
      ).catch(() => {});
    } catch {
      /* ignore — persistence is best-effort */
    }

    // Resolve any pending redirect-based sign-in BEFORE we wire up the listener
    // so the popup → redirect transition completes cleanly. Errors here are
    // surfaced as toasts but never block the rest of auth.
    getRedirectResult(auth)
      .then((cred) => {
        if (cred && getAdditionalUserInfo(cred)?.isNewUser) void markSignupIfNew(cred.user);
      })
      .catch((error: any) => {
        const code = error?.code || "";
        if (
          code === "auth/credential-already-in-use" ||
          code === "auth/no-auth-event"
        ) {
          return;
        }
        if (code) {
          console.error("Redirect sign-in error:", error);
        }
      });

    const applyAuth = (currentUser: User | null) => {
      logAuthState(Boolean(currentUser));
      setUser(currentUser);
      setLoading(false);
      // Mirror the auth state into a non-HTTP-only marker cookie so the
      // server-side middleware can decide whether to render or redirect
      // protected routes. The real authorization still happens via Firebase
      // ID-token verification in API routes — this cookie is only a UX hint
      // to avoid flashing protected pages to logged-out visitors.
      try {
        if (typeof document !== 'undefined') {
          if (currentUser) {
            const isHttps =
              typeof window !== 'undefined' && window.location.protocol === 'https:';
            const secure = isHttps ? '; Secure' : '';
            document.cookie = `kal_session=1; Path=/; Max-Age=2592000; SameSite=Lax${secure}`;
          } else {
            document.cookie = 'kal_session=; Path=/; Max-Age=0; SameSite=Lax';
          }
        }
      } catch {
        /* cookie set is best-effort; never block auth */
      }
      if (currentUser) {
        // Drop optimistic guard if the uid changed (different account).
        if (optimisticUidRef.current && optimisticUidRef.current !== currentUser.uid) {
          optimisticUidRef.current = null;
        }
        void fetchOrCreateDBUser(currentUser);
      } else {
        setDbUser(null);
        setDbUserLoading(false);
        optimisticUidRef.current = null;
      }
    };

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (signedOutTimerRef.current) {
        clearTimeout(signedOutTimerRef.current);
        signedOutTimerRef.current = null;
      }
      if (currentUser) {
        setSignedOutPending(false);
        applyAuth(currentUser);
        return;
      }
      // Firebase يبلّغ عن مستخدم فارغ في لحظات الانتقال (استعادة جلسة، تجديد
      // رمز) ثم يعود بالجلسة. إعلان الخروج فوراً كان يرسل مستخدماً مسجّلاً
      // إلى /auth/login ثم إلى /dashboard. ننتظر نافذة قصيرة ونلغيها إن عادت.
      setSignedOutPending(true);
      signedOutTimerRef.current = setTimeout(() => {
        signedOutTimerRef.current = null;
        setSignedOutPending(false);
        applyAuth(null);
      }, AUTH_SIGNED_OUT_SETTLE_MS);
    });

    return () => unsubscribe();
    // الاشتراك يُوصَّل مرة واحدة عمداً: fetchOrCreateDBUser تُعاد صناعتها كل
    // render لكنها لا تقرأ إلا setters و refs مستقرة، وإضافتها للاعتماديات
    // تعيد توصيل مستمع المصادقة عند كل تغيير حالة.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signInWithGoogle = async (remember: boolean = true) => {
    if (!FIREBASE_READY) {
      try {
        toast.error("تسجيل الدخول معطّل في هذه البيئة (وضع تجريبي).");
      } catch {}
      return;
    }
    let popupStartedAt = 0;
    try {
      // Apply the user's "Remember me" choice BEFORE kicking off the sign-in.
      // browserLocalPersistence (default) keeps the session across browser
      // restarts. browserSessionPersistence clears it the moment the tab
      // closes — a common expectation on shared/public devices.
      try {
        await setPersistence(
          auth,
          remember ? browserLocalPersistence : browserSessionPersistence
        );
        if (typeof window !== "undefined") {
          window.localStorage.setItem(REMEMBER_KEY, remember ? "1" : "0");
        }
      } catch (persistErr) {
        // Persistence failures (e.g. private browsing on Safari) shouldn't
        // block sign-in — Firebase will fall back to in-memory persistence.
        console.warn("Failed to set auth persistence:", persistErr);
      }

      if (shouldUseRedirect()) {
        // Redirect flow — page will reload and getRedirectResult above will
        // pick up the result on return.
        await signInWithRedirect(auth, googleProvider);
        return;
      }
      popupStartedAt = Date.now();
      const cred = await signInWithPopup(auth, googleProvider);
      if (getAdditionalUserInfo(cred)?.isNewUser) void markSignupIfNew(cred.user);
    } catch (error: any) {
      console.error("Error signing in with Google:", error);
      const code = error?.code || "";
      reportClientError(error, "auth:signInWithGoogle", { code });
      // The popup can close without ever handing the credential back:
      // `auth/popup-closed-by-user` fires even when the user did pick an
      // account, if the popup cannot reach the opener. Returning silently in
      // that case left the primary button doing nothing at all — no error, no
      // navigation. Falling through to the full-page redirect (the same flow
      // the "button does not work?" link uses) keeps sign-in working.
      // A user who deliberately closes the popup within a second still just
      // gets the old quiet cancel, so we do not yank them to Google.
      const popupFailure = [
        "auth/popup-blocked",
        "auth/operation-not-supported-in-this-environment",
      ].includes(code);
      const popupClosedAfterRealAttempt =
        (code === "auth/popup-closed-by-user" ||
          code === "auth/cancelled-popup-request") &&
        Date.now() - popupStartedAt > 1200;
      if (popupFailure || popupClosedAfterRealAttempt) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch {
          /* fall through to toast */
        }
      } else if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        return;
      }
      const message =
        code === "auth/popup-blocked"
          ? "المتصفح حظر النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة وإعادة المحاولة."
          : code === "auth/unauthorized-domain"
          ? "هذا النطاق غير مصرح به في إعدادات Firebase."
          : code === "auth/network-request-failed"
          ? "تعذّر الاتصال بالشبكة. تأكد من اتصالك بالإنترنت وحاول مرة أخرى."
          : "تعذّر تسجيل الدخول باستخدام Google. حاول مرة أخرى.";
      try { toast.error(message); } catch {}
      throw error;
    }
  };

  const signInWithRedirectFlow = async (remember: boolean = true) => {
    if (!FIREBASE_READY) return;
    try {
      await setPersistence(
        auth,
        remember ? browserLocalPersistence : browserSessionPersistence
      );
      if (typeof window !== "undefined") {
        window.localStorage.setItem(REMEMBER_KEY, remember ? "1" : "0");
      }
    } catch (persistErr) {
      console.warn("Failed to set auth persistence:", persistErr);
    }
    // The page reloads; getRedirectResult() above completes the sign-in on return.
    await signInWithRedirect(auth, googleProvider);
  };

  const signOut = async () => {
    if (!FIREBASE_READY) {
      setUser(null);
      setDbUser(null);
      return;
    }
    try {
      await firebaseSignOut(auth);
      // Best-effort server cleanup so any HttpOnly session cookies a future
      // SSR flow sets are dropped in the same step. Sign-out must not fail
      // because this request did.
      try {
        await fetch("/api/auth/logout", { method: "POST" });
      } catch {}
    } catch (error) {
      console.error("Error signing out:", error);
      try { toast.error("تعذّر تسجيل الخروج. حاول مرة أخرى."); } catch {}
    }
  };

  const refreshDBUser = async () => {
    if (!FIREBASE_READY) return;
    if (!user) return;
    setDbUserLoading(true);
    try {
      const read = await fetchProfileFromServer(user, 1, "refresh");
      if (!read.ok) {
        if (isAuthCode(read.code)) {
          await refreshTokenForRetry(user, 1);
          const second = await fetchProfileFromServer(user, 2, "refresh");
          if (second.ok) {
            setDbUser(second.profile);
            setDbUserError(false);
            return;
          }
        }
        setDbUserError(true);
        return;
      }
      setDbUser(read.profile);
      setDbUserError(false);
    } finally {
      setDbUserLoading(false);
    }
  };

  // Optimistic local merge — used by flows like onboarding submit so the UI can
  // proceed without waiting for an extra Firestore round-trip. We also flag
  // the uid so a concurrent fetchOrCreateDBUser() doesn't overwrite the
  // merged value with stale server data while the background write is
  // still in-flight.
  const mergeDBUser = (patch: Partial<DBUser>) => {
    setDbUser((prev) => {
      if (!prev) return prev;
      const merged = { ...prev, ...patch } as DBUser;
      if (user) optimisticUidRef.current = user.uid;
      return merged;
    });
  };

  return (
    <AuthContext.Provider value={{ user, dbUser, loading, dbUserLoading, dbUserError, signedOutPending, signInWithGoogle,
      signInWithRedirectFlow, signOut, refreshDBUser, mergeDBUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
