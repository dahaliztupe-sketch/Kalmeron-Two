import { notFound } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import {
  Megaphone, TrendingUp, Settings, Wallet, Users, Heart, Scale,
  Activity, Bot, FileText, ArrowLeft, Lightbulb, MessageSquare,
  Link2, Network, UserCog,
} from "lucide-react";
import Link from "next/link";
import { cn } from "@/src/lib/utils";
import { ENTERPRISE_DEPARTMENTS, ENTERPRISE_EXECUTIVES } from "@/src/ai/organization/enterprise/hierarchy";
import { AgentRegistry } from "@/src/ai/agents/registry";
import { connectorNames, type ConnectorId } from "@/src/lib/integrations/catalog";
import { capabilityLabels } from "@/src/lib/departments/capability-labels";

const DEPARTMENTS = {
  marketing: {
    name: "التسويق",
    icon: Megaphone,
    color: "from-pink-500 to-rose-500",
    description: "يبني هوية علامتك التجارية ويجذب عملاءك المثاليين.",
    useCases: [
      { icon: "📣", title: "حملة إطلاق منتج جديد", desc: "يضع استراتيجية كاملة — قنوات، رسائل، جدول زمني، وميزانية مبدئية.", prompt: "ساعدني في تخطيط حملة إطلاق لمنتجي الجديد" },
      { icon: "🎯", title: "تعريف العميل المثالي (ICP)", desc: "يبني بروفايل دقيق لعميلك المثالي من بيانات السوق المصري والخليجي.", prompt: "حلّل وعرّف العميل المثالي لشركتي" },
      { icon: "📝", title: "محتوى يولّد عملاء", desc: "يكتب مقالات، منشورات، وسكريبتات فيديو تحوّل الزوار لعملاء.", prompt: "اكتب محتوى تسويقي لمنتجي يولّد عملاء جدد" },
    ],
    connectors: ["google-ads", "meta-ads", "tiktok-ads", "web-search"] as ConnectorId[],
  },
  sales: {
    name: "المبيعات",
    icon: TrendingUp,
    color: "from-emerald-500 to-teal-500",
    description: "يحوّل الزائرين إلى عملاء يدفعون.",
    useCases: [
      { icon: "📞", title: "سكريبت مكالمة مبيعات", desc: "يكتب سكريبت محادثة احترافي يعالج أبرز الاعتراضات في السوق المصري.", prompt: "اكتب لي سكريبت مبيعات لمنتجي" },
      { icon: "💼", title: "عرض تقديمي للعميل", desc: "يبني Pitch Deck مخصّصاً لكل عميل محتمل بدراسة احتياجاته مسبقاً.", prompt: "ساعدني في بناء عرض تقديمي بيعي لعميل محتمل" },
      { icon: "🔍", title: "تأهيل وفلترة الليدز", desc: "يصمّم معايير BANT مخصصة ويصنّف الليدز حسب الأولوية.", prompt: "ساعدني في تأهيل وترتيب الليدز حسب الأولوية" },
    ],
    connectors: ["web-search", "omnichannel"] as ConnectorId[],
  },
  operations: {
    name: "العمليات",
    icon: Settings,
    color: "from-cyan-500 to-blue-500",
    description: "يبني المنتج ويدير العمليات اليومية.",
    useCases: [
      { icon: "🗺️", title: "خارطة طريق المنتج", desc: "يبني Roadmap واضح مع أولويات ومبررات تقنية وتجارية.", prompt: "ساعدني في بناء خارطة طريق لمنتجي" },
      { icon: "⚙️", title: "تصميم عمليات الشركة", desc: "يوثّق ويحسّن الإجراءات التشغيلية ويقترح أدوات للأتمتة.", prompt: "ساعدني في تصميم وتوثيق العمليات التشغيلية" },
      { icon: "🧪", title: "خطة اختبار MVP", desc: "يصمّم خطة اختبار شاملة وأسئلة Validation للمستخدمين الأوائل.", prompt: "ساعدني في وضع خطة اختبار لـ MVP الخاص بي" },
    ],
    connectors: ["web-search", "omnichannel"] as ConnectorId[],
  },
  finance: {
    name: "المالية",
    icon: Wallet,
    color: "from-yellow-500 to-amber-500",
    description: "يبني نموذجك المالي ويدير علاقات المستثمرين.",
    useCases: [
      { icon: "📊", title: "نموذج مالي لـ ١٨ شهر", desc: "يبني P&L و Cash Flow و Break-Even مع سيناريوهات متفائل/محافظ.", prompt: "ابنِ لي نموذج مالي لمشروعي للـ ١٨ شهر القادمة" },
      { icon: "💰", title: "تقييم شركتك الناشئة", desc: "يحسب Valuation بـ ٣ طرق (DCF, Comparables, Berkus) ويبرر الرقم.", prompt: "ساعدني في تقييم شركتي الناشئة" },
      { icon: "📋", title: "Term Sheet Analysis", desc: "يشرح بنود Term Sheet بالعربية ويحدّد البنود القابلة للتفاوض.", prompt: "فسّر لي هذا الـ Term Sheet وما يجب التفاوض عليه" },
    ],
    connectors: ["omnichannel"] as ConnectorId[],
  },
  hr: {
    name: "الموارد البشرية",
    icon: Users,
    color: "from-indigo-500 to-purple-500",
    description: "يبني فريقك ويصمم ثقافة الشركة.",
    useCases: [
      { icon: "👤", title: "وصف وظيفي جاذب للمواهب", desc: "يكتب JD احترافي يستقطب الكفاءات المناسبة بلغة واضحة.", prompt: "اكتب لي وصف وظيفي جذاب لوظيفة في شركتي" },
      { icon: "🏢", title: "هيكل تنظيمي للمرحلة القادمة", desc: "يقترح الهيكل المناسب لمرحلة نموّك مع خطة التوظيف.", prompt: "ساعدني في تصميم الهيكل التنظيمي لشركتي" },
      { icon: "✨", title: "ثقافة وقيم الشركة", desc: "يصيغ القيم الجوهرية والثقافة بطريقة قابلة للتطبيق لا للاقتباس.", prompt: "ساعدني في صياغة قيم وثقافة شركتي" },
    ],
    connectors: ["omnichannel", "web-search"] as ConnectorId[],
  },
  support: {
    name: "خدمة العملاء",
    icon: Heart,
    color: "from-rose-500 to-pink-500",
    description: "يحافظ على رضا عملائك ويبني قاعدة المعرفة.",
    useCases: [
      { icon: "📚", title: "قاعدة معرفة من صفر", desc: "يبني هيكل قاعدة المعرفة ويكتب أول ١٠ مقالات بناءً على أكثر الأسئلة تكراراً.", prompt: "ساعدني في بناء قاعدة معرفة لخدمة العملاء" },
      { icon: "💬", title: "ردود جاهزة للشكاوى", desc: "يكتب مكتبة ردود احترافية للحالات الأكثر شيوعاً بنبرة إيجابية.", prompt: "اكتب لي ردوداً جاهزة للشكاوى الشائعة" },
      { icon: "📈", title: "مقاييس رضا العملاء", desc: "يصمّم نظام CSAT/NPS مناسب لحجم شركتك ويفسّر النتائج.", prompt: "ساعدني في قياس وتحليل رضا عملائي" },
    ],
    connectors: ["omnichannel", "web-search"] as ConnectorId[],
  },
  legal: {
    name: "القانونية",
    icon: Scale,
    color: "from-slate-400 to-slate-600",
    description: "يحمي شركتك ويتعامل مع الجوانب القانونية.",
    useCases: [
      { icon: "🤝", title: "اتفاقية المؤسسين", desc: "يبني اتفاقية شاملة (Vesting، IP، Exit، Dispute) تحمي كل الأطراف.", prompt: "ساعدني في صياغة اتفاقية مؤسسين لشركتي" },
      { icon: "📜", title: "مراجعة عقد تجاري", desc: "يحلّل العقد، يستخرج البنود الخطرة، ويقترح تعديلات.", prompt: "راجع هذا العقد واستخرج البنود الخطرة" },
      { icon: "🔒", title: "الامتثال لقانون ١٥١", desc: "يحدّد متطلبات حماية البيانات الواجبة على شركتك في مصر.", prompt: "ما متطلبات الامتثال لقانون ١٥١ لشركتي؟" },
    ],
    connectors: ["docusign", "web-search"] as ConnectorId[],
  },
  technology: {
    name: "التقنية",
    icon: Bot,
    color: "from-indigo-500 to-blue-600",
    description: "يبني البنية التقنية للمنتج ويحافظ على جودتها.",
    useCases: [
      { icon: "🏗️", title: "تصميم معماري للمنتج", desc: "يضع مخطط المكوّنات والبيانات قبل كتابة أول سطر كود.", prompt: "ساعدني في تصميم البنية التقنية لمنتجي" },
      { icon: "🚀", title: "خطة إطلاق تقنية", desc: "يحدّد ما يُبنى أولاً، وما يُشترى جاهزاً، وما يُؤجل.", prompt: "ساعدني في وضع خطة إطلاق تقنية لنسخة MVP" },
      { icon: "🔍", title: "مراجعة جودة", desc: "يراجع قراراتك التقنية ويشير إلى المخاطر قبل أن تكلّفك وقتاً.", prompt: "راجع قراري التقني ده وقول لي المخاطر" },
    ],
    connectors: ["web-search"] as ConnectorId[],
  },
  strategy: {
    name: "الاستراتيجية",
    icon: Network,
    color: "from-teal-500 to-cyan-600",
    description: "يحدّد الوجهة والأولويات ويقيس التقدم نحوها.",
    useCases: [
      { icon: "🧭", title: "تحديد الوجهة", desc: "يوضح ما تسعى إليه الشركة في ١٢ شهراً وما لن تفعله.", prompt: "ساعدني في تحديد وجهة شركتي للسنة القادمة" },
      { icon: "🎯", title: "أولويات الربع", desc: "يحوّل الوجهة إلى ثلاث أولويات قابلة للقياس.", prompt: "حوّل أهدافي لأولويات قابلة للقياس لهذا الربع" },
    ],
    connectors: ["web-search"] as ConnectorId[],
  },
  monitoring: {
    name: "المتابعة",
    icon: Activity,
    color: "from-lime-500 to-emerald-600",
    description: "يراقب المؤشرات وينبّهك قبل أن تتدهور.",
    useCases: [
      { icon: "📈", title: "مؤشرات أسبوعية", desc: "يختار المؤشرات التي تستحق المتابعة ويرفض الباقي.", prompt: "اختار لي المؤشرات اللي أتابعها أسبوعياً" },
      { icon: "🚨", title: "تنبيه مبكر", desc: "يحدّد عتبات التنبيه قبل أن تصبح المشكلة أزمة.", prompt: "حدّد لي عتبات تنبيه للمؤشرات الحرجة" },
    ],
    connectors: ["omnichannel"] as ConnectorId[],
  },
} as const;

type Slug = keyof typeof DEPARTMENTS;

export function generateStaticParams() {
  return Object.keys(DEPARTMENTS).map((department) => ({ department }));
}

export default async function DepartmentPage({ params }: { params: Promise<{ department: string }> }) {
  const { department } = await params;
  const dep = DEPARTMENTS[department as Slug];
  if (!dep) notFound();
  const Icon = dep.icon;

  /**
   * Members come from the agent registry, not from a hand-written list.
   *
   * The list that used to live in this file named 36 agents with ids that exist
   * nowhere in the registry (`market_research` where the real agent is
   * `market-researcher`), and printed those ids on screen. A roster a visitor
   * can compare against /api/org-chart has to be the same roster.
   */
  const deptEntry = ENTERPRISE_DEPARTMENTS[department as keyof typeof ENTERPRISE_DEPARTMENTS];
  /** Arabic labels; the ids are English data and must not reach the screen. */
  const capabilities = capabilityLabels(deptEntry?.capabilities ?? []);
  /**
   * Every department is headed by an executive in the org chart. Naming that
   * person is the difference between a page that lists capabilities and a page
   * that tells the founder who to talk to about them.
   */
  const head = deptEntry ? ENTERPRISE_EXECUTIVES[deptEntry.head] : undefined;
  const members = (deptEntry?.agents ?? []).map((id) => ({
    id,
    name: AgentRegistry[id]?.displayNameAr ?? id,
    role: AgentRegistry[id]?.description ?? "",
  }));

  return (
    <AppShell>
      <div dir="rtl" className="max-w-6xl mx-auto space-y-6">

        {/* Department Header */}
        <div className="glass-panel rounded-3xl p-8 relative overflow-hidden">
          <div className={`absolute -top-20 -right-20 w-72 h-72 rounded-full blur-3xl opacity-20 bg-gradient-to-br ${dep.color}`} />
          <div className="relative flex items-start gap-5">
            <div className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${dep.color} flex items-center justify-center shrink-0`}>
              <Icon className="w-8 h-8 text-white" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-3 mb-2">
                <h1 className="font-display text-4xl font-extrabold text-white">{dep.name}</h1>
                {members.length > 0 ? (
                  <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> نشط
                  </span>
                ) : (
                  <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-white/5 text-neutral-400 border border-white/10 flex items-center gap-1.5">
                    قيد التجهيز
                  </span>
                )}
              </div>
              <p className="text-text-secondary leading-relaxed">{dep.description}</p>
              <div className="mt-4 flex items-center gap-4 text-xs text-text-secondary flex-wrap">
                <span className="flex items-center gap-1.5">
                  <Bot className="w-3.5 h-3.5" />
                  {members.length > 0
                    ? `${members.length} مساعدين متخصصون`
                    : "لا يوجد مساعدون أذكياء متخصصون بعد"}
                </span>
                {connectorNames(dep.connectors).length > 0 && (
                  <span className="flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5" /> مصمّم للتكامل مع: {connectorNames(dep.connectors).join(" · ")}
                  </span>
                )}
                {head && (
                  <Link
                    href={`/chat?q=${encodeURIComponent(`تحدث مع ${head.nameAr} بخصوص ${dep.name}`)}`}
                    className="flex items-center gap-1.5 hover:text-brand-cyan transition-colors"
                  >
                    <UserCog className="w-3.5 h-3.5" /> يقوده {head.titleAr}
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Use Cases */}
        <section>
          <h2 className="text-sm font-semibold text-neutral-400 mb-3 flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-amber-400" /> سيناريوهات استخدام
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {dep.useCases.map((uc) => (
              <Link
                key={uc.prompt}
                href={`/chat?q=${encodeURIComponent(uc.prompt)}`}
                className="group glass-panel rounded-2xl p-5 hover:border-white/20 transition-all flex flex-col gap-3"
              >
                <div className="flex items-start gap-3">
                  <span className="text-2xl shrink-0">{uc.icon}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-white leading-snug mb-1">{uc.title}</p>
                    <p className="text-xs text-text-secondary leading-relaxed">{uc.desc}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-brand-cyan font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                  <MessageSquare className="w-3.5 h-3.5" /> افتح في المحادثة
                  <ArrowLeft className="w-3 h-3" />
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Members */}
        <section>
          <h2 className="text-sm font-semibold text-neutral-400 mb-3 flex items-center gap-2">
            <Users className="w-4 h-4 text-brand-cyan" /> الأعضاء
          </h2>
          {members.length === 0 && (
            <div className="glass-panel rounded-2xl p-6 text-sm text-text-secondary leading-relaxed">
              هذا القسم موجود في الهيكل التنظيمي، لكن لم يُخصَّص له مساعدون أذكياء بعد.
              ما تراه أعلاه هو ما يغطّيه القسم فعلاً؛ الفريق يأتي في مرحلة لاحقة.
              {head && (
                <>
                  {" "}حتى ذلك الحين، القسم يقوده {head.titleAr} —{" "}
                  <Link
                    href={`/chat?q=${encodeURIComponent(`تحدث مع ${head.nameAr} بخصوص ${dep.name}`)}`}
                    className="text-brand-cyan hover:underline"
                  >
                    افتح محادثة معه
                  </Link>
                  .
                </>
              )}
            </div>
          )}
          <div className="grid grid-cols-2 md:grid-cols-4 auto-rows-[140px] gap-4">
            {members.map((agent, i) => {
              const isLead = i === 0;
              const isWide = i % 5 === 3;
              return (
                <Link
                  key={agent.id}
                  href={`/chat?q=${encodeURIComponent(`تحدث مع ${agent.name} — ${agent.role}`)}`}
                  className={cn(
                    "glass-panel rounded-2xl p-5 hover:border-white/20 transition-all relative overflow-hidden flex flex-col group",
                    isLead && "col-span-2 row-span-2",
                    isWide && "col-span-2"
                  )}
                >
                  {isLead && (
                    <div className={`absolute -top-16 -left-16 w-48 h-48 rounded-full blur-3xl opacity-20 bg-gradient-to-br ${dep.color}`} />
                  )}
                  <div className="relative flex items-start gap-3 mb-3">
                    <div className={cn(
                      "rounded-xl bg-gradient-to-br opacity-80 flex items-center justify-center shrink-0",
                      dep.color,
                      isLead ? "w-14 h-14" : "w-10 h-10"
                    )}>
                      <Bot className={isLead ? "w-7 h-7 text-white" : "w-5 h-5 text-white"} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className={cn("font-bold text-white truncate", isLead ? "text-base" : "text-sm")}>
                          {agent.name}
                        </p>
                        {isLead && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30 shrink-0">
                            قائد القسم
                          </span>
                        )}
                      </div>
                      <p className={cn("text-text-secondary leading-relaxed", isLead ? "text-sm mt-1" : "text-xs mt-0.5")}>
                        {agent.role}
                      </p>
                    </div>
                  </div>
                  <div className="mt-auto flex items-center justify-between">
                    <span className="text-[10px] text-text-secondary/50 font-mono uppercase tracking-wider">{agent.id}</span>
                    <span className="text-[10px] text-brand-cyan opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
                      <MessageSquare className="w-3 h-3" /> محادثة
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {capabilities.length > 0 && (
          <section>
            <h2 className="text-sm font-semibold text-neutral-400 mb-3 flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-amber-400" /> ما يغطّيه القسم
            </h2>
            <div className="flex flex-wrap gap-2">
              {capabilities.map((cap) => (
                <span
                  key={cap}
                  className="text-[11px] px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-neutral-300"
                >
                  {cap}
                </span>
              ))}
            </div>
          </section>
        )}

        {/* CTA Strip */}
        <section className="glass-panel rounded-2xl p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Activity className="w-5 h-5 text-brand-blue" />
            <div>
              <p className="text-white font-bold">ابدأ مهمة لقسم {dep.name}</p>
              <p className="text-xs text-text-secondary">سيتولى منسق القسم توزيع العمل على المساعدين المتخصصين.</p>
            </div>
          </div>
          <Link
            href="/chat"
            className="inline-flex items-center gap-2 bg-gradient-to-r from-brand-cyan to-brand-blue text-white font-bold px-5 py-2.5 rounded-xl text-sm hover:opacity-90 transition-opacity shrink-0"
          >
            <FileText className="w-4 h-4" /> تكليف القسم بمهمة
          </Link>
        </section>

      </div>
    </AppShell>
  );
}
