"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import Link from "next/link";
import { Loader2, RefreshCw, Home, ArrowRight } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { decideGuardAction } from "./guard-decision";
import { lastProfileFailureDetail, readProfileReadEvents } from "@/src/lib/auth/profile-read";

interface AuthGuardProps {
  children: React.ReactNode;
  requireProfile?: boolean;
}

/**
 * Reads the sessionStorage flag set by finalizeOnboarding() so we never
 * redirect a freshly-onboarded user back to /onboarding while the optimistic
 * Firestore write is still in flight or the React context hasn't propagated
 * the merged dbUser yet.
 */
function isJustOnboarded(): boolean {
  try {
    return typeof window !== "undefined" &&
      sessionStorage.getItem("kalmeron_just_onboarded") === "1";
  } catch {
    return false;
  }
}

function clearJustOnboarded() {
  try { sessionStorage.removeItem("kalmeron_just_onboarded"); } catch {}
}

function FullScreenLoader({ label }: { label: string }) {
  return (
    <div className="min-h-screen bg-[#0A0A0F] flex items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <Loader2 className="w-10 h-10 text-[rgb(var(--brand-cyan))] animate-spin" />
        <p className="text-neutral-400 text-sm">{label}</p>
      </div>
    </div>
  );
}

export function AuthGuard({ children, requireProfile = true }: AuthGuardProps) {
  const { user, dbUser, loading, dbUserLoading, dbUserError, signedOutPending, refreshDBUser } = useAuth();
  const router = useRouter();

  const action = decideGuardAction({
    loading,
    signedIn: Boolean(user),
    requireProfile,
    dbUserLoading,
    dbUserPresent: Boolean(dbUser),
    profileCompleted: Boolean(dbUser?.profile_completed),
    profileFetchFailed: Boolean(dbUserError),
    justOnboarded: isJustOnboarded(),
    signedOutPending,
  });

  useEffect(() => {
    if (action === "login") {
      router.replace("/auth/login");
      return;
    }
    if (action === "onboarding") {
      router.replace("/onboarding");
      return;
    }
    if (action === "render" && dbUser?.profile_completed) clearJustOnboarded();
  }, [action, router, dbUser?.profile_completed]);

  if (action === "wait" || action === "login" || action === "onboarding") {
    return <FullScreenLoader label="جاري التحقق من هويتك..." />;
  }

  // قراءة الملف فشلت: لا نعرف حالته، فلا نحكم عليه. الشخص يعيد المحاولة
  // بدل أن يُقذف إلى onboarding ويظن أنه فقد حسابه.
  //
  // القشرة تبقى: التنقّل لا يُستبدل أبداً. خطأ لحظي أثناء نشر كان يحبس المستخدم
  // في شاشة واحدة بلا مخرج — لا قائمة، ولا طريق إلى بقية المنتج، ولا حتى زر
  // للخلف. الخطأ يظهر في مكانه داخل الصفحة، ومعه مخرجان: إعادة المحاولة، أو
  // الخروج إلى الرئيسية.
  if (action === "profile-error") {
    // الرمز والزمن من سجل التشخيص في هذه التبويبة: بلا رقم تبقى الحادثة تخميناً.
    const failureDetail = lastProfileFailureDetail(readProfileReadEvents());
    return (
      <AppShell>
        <div className="p-6 max-w-3xl mx-auto">
          <div className="border rounded-lg p-6 bg-[rgb(var(--card))] text-[rgb(var(--card-foreground))]">
            <h1 className="text-lg font-semibold mb-2">تعذّر تحميل ملفك الشخصي</h1>
            <p className="text-sm text-gray-400 leading-relaxed mb-4">
              لم يُفقد أي شيء من بياناتك. تعذّر الوصول إلى ملفك الآن، وهذا غالباً اتصال
              لحظي. أعد المحاولة، أو تابع إلى صفحة أخرى — بقية المنتج تعمل.
            </p>
            {failureDetail && (
              <p dir="ltr" className="mb-4 font-mono text-[11px] text-gray-500">
                {failureDetail}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void refreshDBUser()}
                className="inline-flex items-center gap-2 rounded-xl bg-[rgb(var(--brand-cyan))] px-4 py-2 text-sm font-semibold text-black"
              >
                <RefreshCw size={16} />
                إعادة المحاولة
              </button>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium"
              >
                <Home size={16} />
                الرئيسية
              </Link>
              <button
                type="button"
                onClick={() => router.back()}
                className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-gray-300 hover:text-white"
              >
                <ArrowRight size={16} />
                رجوع
              </button>
            </div>
          </div>
        </div>
      </AppShell>
    );
  }

  return <>{children}</>;
}
