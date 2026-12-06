"use client";
import { useCallback, useEffect, useState } from "react";
import { PageShell, Card } from "@/components/ui/page-shell";
import { apiFetch, apiJson } from "@/src/lib/api-client";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import MemoryPanel from "./memory-panel";

type ConsentType = "tos" | "privacy" | "marketing_email" | "whatsapp_outreach" | "data_export" | "ai_training_optout";

interface ConsentEvent {
  consentType: ConsentType;
  granted: boolean;
  policyVersion: string;
  collectedAt?: unknown;
}

/** Consents the user can switch on and off from here. tos/privacy are contractual. */
const OPTIONAL_CONSENTS: { type: ConsentType; label: string; hint: string }[] = [
  {
    type: "marketing_email",
    label: "رسائل بريدية",
    hint: "أخبار المنتج والعروض. لا يؤثر إيقافها على استخدامك للمنصة.",
  },
  {
    type: "whatsapp_outreach",
    label: "تواصل عبر WhatsApp",
    hint: "رسائل من الوكيل على رقمك. لا يؤثر إيقافها على حسابك.",
  },
  {
    type: "ai_training_optout",
    label: "السماح باستخدام محتواي لتحسين النماذج",
    hint: "عند الإيقاف لا يُستخدم محتواك لتحسين النماذج.",
  },
];

const POLICY_VERSION = "settings@1";

export default function PrivacyPage() {
  const { signOut } = useAuth();
  const router = useRouter();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [consents, setConsents] = useState<Record<string, boolean>>({});
  const [consentBusy, setConsentBusy] = useState<string | null>(null);

  const loadConsents = useCallback(async () => {
    try {
      const r = await apiJson<{ events: ConsentEvent[] }>("/api/consent/list");
      // Events are append-only and newest first: the first row per type wins.
      const latest: Record<string, boolean> = {};
      for (const e of r.events ?? []) {
        if (!(e.consentType in latest)) latest[e.consentType] = e.granted;
      }
      setConsents(latest);
    } catch {
      // Consent history is optional to render; a failure here must not block
      // export or deletion, which are the two things this page exists for.
    }
  }, []);

  useEffect(() => {
    async function run() {
      await loadConsents();
    }
    void run();
  }, [loadConsents]);

  async function toggleConsent(type: ConsentType, next: boolean) {
    setConsentBusy(type);
    try {
      const path = next ? "/api/consent/grant" : "/api/consent/withdraw";
      await apiJson(path, {
        method: "POST",
        body: JSON.stringify({ consentType: type, policyVersion: POLICY_VERSION, source: "settings" }),
      });
      setConsents((prev) => ({ ...prev, [type]: next }));
      toast.success(next ? "تم تسجيل موافقتك" : "تم سحب الموافقة");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "تعذّر تحديث الموافقة");
    } finally {
      setConsentBusy(null);
    }
  }

  async function exportData() {
    setExporting(true);
    try {
      const res = await apiFetch("/api/account/export");
      if (!res.ok) throw new Error("فشل التصدير");
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "kalmeron-export.json";
      a.click();
      URL.revokeObjectURL(a.href);
      toast.success("تم التحميل");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "فشل التصدير");
    } finally {
      setExporting(false);
    }
  }

  async function deleteAccount() {
    // Say exactly what the endpoint does: it erases the saved data AND the
    // sign-in account itself, immediately and irreversibly.
    const ok = confirm(
      "هيتحذف فورًا ونهائيًا: حساب الدخول وكل بياناتك في المنصة (المحادثات، الخطط، الأفكار، الذاكرة، مساحة الشركة، الملفات اللي رفعتها، ومحادثات واتساب). " +
        "اللي بيتحفظ: سجل الموافقات وسجلات الأمان والسجلات المالية كسجلات قانونية. " +
        "الحذف مش قابل للتراجع. نكمل؟",
    );
    if (!ok) return;
    setDeleting(true);
    try {
      const r = await apiJson<{ success: boolean; complete: boolean; message: string }>(
        "/api/account/delete",
        { method: "POST", body: JSON.stringify({ confirm: true }) },
      );
      if (r.complete) {
        toast.success(r.message);
        await signOut().catch(() => undefined);
        router.push("/");
      } else {
        toast.error(r.message);
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "فشل حذف الحساب");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <PageShell title="الخصوصية والبيانات" subtitle="تصدير بياناتك أو حذف حسابك (GDPR)">
      <div className="grid gap-4">
        <Card>
          <h2 className="font-semibold mb-2">الموافقات</h2>
          <p className="text-sm text-gray-500 mb-3">
            كل موافقة تُسجَّل في سجل يُحفظ مع تاريخها، ويمكنك سحبها في أي وقت. الشروط والسياسة
            اتفاقيتان مرتبطتان باستخدام الحساب، ولا تُعدَّلان من هنا.
          </p>
          <ul className="space-y-3">
            {OPTIONAL_CONSENTS.map(({ type, label, hint }) => {
              const granted = consents[type] === true;
              return (
                <li key={type} className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium">{label}</div>
                    <div className="text-xs text-gray-500">{hint}</div>
                  </div>
                  <button
                    onClick={() => void toggleConsent(type, !granted)}
                    disabled={consentBusy === type}
                    aria-pressed={granted}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs border ${granted ? "bg-emerald-600 text-white border-emerald-600" : "bg-transparent text-gray-600"}`}
                  >
                    {consentBusy === type ? "..." : granted ? "مفعّلة" : "موقوفة"}
                  </button>
                </li>
              );
            })}
          </ul>
          {consents["tos"] !== undefined && (
            <p className="mt-3 text-xs text-gray-400">
              الشروط: {consents["tos"] ? "مقبولة" : "غير مقبولة"} · السياسة:{" "}
              {consents["privacy"] ? "مقبولة" : "غير مقبولة"}
            </p>
          )}
        </Card>
        <Card>
          <h2 className="font-semibold mb-2">تصدير البيانات</h2>
          <p className="text-sm text-gray-500 mb-3">
            تحميل نسخة JSON من بياناتك المحفوظة: المحتوى والمحادثات والملفات اللي رفعتها وبيانات الحساب.
          </p>
          <button
            onClick={exportData}
            disabled={exporting}
            className="px-4 py-2 border rounded"
          >
            {exporting ? "جارٍ التصدير..." : "تصدير بياناتي"}
          </button>
        </Card>
        <Card>
          <MemoryPanel />
        </Card>
        <Card className="border-red-300">
          <h2 className="font-semibold mb-2 text-rose-700">حذف الحساب</h2>
          <p className="text-sm text-gray-500 mb-3">
            يحذف هذا الزر حساب الدخول وكل بياناتك المحفوظة فورًا وبشكل نهائي، ويُحفظ فقط سجل الموافقات وسجلات الأمان والسجلات المالية كسجلات قانونية. لحذف بياناتك المحفوظة مع الإبقاء على حساب الدخول استخدم «حذف بياناتي» في صفحة الإعدادات الرئيسية.
          </p>
          <button
            onClick={deleteAccount}
            disabled={deleting}
            className="px-4 py-2 bg-red-600 text-white rounded"
          >
            {deleting ? "جارٍ الحذف..." : "حذف الحساب نهائيًا"}
          </button>
        </Card>
      </div>
    </PageShell>
  );
}
