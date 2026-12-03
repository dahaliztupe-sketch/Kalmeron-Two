"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/contexts/AuthContext";
import { motion, useReducedMotion } from "motion/react";
import {
  Activity, Bot, AlertTriangle, DollarSign, Target,
  Hourglass, Loader2, ArrowLeft, CheckCircle2, MapPin,
  LineChart, Zap, MessageSquare, Brain, Scale, Briefcase,
  FlaskConical, Shield, Radar, Sparkles, LayoutTemplate,
  Flame, Mic, Sun, RefreshCw,
} from "lucide-react";
import { NotificationPermissionBanner } from "@/components/ui/NotificationPermissionBanner";
import { RunwayAlarmBanner } from "@/components/runway/RunwayAlarmBanner";
import { WelcomeToast } from "@/components/onboarding/WelcomeToast";
import { UpgradeConfetti } from "@/components/ui/UpgradeConfetti";
import { FirstTimeTour } from "@/components/dashboard/FirstTimeTour";
import { OpportunityBanner } from "@/components/dashboard/OpportunityBanner";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { SmartHubSection } from "@/src/components/dashboard/SmartHubSection";
import { CompanyHealthScore } from "@/src/components/dashboard/CompanyHealthScore";
import { GoalsProgress } from "@/src/components/dashboard/GoalsProgress";
import { AIAdoptionScore } from "@/src/components/dashboard/AIAdoptionScore";
import { KalmeronAreaChart } from "@/src/components/charts";
import Link from "next/link";
import { cn } from "@/src/lib/utils";
import { isRedirectedPath } from "@/src/lib/seo/redirected-paths";

const STAGE_KEY_MAP: Record<string, string> = {
  idea: "idea",
  validation: "validation",
  foundation: "foundation",
  growth: "growth",
  scaling: "scaling",
};

interface DashboardData {
  welcome: { stage: string; companyName: string | null; industry: string | null };
  teamActivity: Array<{ convId: string; title: string; lastMessage: string; agentId: string | null; updatedAt: string | null; href: string }>;
  pendingTasks: Array<{ taskId: string; description: string; status: string }>;
  alerts: Array<{ severity: string; source: string; message: string; timestamp?: string }>;
  metrics: { dailyCostUsd: number; dailyLimit: number; agentCount: number };
  progress: { stage: string; stages: string[] };
  opportunity?: { id: string; title: string; type?: string; organizer?: string | null; deadline?: string | null; link?: string | null } | null;
}

import type { Variants } from "motion/react";

const itemV: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: "easeOut" } },
};
const containerV: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.06 } },
};
const itemVReduced: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0 } },
};
const containerVReduced: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0 } },
};

type QuickAction = { key: string; icon: React.ComponentType<{className?:string}>; href: string; color: string; bg: string };

const STAGE_QUICK_ACTIONS: Record<string, QuickAction[]> = {
  idea: [
    { key: "ideaAnalyst",   icon: Brain,        href: "/chat?q=" + encodeURIComponent("حلل فكرتي الجديدة"),                              color: "from-cyan-500 to-indigo-500",     bg: "bg-cyan-500/5 border-cyan-500/20 hover:border-cyan-400/40" },
    { key: "marketLab",     icon: FlaskConical,  href: "/ideas/analyze",                                                                   color: "from-fuchsia-500 to-pink-500",    bg: "bg-fuchsia-500/5 border-fuchsia-500/20 hover:border-fuchsia-400/40" },
    { key: "mistakeShield", icon: Shield,        href: "/chat?q=" + encodeURIComponent("ما الأخطاء القاتلة في مرحلة الفكرة؟"),             color: "from-rose-500 to-red-500",        bg: "bg-rose-500/5 border-rose-500/20 hover:border-rose-400/40" },
    { key: "legal",         icon: Scale,         href: "/chat?q=" + encodeURIComponent("ما الوثائق القانونية اللازمة للتأسيس؟"),           color: "from-amber-500 to-orange-500",    bg: "bg-amber-500/5 border-amber-500/20 hover:border-amber-400/40" },
    { key: "opportunityRadar", icon: Radar,      href: "/opportunities",                                                                   color: "from-violet-500 to-purple-500",   bg: "bg-violet-500/5 border-violet-500/20 hover:border-violet-400/40" },
    { key: "cfo",           icon: Briefcase,     href: "/chat?q=" + encodeURIComponent("احسب لي نموذج مالي أولي للفكرة"),                  color: "from-emerald-500 to-cyan-500",    bg: "bg-emerald-500/5 border-emerald-500/20 hover:border-emerald-400/40" },
  ],
  validation: [
    { key: "marketLab",     icon: FlaskConical,  href: "/customer-discovery",                                                              color: "from-fuchsia-500 to-pink-500",    bg: "bg-fuchsia-500/5 border-fuchsia-500/20 hover:border-fuchsia-400/40" },
    { key: "mistakeShield", icon: Shield,        href: "/chat?q=" + encodeURIComponent("ما أخطاء مرحلة اختبار السوق؟"),                   color: "from-rose-500 to-red-500",        bg: "bg-rose-500/5 border-rose-500/20 hover:border-rose-400/40" },
    { key: "ideaAnalyst",   icon: Brain,         href: "/chat?q=" + encodeURIComponent("كيف أتحقق من جاهزية السوق لفكرتي؟"),              color: "from-cyan-500 to-indigo-500",     bg: "bg-cyan-500/5 border-cyan-500/20 hover:border-cyan-400/40" },
    { key: "cfo",           icon: Briefcase,     href: "/chat?q=" + encodeURIComponent("احسب لي نموذج مالي للمرحلة الأولى"),              color: "from-emerald-500 to-cyan-500",    bg: "bg-emerald-500/5 border-emerald-500/20 hover:border-emerald-400/40" },
    { key: "opportunityRadar", icon: Radar,      href: "/opportunities",                                                                   color: "from-violet-500 to-purple-500",   bg: "bg-violet-500/5 border-violet-500/20 hover:border-violet-400/40" },
    { key: "legal",         icon: Scale,         href: "/legal-ai",                                                                        color: "from-amber-500 to-orange-500",    bg: "bg-amber-500/5 border-amber-500/20 hover:border-amber-400/40" },
  ],
  mvp: [
    { key: "cfo",           icon: Briefcase,     href: "/financial-model",                                                                 color: "from-emerald-500 to-cyan-500",    bg: "bg-emerald-500/5 border-emerald-500/20 hover:border-emerald-400/40" },
    { key: "legal",         icon: Scale,         href: "/legal-ai",                                                                        color: "from-amber-500 to-orange-500",    bg: "bg-amber-500/5 border-amber-500/20 hover:border-amber-400/40" },
    { key: "mistakeShield", icon: Shield,        href: "/chat?q=" + encodeURIComponent("ما أخطاء بناء MVP الشائعة؟"),                     color: "from-rose-500 to-red-500",        bg: "bg-rose-500/5 border-rose-500/20 hover:border-rose-400/40" },
    { key: "opportunityRadar", icon: Radar,      href: "/opportunities",                                                                   color: "from-violet-500 to-purple-500",   bg: "bg-violet-500/5 border-violet-500/20 hover:border-violet-400/40" },
    { key: "ideaAnalyst",   icon: Brain,         href: "/launchpad",                                                                       color: "from-cyan-500 to-indigo-500",     bg: "bg-cyan-500/5 border-cyan-500/20 hover:border-cyan-400/40" },
    { key: "marketLab",     icon: FlaskConical,  href: "/competitor-watch",                                                                color: "from-fuchsia-500 to-pink-500",    bg: "bg-fuchsia-500/5 border-fuchsia-500/20 hover:border-fuchsia-400/40" },
  ],
  foundation: [
    { key: "cfo",           icon: Briefcase,     href: "/financial-model",                                                                 color: "from-emerald-500 to-cyan-500",    bg: "bg-emerald-500/5 border-emerald-500/20 hover:border-emerald-400/40" },
    { key: "opportunityRadar", icon: Radar,      href: "/opportunities",                                                                   color: "from-violet-500 to-purple-500",   bg: "bg-violet-500/5 border-violet-500/20 hover:border-violet-400/40" },
    { key: "legal",         icon: Scale,         href: "/legal-ai",                                                                        color: "from-amber-500 to-orange-500",    bg: "bg-amber-500/5 border-amber-500/20 hover:border-amber-400/40" },
    { key: "marketLab",     icon: FlaskConical,  href: "/competitor-watch",                                                                color: "from-fuchsia-500 to-pink-500",    bg: "bg-fuchsia-500/5 border-fuchsia-500/20 hover:border-fuchsia-400/40" },
    { key: "mistakeShield", icon: Shield,        href: "/chat?q=" + encodeURIComponent("ما مخاطر مرحلة التأسيس؟"),                       color: "from-rose-500 to-red-500",        bg: "bg-rose-500/5 border-rose-500/20 hover:border-rose-400/40" },
    { key: "ideaAnalyst",   icon: Brain,         href: "/okr",                                                                            color: "from-cyan-500 to-indigo-500",     bg: "bg-cyan-500/5 border-cyan-500/20 hover:border-cyan-400/40" },
  ],
  growth: [
    { key: "marketLab",     icon: FlaskConical,  href: "/growth-lab",                                                                      color: "from-fuchsia-500 to-pink-500",    bg: "bg-fuchsia-500/5 border-fuchsia-500/20 hover:border-fuchsia-400/40" },
    { key: "opportunityRadar", icon: Radar,      href: "/opportunities",                                                                   color: "from-violet-500 to-purple-500",   bg: "bg-violet-500/5 border-violet-500/20 hover:border-violet-400/40" },
    { key: "cfo",           icon: Briefcase,     href: "/financial-model",                                                                 color: "from-emerald-500 to-cyan-500",    bg: "bg-emerald-500/5 border-emerald-500/20 hover:border-emerald-400/40" },
    { key: "ideaAnalyst",   icon: Brain,         href: "/investor-deck",                                                                   color: "from-cyan-500 to-indigo-500",     bg: "bg-cyan-500/5 border-cyan-500/20 hover:border-cyan-400/40" },
    { key: "mistakeShield", icon: Shield,        href: "/chat?q=" + encodeURIComponent("ما أخطاء مرحلة النمو القاتلة؟"),                  color: "from-rose-500 to-red-500",        bg: "bg-rose-500/5 border-rose-500/20 hover:border-rose-400/40" },
    { key: "legal",         icon: Scale,         href: "/legal-ai",                                                                        color: "from-amber-500 to-orange-500",    bg: "bg-amber-500/5 border-amber-500/20 hover:border-amber-400/40" },
  ],
  scaling: [
    { key: "opportunityRadar", icon: Radar,      href: "/opportunities",                                                                   color: "from-violet-500 to-purple-500",   bg: "bg-violet-500/5 border-violet-500/20 hover:border-violet-400/40" },
    { key: "cfo",           icon: Briefcase,     href: "/financial-model",                                                                 color: "from-emerald-500 to-cyan-500",    bg: "bg-emerald-500/5 border-emerald-500/20 hover:border-emerald-400/40" },
    { key: "marketLab",     icon: FlaskConical,  href: "/growth-lab",                                                                      color: "from-fuchsia-500 to-pink-500",    bg: "bg-fuchsia-500/5 border-fuchsia-500/20 hover:border-fuchsia-400/40" },
    { key: "mistakeShield", icon: Shield,        href: "/chat?q=" + encodeURIComponent("ما مخاطر مرحلة التوسع؟"),                        color: "from-rose-500 to-red-500",        bg: "bg-rose-500/5 border-rose-500/20 hover:border-rose-400/40" },
    { key: "ideaAnalyst",   icon: Brain,         href: "/hr-ai",                                                                          color: "from-cyan-500 to-indigo-500",     bg: "bg-cyan-500/5 border-cyan-500/20 hover:border-cyan-400/40" },
    { key: "legal",         icon: Scale,         href: "/legal-ai",                                                                        color: "from-amber-500 to-orange-500",    bg: "bg-amber-500/5 border-amber-500/20 hover:border-amber-400/40" },
  ],
};

// ── Quick action usage tracking ────────────────────────────────────────────
// Primary store: Firestore via /api/dashboard/quick-action-click (per-user,
// cross-device).  localStorage provides optimistic local increments so the
// order updates immediately on click without waiting for the API round-trip.
const USAGE_LS_KEY = "kalmeron_qa_usage_v1";

function loadLocalUsage(): Record<string, number> {
  try {
    const raw = localStorage.getItem(USAGE_LS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch { return {}; }
}

function mergedCounts(
  local: Record<string, number>,
  remote: Record<string, number>
): Record<string, number> {
  const merged: Record<string, number> = { ...remote };
  for (const [k, v] of Object.entries(local)) {
    merged[k] = (merged[k] || 0) + v;
  }
  return merged;
}

function sortByUsage(actions: QuickAction[], counts: Record<string, number>): QuickAction[] {
  return [...actions].sort((a, b) => (counts[b.key] || 0) - (counts[a.key] || 0));
}

export default function DashboardPage() {
  const t = useTranslations("Dashboard");
  const tStagesRaw = useTranslations("Dashboard.stages");
  const tStages = tStagesRaw as unknown as (k: string) => string;
  const tStatus = useTranslations("Dashboard.status");
  const tQuickRaw = useTranslations("Dashboard.quickActionItems");
  const tQuick = tQuickRaw as unknown as (k: string) => string;
  const tDiscover = useTranslations("Dashboard.discover");
  const { user, dbUser } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [chartData, setChartData] = useState<Array<{ day: string; cost: number; tokens: number }>>([]);
  // Initialize quick actions with the idea-stage defaults so there are always
  // 6 actions visible even before auth/dbUser hydrates (guest fallback).
  const [quickActions, setQuickActions] = useState<QuickAction[]>(
    () => STAGE_QUICK_ACTIONS.idea
  );
  const [remoteUsage, setRemoteUsage] = useState<Record<string, number>>({});
  const reduce = useReducedMotion();

  // Fetch Firestore usage counts, then merge with localStorage for ordering
  useEffect(() => {
    const stageKey = dbUser?.startup_stage as string;
    const baseActions = STAGE_QUICK_ACTIONS[stageKey] ?? STAGE_QUICK_ACTIONS.idea;

    (async () => {
      // Immediate sort from localStorage while remote loads
      const localCounts = loadLocalUsage();
      setQuickActions(sortByUsage(baseActions, localCounts));

      // Fetch Firestore counts and re-sort (only when authenticated)
      if (!user) return;
      try {
        const token = await user.getIdToken().catch(() => null);
        if (!token) return;
        const res = await fetch("/api/dashboard/quick-action-click", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const { counts } = await res.json() as { counts: Record<string, number> };
        setRemoteUsage(counts);
        const merged = mergedCounts(localCounts, counts);
        setQuickActions(sortByUsage(baseActions, merged));
      } catch { /* best-effort */ }
    })();
  }, [user, dbUser?.startup_stage]);

  const handleQuickActionClick = (actionKey: string) => {
    // Optimistic local increment
    const localCounts = loadLocalUsage();
    try {
      localCounts[actionKey] = (localCounts[actionKey] || 0) + 1;
      localStorage.setItem(USAGE_LS_KEY, JSON.stringify(localCounts));
    } catch {}
    const stageKey = dbUser?.startup_stage as string;
    const baseActions = STAGE_QUICK_ACTIONS[stageKey] ?? STAGE_QUICK_ACTIONS.idea;
    setQuickActions(sortByUsage(baseActions, mergedCounts(localCounts, remoteUsage)));

    // Persist to Firestore asynchronously
    if (user) {
      user.getIdToken().then((token) =>
        fetch("/api/dashboard/quick-action-click", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ actionKey }),
        })
      ).then((res) => {
        if (res?.ok) {
          setRemoteUsage((prev) => ({ ...prev, [actionKey]: (prev[actionKey] || 0) + 1 }));
        }
      }).catch(() => {});
    }
  };

  useEffect(() => {
    let cancel = false;
    const load = async () => {
      try {
        const token = user ? await user.getIdToken().catch(() => null) : null;
        const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
        const [r, rc] = await Promise.all([
          fetch("/api/dashboard", { headers, cache: "no-store" }),
          fetch("/api/usage/daily?days=7&locale=ar", { headers, cache: "no-store" }),
        ]);
        if (!r.ok) throw new Error(String(r.status));
        const j = await r.json();
        if (!cancel) { setData(j); setError(null); }
        if (rc.ok) {
          const jc = await rc.json();
          if (!cancel && Array.isArray(jc.chartData)) setChartData(jc.chartData);
        }
      } catch {
        if (!cancel) setError(t("loadError"));
      } finally {
        if (!cancel) setLoading(false);
      }
    };
    load();
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      load();
    }, 30000);
    const onVis = () => { if (document.visibilityState === "visible") load(); };
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVis);
    return () => {
      cancel = true;
      clearInterval(id);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVis);
    };
  }, [user, t]);

  const stageIndex = data ? Math.max(0, data.progress.stages.indexOf(data.progress.stage)) : 0;
  const stageProgressPct = data ? ((stageIndex + 1) / data.progress.stages.length) * 100 : 0;
  const userName = dbUser?.name || user?.displayName || t("defaultName");
  const firstName = userName.split(" ")[0];

  const stageLabel = (raw: string): string => {
    const key = STAGE_KEY_MAP[raw];
    if (!key) return raw;
    try {
      return tStages(key);
    } catch {
      return raw;
    }
  };

  return (
    <AppShell>
      <WelcomeToast />
      <FirstTimeTour />
      <UpgradeConfetti />
      <div dir="rtl" className="max-w-7xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-xs text-emerald-400 font-medium uppercase tracking-wide">{t("headerEyebrow")}</span>
            </div>
            <h1 className="font-display text-3xl md:text-4xl font-extrabold text-white">
              {(() => {
                const raw = t("greeting", { name: "§" });
                const [before, after] = raw.split("§");
                return <>{before}<span className="brand-gradient-text">{firstName}</span>{after ?? ""}</>;
              })()}
            </h1>
            <p className="text-text-secondary text-sm mt-1">{t("subtitle")}</p>
          </div>
          <Link href="/chat"
            className="hidden md:flex btn-primary items-center gap-2 text-sm font-bold px-5 py-2.5 rounded-xl"
          >
            <MessageSquare className="w-4 h-4" /> {t("newConversation")}
          </Link>
        </div>

        <NotificationPermissionBanner userId={user?.uid} className="mb-5" />

        <RunwayAlarmBanner />

        {data && <OpportunityBanner opportunity={data.opportunity} />}

        <ErrorBoundary>
          <SmartHubSection />
        </ErrorBoundary>

        {loading ? (
          <PageSkeleton />
        ) : error || !data ? (
          <div className="glass-panel p-6 rounded-2xl space-y-4" dir="rtl">
            <div className="text-rose-300 text-sm">{error || t("noData")}</div>
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => window.location.reload()}
                className="flex items-center gap-2 text-xs text-white bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/30 px-4 py-2 rounded-xl transition-all"
              >
                <RefreshCw className="w-3.5 h-3.5" /> إعادة المحاولة
              </button>
              <Link
                href="/chat"
                className="flex items-center gap-2 text-xs text-white bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/25 px-4 py-2 rounded-xl transition-all"
              >
                <MessageSquare className="w-3.5 h-3.5" /> ابدأ محادثة مع كلميرون
              </Link>
            </div>
          </div>
        ) : (
          <motion.div variants={reduce ? containerVReduced : containerV} initial="hidden" animate="show" className="space-y-4 md:space-y-5">

            <motion.div variants={reduce ? itemVReduced : itemV} className="glass-panel rounded-3xl p-6 relative overflow-hidden">
              <ErrorBoundary>
              <div className="absolute -top-24 -left-24 w-72 h-72 rounded-full bg-indigo-600/10 blur-3xl pointer-events-none" />
              <div className="absolute -bottom-20 -right-20 w-64 h-64 rounded-full bg-cyan-600/8 blur-3xl pointer-events-none" />
              <div className="relative grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <p className="text-text-secondary text-sm mb-1 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-brand-cyan" />
                    {t("stage")}
                  </p>
                  <div className="flex items-baseline gap-2 mb-4">
                    <span className="font-display text-2xl font-extrabold brand-gradient-text">
                      {stageLabel(data.welcome.stage)}
                    </span>
                    {data.welcome.companyName && (
                      <span className="text-sm text-neutral-400">· {data.welcome.companyName}</span>
                    )}
                  </div>
                  <div className="w-full h-2.5 bg-white/[0.06] rounded-full overflow-hidden mb-2">
                    <motion.div
                      initial={{ width: 0 }} animate={{ width: `${stageProgressPct}%` }}
                      transition={{ duration: 1.2, ease: "easeOut", delay: 0.3 }}
                      className="h-full bg-gradient-to-r from-cyan-400 via-indigo-500 to-fuchsia-500 rounded-full"
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-text-secondary uppercase tracking-wider">
                    {data.progress.stages.map((s, i) => (
                      <span key={s} className={cn(i <= stageIndex && "text-brand-cyan font-semibold")}>
                        {stageLabel(s)}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-white/[0.04] border border-white/[0.06] p-4 text-center">
                    <DollarSign className="w-4 h-4 text-emerald-400 mx-auto mb-1.5" />
                    <div className="text-2xl font-extrabold text-white">${data.metrics.dailyCostUsd.toFixed(2)}</div>
                    <div className="text-[11px] text-text-secondary mt-0.5">{t("dailyCost")}</div>
                  </div>
                  <div className="rounded-2xl bg-white/[0.04] border border-white/[0.06] p-4 text-center">
                    <Bot className="w-4 h-4 text-brand-cyan mx-auto mb-1.5" />
                    <div className="text-2xl font-extrabold text-white">{data.metrics.agentCount}</div>
                    <div className="text-[11px] text-text-secondary mt-0.5">{t("activeAgentsShort")}</div>
                  </div>
                </div>
              </div>
              </ErrorBoundary>
            </motion.div>

            <motion.div variants={reduce ? itemVReduced : itemV}>
              <ErrorBoundary>
              <h2 className="text-sm font-semibold text-neutral-400 mb-3 flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-400" /> {t("quickActions")}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 md:gap-3">
                {quickActions.map((action) => {
                  const Icon = action.icon;
                  const label = tQuick(`${action.key}.label`);
                  const desc = tQuick(`${action.key}.desc`);
                  return (
                    <Link key={action.key} href={action.href}
                      onClick={() => handleQuickActionClick(action.key)}
                      className={cn(
                        "group rounded-2xl border p-3 md:p-4 text-center transition-all card-lift",
                        action.bg
                      )}
                    >
                      <div className={`w-9 h-9 md:w-10 md:h-10 rounded-xl bg-gradient-to-br ${action.color} flex items-center justify-center mx-auto mb-2.5 shadow-lg group-hover:scale-110 transition-transform`}>
                        <Icon className="w-4 h-4 md:w-5 md:h-5 text-white" />
                      </div>
                      <div className="font-bold text-white text-xs md:text-sm leading-tight">{label}</div>
                      <div className="text-[10px] text-neutral-400 mt-0.5 leading-tight hidden md:block">{desc}</div>
                    </Link>
                  );
                })}
              </div>
              </ErrorBoundary>
            </motion.div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-5">
              <motion.div variants={reduce ? itemVReduced : itemV} className="glass-panel rounded-3xl p-6 md:col-span-2">
                <ErrorBoundary>
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-brand-blue" />
                    <h3 className="text-base font-bold text-white">{t("teamActivity")}</h3>
                  </div>
                  {/* There is no roadmap page: /roadmap redirects back to /dashboard,
                      so this link only bounced the user to where they already were.
                      Removed rather than pointed somewhere unrelated. */}

                </div>
                {data.teamActivity.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-10 text-center">
                    <div className="relative w-16 h-16 mb-4">
                      <div className="absolute inset-0 rounded-2xl bg-indigo-500/10 border border-indigo-500/20" />
                      <div className="absolute inset-0 rounded-2xl bg-indigo-500/5 blur-xl" />
                      <div className="relative w-full h-full flex items-center justify-center">
                        <Sparkles className="w-7 h-7 text-indigo-400" />
                      </div>
                    </div>
                    <p className="text-white font-semibold text-sm mb-1">{t("noActivity")}</p>
                    <p className="text-text-secondary text-xs mb-4 max-w-[200px] leading-relaxed">
                      ابدأ محادثتك الأولى مع أي مساعد ذكي وستظهر الأنشطة هنا فور انطلاقها.
                    </p>
                    <div className="flex flex-col sm:flex-row items-center gap-2">
                      <Link
                        href="/chat"
                        className="inline-flex items-center gap-2 bg-gradient-to-r from-indigo-500/20 to-cyan-500/10 border border-indigo-500/30 text-indigo-300 text-xs font-bold px-4 py-2 rounded-xl hover:border-indigo-400/60 hover:text-indigo-200 transition-all"
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> {t("startConversation")}
                      </Link>
                      <Link
                        href="/departments/marketing"
                        className="text-xs text-text-secondary hover:text-white transition-colors"
                      >
                        أو تصفّح الأقسام
                      </Link>
                    </div>
                  </div>
                ) : (
                  <ul className="space-y-3">
                    {data.teamActivity.slice(0, 10).map((conv) => (
                      <li key={conv.convId} className="flex items-start gap-3 text-sm group">
                        <div className="w-2 h-2 rounded-full mt-2 shrink-0 bg-brand-blue/60 group-hover:bg-brand-blue transition-colors" />
                        <Link href={conv.href} className="flex-1 min-w-0 hover:text-white transition-colors">
                          <span className="text-white/90 font-medium truncate block leading-tight">{conv.title}</span>
                          {conv.lastMessage && (
                            <span className="text-text-secondary text-xs leading-relaxed line-clamp-1 mt-0.5">{conv.lastMessage}</span>
                          )}
                        </Link>
                        {conv.updatedAt && (
                          <span className="text-[10px] text-neutral-400 shrink-0 mt-0.5">
                            {new Date(conv.updatedAt).toLocaleDateString("ar-EG", { month: "short", day: "numeric" })}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                </ErrorBoundary>
              </motion.div>

              <motion.div variants={reduce ? itemVReduced : itemV} className="space-y-4">
                <ErrorBoundary>
                <div className="block glass-panel rounded-3xl p-5">
                  <div className="flex items-center gap-2 mb-2">
                    <Sun className="w-4 h-4 text-amber-400" />
                    <h3 className="text-sm font-bold text-white">{t("dailyBrief")}</h3>
                  </div>
                  <p className="text-xs text-text-secondary leading-relaxed">
                    {t("dailyBriefDesc")}
                  </p>
                  <div className="mt-3 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                    <span className="text-[10px] text-amber-400 font-medium">{t("dailyBriefReady")}</span>
                  </div>
                </div>

                <div className="glass-panel rounded-3xl p-5">
                  <div className="flex items-center gap-2 mb-3">
                    <Hourglass className="w-4 h-4 text-amber-400" />
                    <h3 className="text-sm font-bold text-white">{t("pending")}</h3>
                  </div>
                  {data.pendingTasks.length === 0 ? (
                    <div className="flex items-center gap-2 text-text-secondary text-xs">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      {t("noPending")}
                    </div>
                  ) : (
                    <ul className="space-y-2">
                      {data.pendingTasks.slice(0, 3).map((task) => (
                        <li key={task.taskId} className="text-xs text-text-secondary leading-relaxed border-r-2 border-amber-400/60 pr-3">
                          {task.description}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="glass-panel rounded-3xl p-5">
                  <div className="flex items-center gap-2 mb-3">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    <h3 className="text-sm font-bold text-white">{t("alerts")}</h3>
                  </div>
                  {data.alerts.length === 0 ? (
                    <div className="flex items-center gap-2 text-text-secondary text-xs">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      {t("allClear")}
                    </div>
                  ) : (
                    <ul className="space-y-2">
                      {data.alerts.slice(0, 3).map((a, i) => (
                        <li key={i} className="text-xs text-text-secondary">
                          <span className="text-amber-300 font-mono text-[10px] ml-1">{a.source}</span>
                          {a.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                </ErrorBoundary>
              </motion.div>
            </div>

            {/* Company Health Score + Consumption Chart + Opportunity */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-5">
              <motion.div variants={reduce ? itemVReduced : itemV}>
                <ErrorBoundary>
                  <CompanyHealthScore />
                </ErrorBoundary>
              </motion.div>

              <motion.div variants={reduce ? itemVReduced : itemV} className="glass-panel rounded-3xl p-6">
                <ErrorBoundary>
                <div className="flex items-center gap-2 mb-4">
                  <LineChart className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-base font-bold text-white">{t("consumption")}</h3>
                </div>
                <KalmeronAreaChart
                  height={160}
                  xKey="day"
                  yKeys={["cost"]}
                  labels={{ cost: "USD" }}
                  data={chartData.length > 0
                    ? chartData
                    : (() => {
                        const today = +(data.metrics.dailyCostUsd || 0).toFixed(2);
                        const days = ["س", "أ", "ث", "ر", "خ", "ج", "اليوم"];
                        return days.map((d, i) => ({ day: d, cost: i === days.length - 1 ? today : 0 }));
                      })()
                  }
                />
                <p className="text-[10px] text-text-secondary/60 mt-2">{t("consumptionFootnote")}</p>
                </ErrorBoundary>
              </motion.div>

              <motion.div variants={reduce ? itemVReduced : itemV} className="glass-panel rounded-3xl p-6 relative overflow-hidden">
                <ErrorBoundary>
                <div className="absolute -bottom-10 -right-10 w-48 h-48 rounded-full bg-brand-blue/10 blur-3xl pointer-events-none" />
                <div className="relative">
                  <div className="flex items-center gap-2 mb-3">
                    <Target className="w-4 h-4 text-brand-blue" />
                    <h3 className="text-base font-bold text-white">{t("opportunityRadar")}</h3>
                  </div>
                  {data.opportunity ? (
                    <>
                      <h4 className="text-white font-bold mb-2 leading-snug">{data.opportunity.title}</h4>
                      <div className="text-xs text-text-secondary mb-3 space-y-1">
                        {data.opportunity.organizer && (
                          <div>{t("opportunityOrganizer")}: <span className="text-white/80">{data.opportunity.organizer}</span></div>
                        )}
                        {data.opportunity.deadline && (
                          <div>{t("opportunityDeadline")}: <span className="text-amber-400 font-medium">{data.opportunity.deadline}</span></div>
                        )}
                      </div>
                      <Link href={data.opportunity.link || "/opportunities"} className="inline-flex items-center gap-2 text-brand-cyan text-sm font-bold hover:gap-3 transition-all">
                        {t("opportunityDetails")} <ArrowLeft className="w-4 h-4" />
                      </Link>
                    </>
                  ) : (
                    <>
                      <p className="text-text-secondary text-sm mb-4 leading-relaxed">
                        {t("noOpportunity")}
                      </p>
                      <Link href="/opportunities" className="inline-flex items-center gap-2 text-brand-cyan text-sm font-bold hover:gap-3 transition-all">
                        {t("openRadar")} <ArrowLeft className="w-4 h-4" />
                      </Link>
                    </>
                  )}
                </div>
                </ErrorBoundary>
              </motion.div>
            </div>

            {/* Goals Progress */}
            <motion.div variants={reduce ? itemVReduced : itemV}>
              <ErrorBoundary>
                <GoalsProgress />
              </ErrorBoundary>
            </motion.div>

            {/* AI Adoption Score + New Tools */}
            <motion.div variants={reduce ? itemVReduced : itemV}>
              <ErrorBoundary>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <AIAdoptionScore metrics={data?.metrics} />
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { href: "/ideas/canvas", label: "كانفاس الأعمال", desc: "صمّم نموذج عملك كاملاً", color: "from-fuchsia-500/10 to-purple-500/5 border-fuchsia-500/20", icon: "🗺️" },
                    { href: "/customer-discovery", label: "اكتشاف العملاء", desc: "Mom Test للسوق المصري", color: "from-cyan-500/10 to-blue-500/5 border-cyan-500/20", icon: "🎯" },
                    { href: "/contract-review", label: "مراجع العقود", desc: "حلّل عقودك بالذكاء", color: "from-amber-500/10 to-orange-500/5 border-amber-500/20", icon: "📜" },
                    { href: "/cofounder-health", label: "صحة الفريق", desc: "فحص ديناميكيات المؤسسين", color: "from-violet-500/10 to-purple-500/5 border-violet-500/20", icon: "🤝" },
                    { href: "/pitch-practice", label: "تدريب الـ Pitch", desc: "تغذية راجعة من مستثمر AI", color: "from-rose-500/10 to-pink-500/5 border-rose-500/20", icon: "🎤" },
                    { href: "/competitor-watch", label: "رصد المنافسين", desc: "SWOT + فجوات + تميّز", color: "from-red-500/10 to-orange-500/5 border-red-500/20", icon: "👁️" },
                    { href: "/decision-journal", label: "دفتر القرارات", desc: "Pre/Post mortem بالذكاء الاصطناعي", color: "from-indigo-500/10 to-blue-500/5 border-indigo-500/20", icon: "📖" },
                    { href: "/smart-pricing", label: "التسعير الذكي", desc: "استراتيجية تسعير للسوق المصري", color: "from-emerald-500/10 to-green-500/5 border-emerald-500/20", icon: "💰" },
                    { href: "/financial-model", label: "النموذج المالي", desc: "توقعات + نقطة تعادل + Unit Economics", color: "from-blue-500/10 to-indigo-500/5 border-blue-500/20", icon: "📊" },
                    { href: "/growth-lab", label: "مختبر النمو", desc: "استراتيجيات Growth للسوق المصري", color: "from-violet-500/10 to-fuchsia-500/5 border-violet-500/20", icon: "🚀" },
                    { href: "/hr-ai", label: "مساعد HR", desc: "وصف وظيفي + مقابلات + عروض عمل", color: "from-amber-500/10 to-orange-500/5 border-amber-500/20", icon: "👥" },
                    { href: "/market-intelligence", label: "استخبارات السوق", desc: "تحليل السوق المصري والعربي", color: "from-cyan-500/10 to-teal-500/5 border-cyan-500/20", icon: "🌍" },
                    { href: "/email-ai", label: "كاتب البريد الذكي", desc: "Cold outreach + متابعة + عروض", color: "from-purple-500/10 to-indigo-500/5 border-purple-500/20", icon: "📧" },
                    { href: "/sales-coach", label: "مدرّب المبيعات", desc: "سكريبتات + اعتراضات + إغلاق", color: "from-green-500/10 to-emerald-500/5 border-green-500/20", icon: "💼" },
                  ].filter(({ href }) => !isRedirectedPath(href)).map(({ href, label, desc, color, icon }) => (
                    <Link key={href} href={href} className={`group relative overflow-hidden rounded-2xl border bg-gradient-to-br ${color} p-4 hover:scale-[1.02] transition-all`}>
                      <div className="text-2xl mb-2">{icon}</div>
                      <div className="text-xs font-bold text-white mb-0.5">{label}</div>
                      <div className="text-[10px] text-white/40 leading-tight">{desc}</div>
                      <div className="absolute top-2 left-2 text-[9px] text-white/30 border border-white/10 rounded-full px-1.5 py-0.5 font-medium">جديد</div>
                    </Link>
                  ))}
                </div>
              </div>
              </ErrorBoundary>
            </motion.div>

            <motion.div variants={reduce ? itemVReduced : itemV}>
              <ErrorBoundary>
              <h2 className="text-sm font-semibold text-neutral-400 mb-3 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-fuchsia-400" /> {t("discoverMore")}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Link href="/company-builder" className="group glass-panel rounded-2xl p-5 hover:border-amber-500/30 transition-all flex items-center gap-4">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center flex-shrink-0">
                    <LayoutTemplate className="w-5 h-5 text-amber-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold text-white">{tDiscover("templates.title")}</div>
                    <div className="text-xs text-neutral-400 mt-0.5">{tDiscover("templates.desc")}</div>
                  </div>
                  <ArrowLeft className="w-4 h-4 text-neutral-400 group-hover:text-white transition-colors flex-shrink-0" />
                </Link>
                <Link href="/ideas/analyze" className="group glass-panel rounded-2xl p-5 hover:border-rose-500/30 transition-all flex items-center gap-4">
                  <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-center flex-shrink-0">
                    <Flame className="w-5 h-5 text-rose-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold text-white">{tDiscover("trendingTools.title")}</div>
                    <div className="text-xs text-neutral-400 mt-0.5">{tDiscover("trendingTools.desc")}</div>
                  </div>
                  <ArrowLeft className="w-4 h-4 text-neutral-400 group-hover:text-white transition-colors flex-shrink-0" />
                </Link>
                {!isRedirectedPath("/brand-voice") && (
<Link href="/brand-voice" className="group glass-panel rounded-2xl p-5 hover:border-pink-500/30 transition-all flex items-center gap-4">
                                  <div className="w-10 h-10 rounded-xl bg-pink-500/10 border border-pink-500/25 flex items-center justify-center flex-shrink-0">
                                    <Mic className="w-5 h-5 text-pink-400" />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <div className="text-sm font-bold text-white">{tDiscover("brandVoice.title")}</div>
                                    <div className="text-xs text-neutral-400 mt-0.5">{tDiscover("brandVoice.desc")}</div>
                                  </div>
                                  <ArrowLeft className="w-4 h-4 text-neutral-400 group-hover:text-white transition-colors flex-shrink-0" />
                                </Link>
                )}
              </div>
              </ErrorBoundary>
            </motion.div>

          </motion.div>
        )}
      </div>
    </AppShell>
  );
}
