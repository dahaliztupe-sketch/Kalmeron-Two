"use client";

/**
 * Recipes — the run surface for /api/recipes/*, which existed with no caller.
 * ------------------------------------------------------------------------
 * A recipe is an ordered chain of actions across departments (launch a
 * multi-channel campaign, hire end to end, close a deal, close the month).
 * Running one does NOT execute anything: every step that needs approval is
 * queued into the founder's approvals inbox at /inbox, and only an approval
 * there runs it.
 *
 * That is why this page says so in the open. An ad recipe carries a daily
 * budget in its defaults, and Meta campaigns are created paused, but the
 * founder should still know that approving is the moment something real
 * happens.
 */

import * as React from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/contexts/AuthContext";
import {
  ArrowLeft, ChefHat, Loader2, Play, AlertTriangle, ShieldCheck, History,
} from "lucide-react";

interface RecipeStep {
  id: string;
  title: string;
  actionId: string;
  actionLabel?: string;
  requiresApproval?: boolean;
  defaults?: Record<string, unknown>;
  requiredInputs?: string[];
  rationale: string;
}

interface Recipe {
  id: string;
  title: string;
  emoji: string;
  category: string;
  description: string;
  estimatedDurationMin: number;
  involves: string[];
  steps: RecipeStep[];
}

interface RunRow {
  id: string;
  recipeId: string;
  title: string;
  status: string;
  totalSteps: number;
  pendingApprovals: number;
  completedSteps: number;
  createdAt: number | null;
}

interface RunResult {
  ok?: boolean;
  runId?: string;
  status?: string;
  pendingApprovals?: number;
  completedSteps?: number;
  steps?: { stepId: string; ok: boolean; error?: string; status?: string }[];
}

export default function RecipesPage() {
  const { user } = useAuth();
  const [recipes, setRecipes] = React.useState<Recipe[]>([]);
  const [selectedId, setSelectedId] = React.useState("");
  const [inputs, setInputs] = React.useState<Record<string, string>>({});
  const [rationale, setRationale] = React.useState("");
  const [runs, setRuns] = React.useState<RunRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [running, setRunning] = React.useState(false);
  const [result, setResult] = React.useState<RunResult | null>(null);
  const [error, setError] = React.useState("");

  const authHeaders = React.useCallback(async (): Promise<Record<string, string>> => {
    const token = await user?.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, [user]);

  React.useEffect(() => {
    async function run() {
      try {
        const res = await fetch("/api/recipes/list");
        const data = await res.json();
        const list: Recipe[] = data.recipes ?? [];
        setRecipes(list);
        if (list[0]) setSelectedId(list[0].id);
      } catch {
        setError("تعذّر تحميل الوصفات.");
      } finally {
        setLoading(false);
      }
    }
    void run();
  }, []);

  const loadRuns = React.useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch("/api/recipes/instances", { headers: await authHeaders() });
      if (!res.ok) return;
      const data = await res.json();
      setRuns(data.runs ?? []);
    } catch {
      /* history is optional */
    }
  }, [user, authHeaders]);

  React.useEffect(() => {
    async function run() {
      await loadRuns();
    }
    void run();
  }, [loadRuns]);

  const selected = recipes.find((r) => r.id === selectedId);

  const requiredFields = React.useMemo(() => {
    if (!selected) return [] as { step: RecipeStep; field: string }[];
    const out: { step: RecipeStep; field: string }[] = [];
    for (const step of selected.steps) {
      for (const field of step.requiredInputs ?? []) out.push({ step, field });
    }
    return out;
  }, [selected]);

  const key = (stepId: string, field: string) => `${stepId}.${field}`;

  const submit = async () => {
    if (!user || !selected || running) return;
    setError("");
    setResult(null);
    if (rationale.trim().length < 10) {
      setError("اكتب سبباً قصيراً (10 أحرف على الأقل) — يُسجَّل مع كل خطوة في صندوق الموافقات.");
      return;
    }
    const missing = requiredFields.filter(({ step, field }) => !(inputs[key(step.id, field)] ?? "").trim());
    if (missing.length > 0) {
      setError(`املأ الحقول المطلوبة: ${missing.map(({ step, field }) => `${step.title} → ${field}`).join("، ")}`);
      return;
    }

    setRunning(true);
    try {
      const steps = selected.steps.map((step) => {
        const input: Record<string, unknown> = {};
        for (const field of step.requiredInputs ?? []) {
          const v = (inputs[key(step.id, field)] ?? "").trim();
          if (v) input[field] = v;
        }
        return { stepId: step.id, input };
      });
      const res = await fetch("/api/recipes/run", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeaders()) },
        body: JSON.stringify({ recipeId: selected.id, steps, rationale: rationale.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "فشل تشغيل الوصفة");
      setResult(data);
      setRationale("");
      setInputs({});
      await loadRuns();
    } catch (e) {
      setError(e instanceof Error ? e.message : "فشل تشغيل الوصفة");
    } finally {
      setRunning(false);
    }
  };

  return (
    <AppShell>
      <main dir="rtl" className="mx-auto max-w-4xl px-5 py-8 md:px-8 md:py-12">
        <header className="mb-6">
          <Link href="/dashboard" className="mb-3 inline-flex items-center gap-1 text-sm text-neutral-400 hover:text-white">
            <ArrowLeft size={16} /> لوحة التحكم
          </Link>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold md:text-3xl">
            <ChefHat className="text-cyan-400" size={24} /> الوصفات
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-400">
            سلسلة خطوات جاهزة تربط أقساماً متعددة في تدفّق واحد. التشغيل هنا لا ينفّذ شيئاً:
            كل خطوة تحتاج موافقة تذهب إلى صندوق الموافقات، ولا تُنفَّذ إلا بموافقتك هناك.
          </p>
        </header>

        <p className="mb-6 flex items-start gap-2 rounded-xl border border-cyan-500/20 bg-cyan-500/[0.06] p-3 text-[11px] leading-relaxed text-cyan-200">
          <ShieldCheck size={13} className="mt-0.5 shrink-0" />
          حملات الإعلانات تُنشأ متوقفة (PAUSED) ولا تصرف شيئاً حتى تنشّطها في المنصة. الميزانية اليومية
          المكتوبة في الخطوة هي ما ستُطبَّق عند التنشيط، فراجعها قبل الموافقة.
        </p>

        {error && (
          <p className="mb-4 flex items-start gap-1.5 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-300">
            <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {error}
          </p>
        )}

        {loading ? (
          <p className="flex items-center gap-2 text-sm text-neutral-500">
            <Loader2 size={14} className="animate-spin" /> جاري التحميل...
          </p>
        ) : (
          <>
            <section className="mb-6 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5">
              <label className="mb-1 block text-xs text-neutral-400">الوصفة</label>
              <select
                value={selectedId}
                onChange={(e) => { setSelectedId(e.target.value); setInputs({}); setResult(null); }}
                className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white focus:border-cyan-400/40 focus:outline-none"
              >
                {recipes.map((r) => (
                  <option key={r.id} value={r.id}>{r.emoji} {r.title}</option>
                ))}
              </select>

              {selected && (
                <>
                  <p className="mt-2 text-xs leading-relaxed text-neutral-400">{selected.description}</p>
                  <p className="mt-1 text-[11px] text-neutral-500">
                    {selected.steps.length} خطوات · نحو {selected.estimatedDurationMin} دقيقة · {selected.involves.join(" · ")}
                  </p>

                  <ol className="mt-4 space-y-2">
                    {selected.steps.map((s, i) => (
                      <li key={s.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-white/90">{i + 1}. {s.title}</span>
                          <span className="shrink-0 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-neutral-400">
                            {s.requiresApproval === false ? "تنفيذ فوري" : "يحتاج موافقة"}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-neutral-500">{s.rationale}</p>
                        {(s.requiredInputs ?? []).map((field) => (
                          <input
                            key={field}
                            value={inputs[key(s.id, field)] ?? ""}
                            onChange={(e) => setInputs((prev) => ({ ...prev, [key(s.id, field)]: e.target.value }))}
                            placeholder={`${field}${s.defaults?.[field] !== undefined ? ` — الافتراضي: ${String(s.defaults[field])}` : ""}`}
                            className="mt-2 w-full rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-white placeholder:text-white/25 focus:border-cyan-400/40 focus:outline-none"
                          />
                        ))}
                      </li>
                    ))}
                  </ol>

                  <label className="mt-4 mb-1 block text-xs text-neutral-400">
                    لماذا تشغّل هذه الوصفة الآن؟ (يُسجَّل مع كل خطوة)
                  </label>
                  <textarea
                    value={rationale}
                    onChange={(e) => setRationale(e.target.value)}
                    rows={2}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] p-2.5 text-xs text-white placeholder:text-white/25 focus:border-cyan-400/40 focus:outline-none"
                    placeholder="مثال: نجهّز إطلاق النسخة التجريبية الأسبوع القادم."
                  />

                  <button
                    onClick={() => void submit()}
                    disabled={running || !user}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-cyan-500 disabled:opacity-50"
                  >
                    {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                    {running ? "جاري الإرسال للموافقات..." : "أرسل الخطوات للموافقة"}
                  </button>
                </>
              )}
            </section>

            {result && (
              <section className="mb-6 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.05] p-5">
                <h2 className="mb-2 text-sm font-semibold text-emerald-300">تم الإرسال</h2>
                <p className="text-xs text-white/80">
                  {result.pendingApprovals ?? 0} خطوة بانتظار موافقتك، و{result.completedSteps ?? 0} نُفِّذت فوراً.
                </p>
                <Link href="/inbox" className="mt-2 inline-block text-xs text-cyan-300 hover:text-cyan-200">
                  افتح صندوق الموافقات ←
                </Link>
              </section>
            )}

            <section className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                <History size={14} className="text-cyan-400" /> آخر التشغيلات
              </h2>
              {runs.length === 0 ? (
                <p className="text-xs text-neutral-500">لا تشغيلات بعد.</p>
              ) : (
                <ul className="space-y-2">
                  {runs.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                      <span className="truncate text-xs text-white/85">{r.title}</span>
                      <span className="shrink-0 text-[10px] text-neutral-500">
                        {r.completedSteps}/{r.totalSteps} · {r.pendingApprovals} بانتظار الموافقة
                        {r.createdAt ? ` · ${new Date(r.createdAt).toLocaleDateString("ar-EG")}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
    </AppShell>
  );
}
