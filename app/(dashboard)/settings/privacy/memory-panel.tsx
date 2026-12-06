"use client";
/**
 * «ما أتذكره عنك».
 *
 * كل عنصر يظهر بجملة المستخدم نفسها وتاريخها، لأن الذكرى بلا مصدر ليست ذكرى.
 * الحذف فردي أو كامل، والكتابة من العميل غير ممكنة أصلاً (القواعد تمنعها):
 * هذه اللوحة تقرأ وتحذف فقط.
 */
import { useEffect, useState } from "react";
import { apiJson } from "@/src/lib/api-client";
import { toast } from "sonner";

interface MemoryItem {
  id: string;
  value: string;
  saidText: string;
  saidAt: string;
  source: string;
}

const SOURCE_LABEL: Record<string, string> = {
  web: "المحادثة",
  whatsapp: "واتساب",
  telegram: "تيليجرام",
  unknown: "قناة غير معروفة",
};

export default function MemoryPanel() {
  const [items, setItems] = useState<MemoryItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await apiJson<{ items: MemoryItem[] }>("/api/account/memory");
        if (cancelled) return;
        setItems(r.items ?? []);
        setError(null);
      } catch (e) {
        if (cancelled) return;
        setItems([]);
        setError(e instanceof Error ? e.message : "تعذّر تحميل الذاكرة");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const remove = async (id: string) => {
    setBusy(id);
    try {
      await apiJson(`/api/account/memory?item=${encodeURIComponent(id)}`, { method: "DELETE" });
      setItems((prev) => (prev ?? []).filter((i) => i.id !== id));
      toast.success("تم حذف العنصر");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذّر الحذف");
    } finally {
      setBusy(null);
    }
  };

  const removeAll = async () => {
    setBusy("all");
    try {
      await apiJson("/api/account/memory?all=1", { method: "DELETE" });
      setItems([]);
      setConfirming(false);
      toast.success("تم حذف كل ما أتذكره عنك");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذّر الحذف");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <h2 className="font-semibold mb-2">ما أتذكره عنك</h2>
      <p className="text-sm text-gray-500 mb-3">
        حقائق قالها المستخدم عن نفسه، محفوظة بجملته وتاريخها. لا شيء يُحفظ من سؤال افتراضي،
        ولا شيء يُحفظ بلا مصدر. لا تنتهي صلاحية أي عنصر تلقائياً: يبقى حتى تحذفه.
      </p>

      {error && <p className="text-sm text-rose-600 mb-2">{error}</p>}

      {items === null ? (
        <p className="text-sm text-gray-500">جارٍ التحميل...</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-gray-500">لا يوجد شيء محفوظ حالياً.</p>
      ) : (
        <>
          <ul className="space-y-2 mb-3">
            {items.map((item) => (
              <li key={item.id} className="border rounded p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">{item.value}</p>
                    <p className="text-xs text-gray-500 mt-1">
                      قال: «{item.saidText}»
                    </p>
                    <p className="text-xs text-gray-400 mt-1">
                      {new Date(item.saidAt).toLocaleString("ar-EG")} — {SOURCE_LABEL[item.source] ?? item.source}
                    </p>
                  </div>
                  <button
                    onClick={() => remove(item.id)}
                    disabled={busy !== null || !item.id}
                    className="px-3 py-1 border rounded text-sm shrink-0"
                  >
                    {busy === item.id ? "..." : "حذف"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {!confirming ? (
            <button
              onClick={() => setConfirming(true)}
              disabled={busy !== null}
              className="px-4 py-2 border border-rose-300 text-rose-700 rounded"
            >
              احذف كل ما أتذكره عني
            </button>
          ) : (
            <div className="border border-rose-300 rounded p-3">
              <p className="text-sm text-rose-700 mb-2">
                سيُحذف كل ما أتذكره عنك نهائياً، ولا يمكن التراجع. الحذف يشمل الكلمات التي قلتها وتواريخها.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={removeAll}
                  disabled={busy !== null}
                  className="px-4 py-2 bg-rose-600 text-white rounded"
                >
                  {busy === "all" ? "جارٍ الحذف..." : "تأكيد الحذف"}
                </button>
                <button
                  onClick={() => setConfirming(false)}
                  disabled={busy !== null}
                  className="px-4 py-2 border rounded"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
