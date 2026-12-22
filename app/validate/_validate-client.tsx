"use client";

import { useEffect, useState } from "react";
import type { Intake } from "@/src/lib/company/intake";
import type { CompanyState } from "@/src/lib/company/orchestrator";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import type { ValidatedPlan } from "@/src/lib/plan/validated-plan";
import { PlanView, type StageGateView } from "@/components/plan/PlanView";
import { CompanyDashboard } from "@/components/company/CompanyDashboard";
import { saveLocalDraft, loadLocalDraft, clearLocalDraft } from "@/src/lib/plan/local-draft";

export default function ValidateClient({ initialIdea = "" }: { initialIdea?: string }) {
  const { user } = useAuth();
  const [idea, setIdea] = useState(initialIdea);
  const [industry, setIndustry] = useState("");
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  // Staged, honest progress: the analysis takes ~10-60s with no server events,
  // so show elapsed time and the approximate phase instead of a bare spinner.
  useEffect(() => {
    if (!loading) return;
    const started = Date.now();
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 500);
    return () => window.clearInterval(id);
  }, [loading]);
  const progressStage =
    elapsed < 8 ? "بحث عن مصادر وسوق الفكرة" :
    elapsed < 25 ? "تحليل المخاطر والمنافسين" :
    elapsed < 45 ? "حساب الدرجات والتقديرات" : "صياغة الحكم والخطوات";
  const progressPct = Math.min(92, Math.round((elapsed / 60) * 100));
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<ValidatedPlan | null>(null);
  /** Web sources the plan was written against; empty when nothing was searched. */
  const [sources, setSources] = useState<{ title?: string; url: string }[]>([]);
  const [stageGate, setStageGate] = useState<StageGateView | null>(null);
  const [fallbackText, setFallbackText] = useState<string | null>(null);
  const [degraded, setDegraded] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [fb, setFb] = useState<"up" | "down" | null>(null);
  const [budget, setBudget] = useState("");
  type Saved = { plan: ValidatedPlan; intake: Intake; state: CompanyState };
  const [saved, setSaved] = useState<Saved | null>(null);
  const [restored, setRestored] = useState<Saved | null>(null);
  // Set when the plan on screen came back from this browser, not from this visit.
  const [fromDraft, setFromDraft] = useState(false);
  // A guest who signs in loses component state on the reload. Keep their last
  // plan in this browser so the "sign in to save it" button tells the truth.
  // Runs for guests and for signed-in visitors: signing in reloads the page, and
  // the draft they made before signing in is theirs either way. The draft is
  // keyed to the account that made it, so a shared browser cannot leak it.
  useEffect(() => {
    const uid = user?.uid ?? null;
    // Read after the first paint so server HTML and the hydrated tree agree
    // (localStorage does not exist on the server).
    const id = window.setTimeout(() => {
      const draft = loadLocalDraft({ uid });
      if (!draft) return;
      setPlan(draft.plan);
      setIdea(draft.idea || initialIdea);
      setIndustry(draft.industry);
      setFromDraft(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, [user, initialIdea]);

  useEffect(() => {
    if (!user) return;
    let off = false;
    (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch("/api/company/workspace", { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) return;
        const j = await res.json();
        if (!off && j.workspace) setSaved(j.workspace as Saved);
      } catch {
        /* optional */
      }
    })();
    return () => {
      off = true;
    };
  }, [user]);
  async function sendFeedback(rating: "up" | "down") {
    if (!plan || fb) return;
    setFb(rating);
    try {
      const token = user ? await user.getIdToken().catch(() => null) : null;
      await fetch("/api/plans/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ rating, verdict: plan.verdict }),
      });
    } catch {
      /* feedback is best-effort */
    }
  }

  async function revoke() {
    if (!user || !savedId) return;
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/plans/${savedId}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        setShareUrl(null);
        setSavedId(null);
        setSaveMsg("تم حذف الخطة وإلغاء الرابط.");
      } else setSaveMsg("تعذّر الحذف. حاول مرة أخرى.");
    } catch {
      setSaveMsg("تعذّر الحذف. حاول مرة أخرى.");
    }
  }

  async function save() {
    if (!plan || !user || saving) return;
    setSaving(true);
    setSaveMsg(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ plan }),
      });
      if (res.status === 409) setSaveMsg("وصلت للحد الأقصى من الخطط المحفوظة.");
      else if (!res.ok) setSaveMsg("تعذّر الحفظ. حاول مرة أخرى.");
      else {
        const d = await res.json();
        setShareUrl(d.url as string);
        setSavedId(d.id as string);
        clearLocalDraft();
        setFromDraft(false);
      }
    } catch {
      setSaveMsg("تعذّر الحفظ. حاول مرة أخرى.");
    } finally {
      setSaving(false);
    }
  }

  async function submit() {
    if (!idea.trim() || loading) return;
    setElapsed(0);
    setLoading(true);
    setError(null);
    setPlan(null);
    setSources([]);
    setStageGate(null);
    setRestored(null);
    setFallbackText(null);
    setDegraded(false);
    setShareUrl(null);
    setSavedId(null);
    setFb(null);
    setSaveMsg(null);
    try {
      const token = user ? await user.getIdToken().catch(() => null) : null;
      const send = () =>
        fetch("/api/ideas/analyze", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ ideaDesc: idea, industry, format: "plan" }),
        });
      let res = await send();
      // A live signed-in run failed once with a transient 5xx and worked on the
      // second click. Retry once, quietly, so the founder does not have to.
      if (res.status >= 500) {
        await new Promise((r) => setTimeout(r, 1500));
        res = await send();
      }
      if (res.status === 429) {
        // Two different 429s land here: the per-IP burst limit (wait a minute)
        // and the app-wide daily free quota (waiting will not help today).
        const cap = await res.json().catch(() => null);
        if (cap?.error === "guest_cap") {
          setError("انتهى الحد المجاني لليوم. سجّل الدخول للمتابعة، أو عد غداً.");
        } else {
          setError("وصلت للحد المسموح مؤقتاً. انتظر دقيقة وحاول مرة أخرى، أو سجّل الدخول لحد أعلى.");
        }
        return;
      }
      if (!res.ok) {
        setError("تعذّر التحليل الآن. حاول مرة أخرى بعد قليل.");
        return;
      }
      const data = await res.json();
      if (data.plan) {
        setPlan(data.plan as ValidatedPlan);
        setSources(Array.isArray(data.sources) ? (data.sources as { title?: string; url: string }[]) : []);
        setStageGate((data.stageGate as StageGateView) ?? null);
        setFromDraft(false);
        saveLocalDraft({ plan: data.plan as ValidatedPlan, idea, industry, uid: user?.uid ?? null });
      }
      else {
        setDegraded(data.degraded === "plan_not_structured");
        setFallbackText(String(data.result ?? ""));
      }
    } catch {
      setError("تعذّر الاتصال. تحقق من الإنترنت وحاول مرة أخرى.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div dir="rtl" className="max-w-3xl mx-auto px-4 md:px-8 py-12 md:py-20">
      <h1 className="text-3xl md:text-4xl font-bold text-white mb-3">تحقق من فكرتك قبل ما تصرف جنيه</h1>
      <p className="text-neutral-400 leading-8 mb-8">
        اكتب فكرتك بالتفصيل. هتاخد تحليل نقدي منظّم، وكل نقطة فيه مكتوب جنبها هل هي افتراض أو معلومة منك أو تحتاج تحقق.
      </p>
      <div className="space-y-3 mb-8">
        <textarea
          value={idea}
          onChange={(e) => setIdea(e.target.value)}
          maxLength={5000}
          rows={6}
          placeholder="مثال: تطبيق يوصّل أدوية الأمراض المزمنة لكبار السن في القاهرة باشتراك شهري..."
          className="w-full rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-white placeholder:text-neutral-400 focus:outline-none focus:border-cyan-400/50"
          aria-label="وصف الفكرة"
          aria-describedby="idea-hint"
        />
        <p id="idea-hint" className="text-xs text-neutral-400">
          {idea.trim().length < 30
            ? "اكتب جملتين على الأقل: من العميل، وما المشكلة، وكيف تحلها. التفاصيل تحسّن التحليل."
            : `${idea.length} / 5000`}
        </p>
        <input
          value={industry}
          onChange={(e) => setIndustry(e.target.value)}
          maxLength={200}
          placeholder="المجال (اختياري)"
          className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-white placeholder:text-neutral-400 focus:outline-none focus:border-cyan-400/50"
          aria-label="المجال"
        />
        <button
          onClick={submit}
          disabled={loading || idea.trim().length < 15}
          className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-l from-cyan-500 to-violet-500 px-8 py-3 font-bold text-white disabled:opacity-50 min-h-[44px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {loading ? "جارٍ التحليل..." : "حلّل فكرتي"}
        </button>
        {loading && (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4" role="status" aria-live="polite">
            <div className="flex items-center justify-between text-sm text-neutral-200 mb-2">
              <span>{progressStage}…</span>
              <span dir="ltr">{elapsed}s</span>
            </div>
            <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPct} aria-label="تقدم التحليل">
              <div className="h-full rounded-full bg-gradient-to-l from-cyan-400 to-violet-500 transition-all duration-500" style={{ width: `${progressPct}%` }} />
            </div>
            <p className="text-xs text-neutral-400 mt-2">مراحل تقريبية؛ التحليل عادة يستغرق من 10 إلى 60 ثانية. لا تغلق الصفحة.</p>
          </div>
        )}
      </div>
      {saved && !plan && (
        <div className="mb-6 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-neutral-200">
          لديك مساحة عمل محفوظة: «{saved.plan.idea}».{" "}
          <button onClick={() => { setPlan(saved.plan); setRestored(saved); }} className="underline text-cyan-300">تابع من حيث توقفت</button>
        </div>
      )}
      {error && <div role="alert" className="mb-6 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-rose-200 text-sm">{error}</div>}
      {plan && (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-5 print:hidden">
            {user ? (
              <button
                onClick={save}
                disabled={saving || !!shareUrl}
                className="rounded-xl bg-white text-black px-4 py-2 text-sm font-semibold disabled:opacity-50"
              >
                {saving ? "جارٍ الحفظ..." : shareUrl ? "تم الحفظ" : "احفظ وشارك"}
              </button>
            ) : (
              <Link href="/auth/login?next=/validate" className="rounded-xl border border-white/15 px-4 py-2 text-sm text-white">
                سجّل الدخول لحفظ الخطة ومشاركتها
              </Link>
            )}
            <button onClick={() => window.print()} className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-white">
              طباعة / حفظ PDF
            </button>
            {saveMsg && <span role="alert" className="text-sm text-rose-300">{saveMsg}</span>}
          </div>
          {fromDraft && (
            <p className="mb-5 text-xs text-neutral-400 print:hidden">
              {user
                ? "هذه آخر خطة أنشأتها من هذا المتصفح، ولم تُحفظ على حسابك بعد — احفظها من الزر أعلاه."
                : "هذه آخر خطة أنشأتها من هذا المتصفح، وليست محفوظة على حساب."}{" "}
              <button
                type="button"
                onClick={() => {
                  clearLocalDraft();
                  setFromDraft(false);
                  setPlan(null);
                  setFallbackText(null);
                }}
                className="underline hover:text-neutral-200"
              >
                امسحها من المتصفح
              </button>
            </p>
          )}
          {shareUrl && (
            <div className="mb-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200 print:hidden">
              رابط المشاركة (أي شخص معه الرابط يقدر يشوف الخطة):{" "}
              <a href={shareUrl} className="underline break-all" dir="ltr">{shareUrl}</a>
              <button onClick={revoke} className="ms-3 underline text-rose-200">حذف الخطة وإلغاء الرابط</button>
              <Link href="/plans" className="ms-3 underline text-emerald-100">كل خططك المحفوظة</Link>
            </div>
          )}
          <PlanView plan={plan} sources={sources} stageGate={stageGate} />
          {user ? (
            <>
              <div className="mt-8 flex flex-wrap items-center gap-3 print:hidden">
                <input
                  value={budget}
                  onChange={(e) => setBudget(e.target.value.replace(/[^0-9]/g, ""))}
                  inputMode="numeric"
                  placeholder="الميزانية بالجنيه (اختياري)"
                  className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white placeholder:text-neutral-400"
                  aria-label="الميزانية بالجنيه"
                />
              </div>
              <CompanyDashboard key={restored ? "restored" : "new"} restored={restored ?? undefined} plan={plan} getToken={() => user.getIdToken()} budgetEgp={budget.trim() !== "" && Number.isFinite(Number(budget)) ? Number(budget) : null} />
            </>
          ) : (
            <>
              <p className="mt-8 print:hidden">
                <Link href="/auth/login?next=/validate" className="text-sm text-cyan-300 underline">سجّل الدخول لتشغيل فريق الأدوار (التسويق والمبيعات والمالية وغيرها)</Link>
              </p>
              <CompanyDashboard guest plan={plan} getToken={async () => ""} budgetEgp={null} />
            </>
          )}
          <div className="mt-6 flex items-center gap-3 text-sm text-neutral-400 print:hidden">
            {fb ? (
              <span>شكراً على رأيك.</span>
            ) : (
              <>
                <span>هل كان التحليل مفيداً؟</span>
                <button onClick={() => sendFeedback("up")} className="rounded-lg border border-white/15 px-3 py-1 hover:bg-white/5" aria-label="مفيد">👍</button>
                <button onClick={() => sendFeedback("down")} className="rounded-lg border border-white/15 px-3 py-1 hover:bg-white/5" aria-label="غير مفيد">👎</button>
              </>
            )}
          </div>
        </>
      )}
      {fallbackText && (
        <div className="space-y-3">
          {degraded && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] px-5 py-4 text-sm leading-relaxed text-amber-200/90">
              النسخة المنظّمة من الخطة لم تُنتج هذه المرة، فهذا تحليل نصّي عام: بلا
              تصنيف لكل نقطة (افتراض / معلومة منك / يحتاج تحقق) وبلا قائمة نقاط
              التحقق بروابط البحث. جرّب مرة أخرى، أو أضف تفاصيل أكثر عن العميل
              والمشكلة لتحسين النتيجة.
            </div>
          )}
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 text-sm text-neutral-300 whitespace-pre-wrap leading-7">
            {fallbackText}
          </div>
        </div>
      )}
    </div>
  );
}
