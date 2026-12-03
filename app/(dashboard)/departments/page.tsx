"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import Link from "next/link";
import { motion } from "motion/react";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import {
  Megaphone, TrendingUp, Settings, Wallet, Users, Heart, Scale,
  Building2, ArrowLeft, MessageSquareText, Network, Activity, Bot, Loader2,
} from "lucide-react";
import { cn } from "@/src/lib/utils";

/**
 * Departments, read from the agent registry rather than typed by hand.
 *
 * This page used to carry a hardcoded list that said "7 أقسام" and "36+ وكلاء"
 * while the platform's own hierarchy had ten departments and a different agent
 * count. Numbers a visitor can check against /api/org-chart have to come from
 * the same place, or they rot silently. The presentation below is only styling:
 * which icon and colour a department gets, and one line of plain Arabic.
 */

interface ApiDepartment {
  id: string;
  nameAr: string;
  head: string;
  agentCount: number;
  agents: { id: string; displayNameAr: string; description: string }[];
  capabilities: string[];
}

interface ApiExecutive {
  role: string;
  agentId: string;
  nameAr: string;
  titleAr: string;
  department: string;
  directReports: string[];
  mandate: string;
  kpis: string[];
}

interface OrgChart {
  executives: ApiExecutive[];
  departments: ApiDepartment[];
  stats: { totalDepartments: number; totalAgents: number };
}

const PRESENTATION: Record<
  string,
  {
    icon: React.ComponentType<{ className?: string }>;
    color: string;
    border: string;
    bg: string;
    description: string;
  }
> = {
  marketing: {
    icon: Megaphone,
    color: "from-pink-500 to-rose-500",
    border: "border-pink-500/25 hover:border-pink-400/50",
    bg: "bg-pink-500/[0.06]",
    description: "هوية العلامة، استراتيجية المحتوى، وجذب العملاء",
  },
  sales: {
    icon: TrendingUp,
    color: "from-emerald-500 to-teal-500",
    border: "border-emerald-500/25 hover:border-emerald-400/50",
    bg: "bg-emerald-500/[0.06]",
    description: "تحويل العملاء المحتملين إلى عملاء يدفعون",
  },
  operations: {
    icon: Settings,
    color: "from-cyan-500 to-blue-500",
    border: "border-cyan-500/25 hover:border-cyan-400/50",
    bg: "bg-cyan-500/[0.06]",
    description: "بناء المنتج وإدارة العمليات اليومية",
  },
  finance: {
    icon: Wallet,
    color: "from-amber-500 to-orange-500",
    border: "border-amber-500/25 hover:border-amber-400/50",
    bg: "bg-amber-500/[0.06]",
    description: "المدرج المالي، التكاليف، والتخطيط المالي",
  },
  hr: {
    icon: Users,
    color: "from-violet-500 to-purple-500",
    border: "border-violet-500/25 hover:border-violet-400/50",
    bg: "bg-violet-500/[0.06]",
    description: "التوظيف، الفريق، وثقافة الشركة",
  },
  support: {
    icon: Heart,
    color: "from-rose-500 to-pink-500",
    border: "border-rose-500/25 hover:border-rose-400/50",
    bg: "bg-rose-500/[0.06]",
    description: "دعم العملاء وتجربتهم مع المنتج",
  },
  legal: {
    icon: Scale,
    color: "from-slate-400 to-slate-600",
    border: "border-slate-400/25 hover:border-slate-300/50",
    bg: "bg-slate-400/[0.06]",
    description: "العقود، الالتزام، والمخاطر القانونية",
  },
  technology: {
    icon: Bot,
    color: "from-indigo-500 to-blue-600",
    border: "border-indigo-500/25 hover:border-indigo-400/50",
    bg: "bg-indigo-500/[0.06]",
    description: "الهندسة التقنية والبنية التحتية",
  },
  strategy: {
    icon: Network,
    color: "from-teal-500 to-cyan-600",
    border: "border-teal-500/25 hover:border-teal-400/50",
    bg: "bg-teal-500/[0.06]",
    description: "التوجه العام والأهداف بعيدة المدى",
  },
  monitoring: {
    icon: Activity,
    color: "from-lime-500 to-emerald-600",
    border: "border-lime-500/25 hover:border-lime-400/50",
    bg: "bg-lime-500/[0.06]",
    description: "متابعة المؤشرات والتنبيه المبكر",
  },
};

/** Departments that have a written detail page. Others get a card without a link. */
const DETAIL_SLUGS = new Set([
  "marketing",
  "sales",
  "operations",
  "finance",
  "hr",
  "support",
  "legal",
]);

const FALLBACK = {
  icon: Building2,
  color: "from-neutral-500 to-neutral-700",
  border: "border-white/15 hover:border-white/25",
  bg: "bg-white/[0.04]",
  description: "قسم متخصص داخل الشركة",
};

export default function DepartmentsPage() {
  const [org, setOrg] = useState<OrgChart | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const res = await fetch("/api/org-chart", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as OrgChart;
        if (alive) setOrg(data);
      } catch {
        if (alive) setFailed(true);
      }
    }
    void load();
    return () => {
      alive = false;
    };
  }, []);

  const departments = org?.departments ?? [];
  /**
   * The registry total and the sum of the department rosters are different
   * numbers: some agents (the executive bench) sit outside any department.
   * Showing the registry total next to department cards invites a visitor to add
   * the cards up and get a different answer, so the stat bar reports what the
   * cards actually contain and names the leadership separately.
   */
  const agentsInDepartments = departments.reduce((n, d) => n + (d.agentCount ?? 0), 0);
  const executiveCount = org?.executives?.length ?? 0;

  return (
    <AppShell>
      <ErrorBoundary>
        <div dir="rtl" className="max-w-6xl mx-auto space-y-8">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-2"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-brand-cyan/70 uppercase tracking-wider">
              <Building2 className="w-3.5 h-3.5" />
              <span>هيكل الشركة</span>
            </div>
            <h1 className="font-display text-3xl md:text-4xl font-extrabold text-white leading-tight">
              أقسام شركتك
            </h1>
            <p className="text-text-secondary text-sm md:text-base max-w-2xl leading-relaxed">
              {org
                ? `${departments.length} أقسام متخصصة و${agentsInDepartments} وكيلاً داخلها، إضافة إلى ${executiveCount} أدوار قيادية — كل الأرقام مقروءة من سجل الوكلاء، لا مكتوبة بخط اليد.`
                : "فريقك من الوكلاء الذكيين موزّع على أقسام متخصصة، كل قسم يفهم سوقك ويتحدث لغتك."}
            </p>
          </motion.div>

          {failed ? (
            <div className="glass-panel rounded-2xl p-6 text-center">
              <p className="text-sm text-white font-bold mb-1">تعذّر تحميل الهيكل</p>
              <p className="text-xs text-text-secondary">
                لم نعرض أرقامًا تقديرية بدلًا من الحقيقية. أعد تحميل الصفحة، ولو استمر الخطأ فراجع{" "}
                <Link href="/system-health" className="text-brand-cyan hover:underline">
                  صحة النظام
                </Link>
                .
              </p>
            </div>
          ) : !org ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-text-secondary">
              <Loader2 className="w-4 h-4 animate-spin" />
              جارٍ تحميل الهيكل…
            </div>
          ) : (
            <>
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.1 }}
                className="grid grid-cols-3 gap-3"
              >
                {[
                  { label: "الأقسام", value: String(departments.length), icon: Building2 },
                  { label: "وكلاء داخل الأقسام", value: String(agentsInDepartments), icon: MessageSquareText },
                  { label: "أدوار قيادية", value: String(executiveCount), icon: Network },
                ].map((stat) => {
                  const Icon = stat.icon;
                  return (
                    <div key={stat.label} className="glass-panel rounded-2xl p-4 text-center">
                      <Icon className="w-4 h-4 text-brand-cyan/60 mx-auto mb-1.5" />
                      <p className="font-display text-xl md:text-2xl font-extrabold text-white">
                        {stat.value}
                      </p>
                      <p className="text-[11px] text-text-secondary mt-0.5">{stat.label}</p>
                    </div>
                  );
                })}
              </motion.div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {departments.map((dept, i) => {
                  const look = PRESENTATION[dept.id] ?? FALLBACK;
                  const Icon = look.icon;
                  return (
                    <motion.div
                      key={dept.id}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, delay: 0.15 + i * 0.04, ease: [0.22, 1, 0.36, 1] }}
                    >
                      {(() => {
                        const classes = cn(
                          "group block rounded-2xl border p-5 transition-all duration-200",
                          look.bg,
                          look.border,
                          DETAIL_SLUGS.has(dept.id) && "hover:-translate-y-1",
                        );
                        const inner = (
                          <>
                        <div className="flex items-start justify-between mb-4">
                          <div
                            className={`w-10 h-10 rounded-xl bg-gradient-to-br ${look.color} flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform duration-200`}
                          >
                            <Icon className="w-5 h-5 text-white" />
                          </div>
                          <span className="text-[10px] font-semibold text-text-secondary bg-white/[0.05] border border-white/[0.08] px-2 py-0.5 rounded-full">
                            {dept.agentCount} وكلاء
                          </span>
                        </div>

                        <h2 className="font-bold text-base text-white mb-1">{dept.nameAr}</h2>
                        <p className="text-xs text-text-secondary leading-relaxed mb-4">
                          {look.description}
                        </p>

                        <div className="space-y-1 mb-4">
                          {(dept.agents ?? []).slice(0, 3).map((a) => (
                            <div
                              key={a.id}
                              className="flex items-center gap-2 text-[11px] text-white/40"
                            >
                              <span className="w-1 h-1 rounded-full bg-white/20 shrink-0" />
                              <span className="truncate">{a.displayNameAr}</span>
                            </div>
                          ))}
                        </div>

                        {DETAIL_SLUGS.has(dept.id) ? (
                          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-white/40 group-hover:text-white/70 transition-colors">
                            <span>فتح القسم</span>
                            <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
                          </div>
                        ) : (
                          <p className="text-[10px] text-white/25">
                            صفحة تفصيلية لهذا القسم لسه مش مكتوبة
                          </p>
                        )}
                          </>
                        );
                        return DETAIL_SLUGS.has(dept.id) ? (
                          <Link href={`/departments/${dept.id}`} className={classes}>
                            {inner}
                          </Link>
                        ) : (
                          <div className={classes}>{inner}</div>
                        );
                      })()}
                    </motion.div>
                  );
                })}
              </div>
            </>
          )}

          {org && (org.executives?.length ?? 0) > 0 && (
            <section id="leadership">
              <h2 className="text-sm font-semibold text-neutral-400 mb-3 flex items-center gap-2">
                <Users className="w-4 h-4 text-brand-cyan" /> القيادة التنفيذية
                <span className="text-[10px] text-white/25">
                  {org.executives.length} أدوار — مقروءة من نفس الهيكل
                </span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {org.executives.map((exec) => (
                  <div key={exec.role} className="glass-panel rounded-2xl p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-brand-cyan/70">
                        {exec.role}
                      </span>
                      {exec.directReports?.length > 0 && (
                        <span className="text-[10px] text-white/25">
                          {exec.directReports.length} تقارير مباشرة
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-bold text-white">{exec.nameAr}</p>
                    <p className="text-[11px] text-neutral-500 mb-2">{exec.titleAr}</p>
                    <p className="text-[11px] text-text-secondary leading-relaxed line-clamp-3">
                      {exec.mandate}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.4 }}
            className="flex items-center justify-between glass-panel rounded-2xl px-6 py-4"
          >
            <div className="flex items-center gap-3">
              <Network className="w-5 h-5 text-brand-indigo" />
              <div>
                <p className="text-sm font-bold text-white">الهيكل التنظيمي الكامل</p>
                <p className="text-xs text-text-secondary">
                  نفس البيانات متاحة كـ JSON على <span className="font-mono">/api/org-chart</span>
                </p>
              </div>
            </div>
            <a
              href="#leadership"
              className="flex items-center gap-1.5 text-xs font-semibold text-brand-cyan hover:gap-2.5 transition-all"
            >
              القيادة التنفيذية <ArrowLeft className="w-3.5 h-3.5" />
            </a>
          </motion.div>
        </div>
      </ErrorBoundary>
    </AppShell>
  );
}
