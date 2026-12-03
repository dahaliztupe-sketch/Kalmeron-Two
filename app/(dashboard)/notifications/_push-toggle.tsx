"use client";

import { useCallback, useEffect, useState } from "react";
import { apiJson } from "@/src/lib/api-client";
import { useAuth } from "@/contexts/AuthContext";
import { getFCMToken, requestPushPermission } from "@/src/lib/fcm";
import { cn } from "@/src/lib/utils";
import { toast } from "sonner";
import { BellRing, Loader2, ShieldQuestion } from "lucide-react";

type PushState = "unknown" | "unsupported" | "unconfigured" | "default" | "granted" | "denied" | "working" | "subscribed";

/**
 * Browser push notifications.
 *
 * The pieces existed and nothing connected them: `src/lib/fcm.ts` can get a
 * device token, `/api/notifications/subscribe` stores it per user, and no page
 * ever asked. This is the ask.
 *
 * Three things can be missing, and each is reported as itself rather than as a
 * generic failure:
 *   - the browser has no service-worker or Notification support
 *   - the deployment has no VAPID key, so a token can never be issued
 *   - the user has denied permission at the browser level
 */
export function PushToggleCard() {
  const { user } = useAuth();
  const [state, setState] = useState<PushState>("unknown");

  useEffect(() => {
    async function detect() {
      if (typeof window === "undefined") return;
      if (!("serviceWorker" in navigator) || typeof Notification === "undefined") {
        setState("unsupported");
        return;
      }
      if (Notification.permission === "granted") setState("granted");
      else if (Notification.permission === "denied") setState("denied");
      else setState("default");
    }
    void detect();
  }, []);

  const enable = useCallback(async () => {
    setState("working");
    try {
      const permission = await requestPushPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "default");
        toast.error(permission === "denied" ? "المتصفح رفض الإذن" : "لم يتم منح الإذن", {
          description: permission === "denied"
            ? "تقدر تفتح إعدادات الموقع في المتصفح وتسمح بالإشعارات، وبعدها جرّب تاني."
            : undefined,
        });
        return;
      }

      const token = await getFCMToken();
      if (!token) {
        // Permission is fine but no token: the VAPID key is missing on this
        // deployment, which is a server setting, not something the user did.
        setState("unconfigured");
        return;
      }

      await apiJson("/api/notifications/subscribe", {
        method: "POST",
        body: JSON.stringify({ token }),
      });
      setState("subscribed");
      toast.success("تم تفعيل إشعارات المتصفح على الجهاز ده");
    } catch (e) {
      setState("default");
      toast.error(e instanceof Error ? e.message : "تعذّر تفعيل الإشعارات");
    }
  }, []);

  if (!user) return null;

  const enabled = state === "granted" || state === "subscribed";
  const busy = state === "working";

  const message: Record<PushState, string> = {
    unknown: "",
    unsupported: "المتصفح ده ما بيدعمش الإشعارات، أو الموقع مش شغال على HTTPS.",
    unconfigured: "الإشعارات مش مهيّأة على السيرفر بعد (مفتاح VAPID ناقص)، فمش هينفع يتفعّل من هنا دلوقتي.",
    default: "فعّل الإشعارات عشان يوصلك تنبيه فور ما يحصل حاجة محتاجة قرارك.",
    granted: "الإذن ممنوح في المتصفح. اضغط تفعيل لتسجيل الجهاز ده.",
    denied: "المتصفح رافض الإشعارات للموقع ده. لازم تسمح بها من إعدادات الموقع.",
    working: "جارٍ التفعيل…",
    subscribed: "الجهاز ده مسجّل، وهتوصلك الإشعارات هنا.",
  };

  return (
    <div className="glass-panel rounded-3xl p-5 mb-6" dir="rtl">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center">
            <BellRing className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white">إشعارات المتصفح</h2>
            <p className="text-[11px] text-neutral-400 leading-relaxed max-w-md">{message[state]}</p>
          </div>
        </div>

        {state === "unsupported" || state === "unconfigured" || state === "denied" ? (
          <span className="flex items-center gap-1.5 text-[10px] text-neutral-500 shrink-0">
            <ShieldQuestion className="w-3.5 h-3.5" />
            غير متاح
          </span>
        ) : (
          <button
            type="button"
            onClick={enable}
            disabled={busy || enabled}
            className={cn(
              "shrink-0 flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-all disabled:opacity-60",
              enabled
                ? "bg-emerald-500/10 border border-emerald-500/25 text-emerald-300"
                : "bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 hover:bg-cyan-500/25",
            )}
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BellRing className="w-3.5 h-3.5" />}
            {enabled ? "مفعّل" : "تفعيل"}
          </button>
        )}
      </div>
    </div>
  );
}
