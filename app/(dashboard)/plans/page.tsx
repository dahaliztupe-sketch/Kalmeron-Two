"use client";

/**
 * Saved validated plans. Before this page the only way back to a saved plan was
 * the share link printed once on /validate: lose the link and the plan was
 * unreachable even though it still lived in Firestore. This lists them by owner.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/contexts/AuthContext";
import { Loader2, Trash2, ExternalLink } from "lucide-react";
import { toast } from "sonner";

interface SavedPlan {
  id: string;
  idea: string;
  createdAt: number | null;
  url: string;
}

export default function SavedPlansPage() {
  const { user } = useAuth();
  // null means "not loaded yet"; an empty array is a real, empty result.
  const [plans, setPlans] = useState<SavedPlan[] | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch("/api/plans", { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) throw new Error("failed");
        const body = (await res.json()) as { plans?: SavedPlan[] };
        if (!cancelled) setPlans(body.plans ?? []);
      } catch {
        if (!cancelled) setError("تعذّر تحميل خططك. جرّب تحديث الصفحة.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  async function remove(id: string) {
    if (!user) return;
    if (!confirm("هيتحذف الرابط العام للخطة نهائيًا. نكمل؟")) return;
    setDeleting(id);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/plans/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("failed");
      setPlans((prev) => (prev ?? []).filter((p) => p.id !== id));
      toast.success("اتحذفت الخطة ورابطها");
    } catch {
      toast.error("تعذّر حذف الخطة");
    } finally {
      setDeleting(null);
    }
  }

  return (
    <AppShell>
      <div dir="rtl" className="max-w-3xl mx-auto px-4 md:px-8 py-10">
        <h1 className="text-2xl font-bold text-white mb-2">خططي المحفوظة</h1>
        <p className="text-sm text-neutral-400 mb-6">
          كل خطة حفظتها من صفحة التحقق، مع رابطها العام. أي شخص معه الرابط يقدر يشوف الخطة،
          والحذف يوقف الرابط نهائيًا.
        </p>

        {plans === null && !error && (
          <div className="flex items-center gap-2 text-neutral-400 py-10">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span className="text-sm">جارٍ التحميل...</span>
          </div>
        )}

        {error && (
          <p className="text-sm text-rose-400 py-6">{error}</p>
        )}

        {plans !== null && !error && plans.length === 0 && (
          <div className="rounded-2xl border border-white/10 bg-white/5 p-6 text-sm text-neutral-300">
            مفيش خطط محفوظة بعد.{" "}
            <Link href="/validate" className="text-brand-cyan underline">
              جرّب فكرة واحفظ خطتها
            </Link>
            .
          </div>
        )}

        <ul className="space-y-3">
          {(plans ?? []).map((p) => (
            <li key={p.id} className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <p className="text-white font-semibold mb-1 line-clamp-2">
                {p.idea || "خطة بدون عنوان"}
              </p>
              <p className="text-xs text-neutral-500 mb-3" dir="ltr">
                {p.createdAt ? new Date(p.createdAt).toISOString().slice(0, 10) : ""}
              </p>
              <div className="flex items-center gap-2">
                <Link
                  href={`/p/${p.id}`}
                  className="inline-flex items-center gap-1 rounded-xl bg-brand-cyan text-black text-sm font-bold px-3 py-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  افتح الخطة
                </Link>
                <button
                  onClick={() => remove(p.id)}
                  disabled={deleting === p.id}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] text-neutral-300 text-sm px-3 py-1.5 hover:bg-white/[0.08] disabled:opacity-50"
                >
                  {deleting === p.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  احذف
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </AppShell>
  );
}
