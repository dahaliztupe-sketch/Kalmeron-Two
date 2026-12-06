"use client";

/**
 * عدّاد الأسئلة الشهري في واجهة المحادثة.
 *
 * سبب وجوده: حدّ لا يراه المستخدم هو ما يغضب الناس. الرقم يأتي من
 * `/api/usage/turns` (نفس العدّاد الذي يحجز منه الخادم)، ويتحدّث عند العودة إلى
 * التبويب وكل دقيقة. فشل العدّاد لا يعطّل المحادثة: يُخفى فقط.
 */
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";

interface TurnBalance {
  used: number;
  limit: number;
  remaining: number;
  period: string;
  resetsAt: string;
  plan?: string;
  /** false حين تعذّر العدّاد: الرقم المعروض ليس الرصيد الحقيقي. */
  available?: boolean;
}

export function TurnCounter() {
  const { user } = useAuth();
  const [balance, setBalance] = useState<TurnBalance | null>(null);

  const load = useCallback(async () => {
    if (!user) {
      setBalance(null);
      return;
    }
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/usage/turns", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) return;
      setBalance((await res.json()) as TurnBalance);
    } catch {
      /* العدّاد زينة: فشله لا يوقف شيئاً */
    }
  }, [user]);

  useEffect(() => {
    // القراءة الأولى بعد أول إطار، لا داخل جسم الأثر: تحديث الحالة من داخل
    // الأثر مباشرةً يسبب إعادة رسم متسلسلة (قاعدة react-hooks).
    const tick = () => {
      void load();
    };
    const kickoff = setTimeout(tick, 0);
    const timer = setInterval(tick, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(kickoff);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  if (!balance || balance.limit <= 0) return null;

  // العدّاد تعذّر: لا نعرض رصيداً كاملاً كأنه الحقيقة.
  if (balance.available === false) {
    return (
      <p dir="rtl" className="px-1 text-[11px] text-muted-foreground">
        تعذّر قراءة رصيد الأسئلة الآن · سيظهر عند تحديث الصفحة
      </p>
    );
  }

  const resets = balance.resetsAt.slice(0, 10);
  const low = balance.remaining <= Math.max(1, Math.floor(balance.limit * 0.1));

  return (
    <p
      dir="rtl"
      className={`px-1 text-[11px] ${low ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"}`}
      title={`يتجدّد الرصيد في ${resets}`}
    >
      بقيت لك {balance.remaining} من {balance.limit} سؤالاً هذا الشهر · يتجدّد {resets}
    </p>
  );
}
