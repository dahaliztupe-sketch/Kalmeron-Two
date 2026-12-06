"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { Loader2, RefreshCw } from "lucide-react";
import { decideGuardAction } from "./guard-decision";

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
  if (action === "profile-error") {
    return (
      <div className="min-h-screen bg-[#0A0A0F] flex items-center justify-center px-6">
        <div className="max-w-md text-center space-y-4">
          <h1 className="text-white text-lg font-semibold">تعذّر تحميل ملفك الشخصي</h1>
          <p className="text-neutral-400 text-sm leading-relaxed">
            لم يُفقد أي شيء من بياناتك. تعذّر الوصول إلى ملفك الآن، وهذا غالباً اتصال
            لحظي. أعد المحاولة.
          </p>
          <button
            type="button"
            onClick={() => void refreshDBUser()}
            className="inline-flex items-center gap-2 rounded-xl bg-[rgb(var(--brand-cyan))] px-4 py-2 text-sm font-semibold text-black"
          >
            <RefreshCw size={16} />
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
