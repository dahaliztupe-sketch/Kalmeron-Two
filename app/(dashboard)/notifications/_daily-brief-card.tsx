"use client";

import { useCallback, useEffect, useState } from "react";
import { apiJson } from "@/src/lib/api-client";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/src/lib/utils";
import { toast } from "sonner";
import { describeSendError, isServerConfigurationError } from "@/src/lib/daily-brief/error-copy";
import { Eye, Loader2, Mail, MessageCircle, Save, Send, Sunrise } from "lucide-react";

interface DailyBriefPrefs {
  whatsapp: boolean;
  email: boolean;
  phoneE164: string;
  emailAddress: string;
  sendAtHour: number;
  timezone: string;
}

type Channels = { whatsapp: boolean; telegram: boolean; email: boolean };

const HOURS = Array.from({ length: 24 }, (_, i) => i);

function hourLabel(h: number): string {
  const suffix = h < 12 ? "ص" : "م";
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${twelve}:00 ${suffix}`;
}

/**
 * Delivery settings for the daily brief.
 *
 * The brief is generated server-side and sent over whatever channels are on
 * here. Both endpoints behind this card existed with no page calling them;
 * this is the page.
 */
export function DailyBriefCard() {
  const { user } = useAuth();
  const accountEmail = user?.email ?? "";
  const [prefs, setPrefs] = useState<DailyBriefPrefs | null>(null);
  /**
   * Which channels the server can actually deliver on. A toggle that is on
   * while its provider has no credentials is a promise the deployment cannot
   * keep, so the card says so instead of staying quiet until the first miss.
   */
  const [channels, setChannels] = useState<Channels | null>(null);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiJson<{ preferences: DailyBriefPrefs; channels?: Channels }>(
        "/api/daily-brief/preferences",
      );
      setChannels(res.channels ?? null);
      // Default the delivery address to the account email: the server only
      // sends when an explicit address is stored, and an empty field would
      // look like a broken feature rather than an unset one.
      setPrefs({
        ...res.preferences,
        emailAddress: res.preferences.emailAddress || accountEmail,
      });
    } catch {
      // Leave the card in its loading state rather than showing empty fields
      // that look saved.
    }
  }, [accountEmail]);

  useEffect(() => {
    async function run() {
      if (user) await load();
    }
    void run();
  }, [user, load]);

  function patch(next: Partial<DailyBriefPrefs>) {
    setPrefs((p) => (p ? { ...p, ...next } : p));
  }

  /** Render today's brief in the page without sending anything. */
  async function showPreview() {
    setPreviewing(true);
    try {
      const res = await apiJson<{ preview?: string }>("/api/daily-brief/send", {
        method: "POST",
        body: JSON.stringify({ dryRun: true }),
      });
      setPreview(res.preview || "لا يوجد محتوى بعد — كمّل بيانات شركتك أولاً.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذّر تجهيز المعاينة");
    } finally {
      setPreviewing(false);
    }
  }

  async function save() {
    if (!prefs) return;
    setSaving(true);
    try {
      const res = await apiJson<{ preferences: DailyBriefPrefs }>("/api/daily-brief/preferences", {
        method: "PUT",
        body: JSON.stringify(prefs),
      });
      setPrefs(res.preferences);
      toast.success("تم حفظ إعدادات الملخص اليومي");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذّر الحفظ");
    } finally {
      setSaving(false);
    }
  }

  /**
   * The send endpoint reads the *saved* preferences, not this form, so a send
   * with unsaved edits would quietly use the old settings. Save first.
   */
  async function sendNow() {
    if (!prefs) return;
    setSending(true);
    try {
      const saved = await apiJson<{ preferences: DailyBriefPrefs }>("/api/daily-brief/preferences", {
        method: "PUT",
        body: JSON.stringify(prefs),
      });
      setPrefs(saved.preferences);

      const res = await apiJson<{
        ok?: boolean;
        results?: Record<string, { ok?: boolean; error?: string } | undefined>;
      }>("/api/daily-brief/send", { method: "POST", body: JSON.stringify({}) });

      const entries = Object.entries(res.results ?? {});
      const label = (c: string) => (c === "email" ? "البريد" : "واتساب");
      const delivered = entries.filter(([, r]) => r?.ok).map(([c]) => label(c));
      const failed = entries.filter(([, r]) => !r?.ok);

      if (delivered.length > 0) {
        toast.success(`تم إرسال الملخص عبر ${delivered.join(" و ")}`);
      } else {
        const rawError = failed[0]?.[1]?.error;
        toast.error(
          isServerConfigurationError(rawError) ? "القناة غير جاهزة على السيرفر" : "لم يُرسل شيء",
          { description: describeSendError(rawError) },
        );
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("no_destination_configured")) {
        toast.error("محتاج قناة جاهزة أولاً", {
          description: "فعّل البريد أو واتساب واكتب العنوان أو الرقم، ثم أعد المحاولة.",
        });
      } else {
        toast.error(msg || "تعذّر الإرسال");
      }
    } finally {
      setSending(false);
    }
  }

  if (!user) return null;

  return (
    <div className="glass-panel rounded-3xl p-5 mb-6" dir="rtl">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
            <Sunrise className="w-4 h-4 text-amber-400" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white">الملخص اليومي</h2>
            <p className="text-[11px] text-neutral-400">
              ملخص واحد في اليوم: أهم فرصة، خطوتك التالية، وتحذير من غلطة شائعة.
            </p>
          </div>
        </div>
      </div>

      {!prefs ? (
        <div className="flex items-center gap-2 text-xs text-neutral-400 py-6 justify-center">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          جارٍ التحميل…
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => patch({ email: !prefs.email })}
              className={cn(
                "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all",
                prefs.email
                  ? "bg-cyan-500/10 border-cyan-500/30 text-cyan-200"
                  : "bg-white/[0.02] border-white/[0.06] text-neutral-400 hover:text-white",
              )}
              aria-pressed={prefs.email}
            >
              <Mail className="w-3.5 h-3.5" />
              البريد الإلكتروني
              <span className="ms-auto text-[10px] opacity-70">{prefs.email ? "مفعّل" : "متوقف"}</span>
            </button>
            <button
              type="button"
              onClick={() => patch({ whatsapp: !prefs.whatsapp })}
              className={cn(
                "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all",
                prefs.whatsapp
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                  : "bg-white/[0.02] border-white/[0.06] text-neutral-400 hover:text-white",
              )}
              aria-pressed={prefs.whatsapp}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              واتساب
              <span className="ms-auto text-[10px] opacity-70">{prefs.whatsapp ? "مفعّل" : "متوقف"}</span>
            </button>
          </div>

          {channels &&
            ((prefs.email && !channels.email) || (prefs.whatsapp && !channels.whatsapp)) && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2 text-[11px] leading-relaxed text-amber-200/90">
              {prefs.email && !channels.email && (
                <p>البريد مفعّل، لكن السيرفر لسه مش مهيّأ لإرسال الإيميل. الإعداد بيتحفظ، والإرسال هيبدأ لما القناة تتظبط.</p>
              )}
              {prefs.whatsapp && !channels.whatsapp && (
                <p>واتساب مفعّل، لكن السيرفر لسه مش مهيّأ لإرسال واتساب. الإعداد بيتحفظ، والإرسال هيبدأ لما القناة تتظبط.</p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-[11px] font-semibold text-neutral-400">بريد الاستلام</span>
              <input
                type="email"
                value={prefs.emailAddress}
                onChange={(e) => patch({ emailAddress: e.target.value })}
                placeholder={user.email || "you@example.com"}
                className="mt-1 w-full rounded-xl bg-white/[0.03] border border-white/[0.08] px-3 py-2 text-sm text-white placeholder:text-neutral-500 focus:border-cyan-500/40 focus:outline-none"
                dir="ltr"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-semibold text-neutral-400">رقم واتساب (بصيغة دولية)</span>
              <input
                type="tel"
                value={prefs.phoneE164}
                onChange={(e) => patch({ phoneE164: e.target.value })}
                placeholder="+201234567890"
                className="mt-1 w-full rounded-xl bg-white/[0.03] border border-white/[0.08] px-3 py-2 text-sm text-white placeholder:text-neutral-500 focus:border-emerald-500/40 focus:outline-none"
                dir="ltr"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-semibold text-neutral-400">وقت الإرسال</span>
              <select
                value={prefs.sendAtHour}
                onChange={(e) => patch({ sendAtHour: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl bg-white/[0.03] border border-white/[0.08] px-3 py-2 text-sm text-white focus:border-cyan-500/40 focus:outline-none"
              >
                {HOURS.map((h) => (
                  <option key={h} value={h} className="bg-neutral-900">
                    {hourLabel(h)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-[11px] font-semibold text-neutral-400">المنطقة الزمنية</span>
              <input
                type="text"
                value={prefs.timezone}
                onChange={(e) => patch({ timezone: e.target.value })}
                placeholder="Africa/Cairo"
                className="mt-1 w-full rounded-xl bg-white/[0.03] border border-white/[0.08] px-3 py-2 text-sm text-white placeholder:text-neutral-500 focus:border-cyan-500/40 focus:outline-none"
                dir="ltr"
              />
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="flex items-center gap-1.5 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 hover:bg-cyan-500/25 px-3 py-2 text-xs font-bold transition-all disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              حفظ
            </button>
            <button
              type="button"
              onClick={showPreview}
              disabled={previewing}
              className="flex items-center gap-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-neutral-300 hover:text-white hover:bg-white/[0.08] px-3 py-2 text-xs font-bold transition-all disabled:opacity-50"
            >
              {previewing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
              اعرض هنا
            </button>
            <button
              type="button"
              onClick={sendNow}
              disabled={sending}
              className="flex items-center gap-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-neutral-300 hover:text-white hover:bg-white/[0.08] px-3 py-2 text-xs font-bold transition-all disabled:opacity-50"
            >
              {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              أرسل نسخة الآن
            </button>
          </div>

          {preview && (
            <div className="rounded-xl border border-white/[0.06] bg-black/20 p-3">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-neutral-500">
                معاينة اليوم
              </p>
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-relaxed text-neutral-300">
                {preview}
              </pre>
            </div>
          )}

          <p className="text-[10px] text-neutral-500 leading-relaxed">
            التسليم عبر واتساب يعمل فقط بعد تفعيل رقم أعمال واتساب. لو القناة غير جاهزة، الإرسال
            بيقولك السبب بدل ما يفشل بصمت.
          </p>
        </div>
      )}
    </div>
  );
}
