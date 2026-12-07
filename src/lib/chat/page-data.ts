
import {
  FileText,
  ShieldAlert,
  Radar,
  Brain,
  Scale,
  Briefcase,
  Zap,
  TrendingUp,
  Building2,
  Megaphone,
  Code,
  UserCheck,
  type LucideIcon,
} from "lucide-react";

// ── Slash command definitions ──────────────────────────────────────────────
/**
 * Slash command definitions.
 * `agentName` matches the agent `name` field in AgentRegistry
 * (src/ai/agents/registry.ts) — sent as uiContext.agentName to the
 * chat API so the supervisor can pin-route to the correct graph node.
 */
export const SLASH_COMMANDS: Array<{
  cmd: string;
  aliases?: string[];
  label: string;
  description: string;
  icon: LucideIcon;
  color: string;
  prompt: string;
  agentName: string;
}> = [
  {
    cmd: "/cfo", aliases: ["/مالي", "/financial"],
    label: "المدير المالي", description: "تحليل مالي وتدفق نقدي",
    icon: Briefcase, color: "amber",
    prompt: "كـ CFO متخصص في السوق المصري، حلّل وضعي المالي وقدّم توصياتك: ",
    agentName: "cfo-agent",
  },
  {
    cmd: "/legal", aliases: ["/قانوني", "/law"],
    label: "المرشد القانوني", description: "قانون الشركات المصري",
    icon: Scale, color: "violet",
    prompt: "كـ مستشار قانوني متخصص في الشركات المصرية، أجب على سؤالي القانوني: ",
    agentName: "legal-guide",
  },
  {
    cmd: "/marketing", aliases: ["/تسويق", "/market"],
    label: "استراتيجي التسويق", description: "خطة تسويق وقنوات نمو",
    icon: Megaphone, color: "rose",
    prompt: "كـ استراتيجي تسويق متخصص في الأسواق العربية، ضع لي خطة لـ: ",
    agentName: "marketing-strategist",
  },
  {
    cmd: "/idea", aliases: ["/فكرة", "/analyze"],
    label: "محلّل الأفكار", description: "تحليل SWOT وجدوى المشروع",
    icon: Brain, color: "cyan",
    prompt: "حلّل هذه الفكرة بشكل شامل مع SWOT وحجم السوق والمخاطر: ",
    agentName: "idea-validator",
  },
  {
    cmd: "/plan", aliases: ["/خطة", "/business"],
    label: "بنّاء خطة العمل", description: "خطة عمل كاملة",
    icon: FileText, color: "indigo",
    prompt: "ابنِ خطة عمل تفصيلية احترافية لـ: ",
    agentName: "plan-builder",
  },
  {
    cmd: "/opportunities", aliases: ["/فرص", "/funding"],
    label: "رادار الفرص", description: "تمويل وفرص ريادية",
    icon: Radar, color: "emerald",
    prompt: "ابحث عن أحدث فرص التمويل والمنح والمسابقات لـ: ",
    agentName: "opportunity-radar",
  },
  {
    cmd: "/ceo", aliases: ["/رئيس", "/strategy"],
    label: "المدير التنفيذي", description: "استراتيجية ورؤية شاملة",
    icon: Building2, color: "indigo",
    prompt: "كـ CEO استراتيجي، قيّم موقفي الاستراتيجي وقدّم رؤيتك بشأن: ",
    agentName: "ceo-agent",
  },
  {
    cmd: "/sales", aliases: ["/مبيعات", "/sell"],
    label: "مدرب المبيعات", description: "استراتيجية مبيعات",
    icon: TrendingUp, color: "emerald",
    prompt: "كـ مدرب مبيعات محترف، ساعدني على تحسين مبيعاتي لـ: ",
    agentName: "sales-coach",
  },
  {
    cmd: "/hr", aliases: ["/موارد", "/team"],
    label: "مستشار التوظيف", description: "بناء الفريق والتوظيف",
    icon: UserCheck, color: "rose",
    prompt: "ساعدني في بناء فريقي وتوظيف المواهب المناسبة لـ: ",
    agentName: "hiring-advisor",
  },
  {
    cmd: "/tech", aliases: ["/تقني", "/cto"],
    label: "مدير التقنية", description: "استراتيجية تقنية وبنية تحتية",
    icon: Code, color: "cyan",
    prompt: "كـ CTO متخصص في الشركات الناشئة، أشاركك التحدي التقني: ",
    agentName: "cto-agent",
  },
];

export const EMPTY_STATE_KEYS = [
  "pharmacy", "marketing", "saas", "breakeven", "company", "subscription",
] as const;

/**
 * Council agents.
 * `agentName` maps to AgentRegistry keys in src/ai/agents/registry.ts.
 * `agentRoleAr` is passed to runCouncilSafe as the role/system-prompt injection.
 */

export const COUNCIL_AGENTS: Array<{
  id: string;
  label: string;
  icon: LucideIcon;
  color: string;
  agentName: string;
  agentRoleAr: string;
}> = [
  {
    id: "ceo", label: "المدير التنفيذي", icon: Building2, color: "indigo",
    agentName: "ceo-agent",
    agentRoleAr: "المدير التنفيذي الاستراتيجي المتخصص في قيادة الشركات الناشئة المصرية",
  },
  {
    id: "cfo", label: "المالية", icon: Briefcase, color: "amber",
    agentName: "cfo-agent",
    agentRoleAr: "المدير المالي المتخصص في النمذجة المالية والتدفق النقدي للسوق المصري",
  },
  {
    id: "cmo", label: "التسويق", icon: Megaphone, color: "rose",
    agentName: "marketing-strategist",
    agentRoleAr: "استراتيجي التسويق الرقمي المتخصص في الأسواق العربية وبناء العلامة التجارية",
  },
  {
    id: "legal", label: "القانوني", icon: Scale, color: "violet",
    agentName: "legal-guide",
    agentRoleAr: "المستشار القانوني المتخصص في قانون الشركات والملكية الفكرية في مصر",
  },
  {
    id: "ops", label: "العمليات", icon: Zap, color: "emerald",
    agentName: "operations-manager",
    agentRoleAr: "مدير العمليات المتخصص في بناء الأنظمة والعمليات القابلة للتوسع",
  },
];

// ── Stage-based Quick Prompts ───────────────────────────────────────────────

export const STAGE_PROMPTS: Record<string, Array<{ text: string; icon: LucideIcon; color: string }>> = {
  idea: [
    { text: "حلّل فكرتي في السوق المصري وقيّم جدواها", icon: Brain, color: "cyan" },
    { text: "ما حجم السوق المستهدف وفرص النمو؟", icon: TrendingUp, color: "emerald" },
    { text: "كيف أتحقق من صحة فكرتي بأقل تكلفة؟", icon: Zap, color: "amber" },
    { text: "ما الأخطاء الشائعة في مرحلة الفكرة؟", icon: ShieldAlert, color: "rose" },
    { text: "ابنِ لي MVP بسيط لاختبار الفكرة", icon: FileText, color: "indigo" },
    { text: "ابحث عن فرص تمويل مبكر لمشروعي", icon: Radar, color: "violet" },
  ],
  validation: [
    { text: "كيف أختبر فرضيات مشروعي مع العملاء؟", icon: Brain, color: "cyan" },
    { text: "ما مقاييس Product-Market Fit في مرحلتي؟", icon: TrendingUp, color: "emerald" },
    { text: "كيف أحصل على أول 100 عميل في مصر؟", icon: Megaphone, color: "rose" },
    { text: "ما نموذج التسعير الأمثل لمشروعي؟", icon: Briefcase, color: "amber" },
    { text: "حلّل منافسيّ في السوق المصري", icon: Radar, color: "indigo" },
    { text: "ما الشكل القانوني الأنسب لمشروعي؟", icon: Scale, color: "violet" },
  ],
  growth: [
    { text: "كيف أوسّع نطاق عملياتي للمرحلة القادمة؟", icon: TrendingUp, color: "emerald" },
    { text: "استراتيجية النمو الأمثل لمرحلتي الحالية", icon: Brain, color: "cyan" },
    { text: "كيف أبني فريق مبيعات فعّال في مصر؟", icon: UserCheck, color: "rose" },
    { text: "كيف أستعدّ لجولة تمويل Series A؟", icon: Briefcase, color: "amber" },
    { text: "ما مؤشرات الأداء التي يهتم بها المستثمرون؟", icon: FileText, color: "indigo" },
    { text: "كيف أدخل أسواقاً عربية جديدة؟", icon: Building2, color: "violet" },
  ],
  default: [
    { text: "حلّل فكرتي وقيّم جدواها في السوق المصري", icon: Brain, color: "cyan" },
    { text: "ابنِ خطة عمل احترافية لمشروعي", icon: FileText, color: "indigo" },
    { text: "ابحث عن فرص تمويل ومنح متاحة لي", icon: Radar, color: "emerald" },
    { text: "حلّل وضعي المالي وقدّم توصياتك", icon: Briefcase, color: "amber" },
    { text: "ما الأخطاء الشائعة لرواد الأعمال في مصر؟", icon: ShieldAlert, color: "rose" },
    { text: "استشارة قانونية لتأسيس شركتي في مصر", icon: Scale, color: "violet" },
  ],
};

export function getDailyPrompts(stage: string): Array<{ text: string; icon: LucideIcon; color: string }> {
  const pool = STAGE_PROMPTS[stage] ?? STAGE_PROMPTS.default;
  const dayIndex = Math.floor(Date.now() / (1000 * 60 * 60 * 24));
  const offset = dayIndex % pool.length;
  return [...pool.slice(offset), ...pool.slice(0, offset)].slice(0, 6);
}

export function chipColorClasses(color: string) {
  switch (color) {
    case "cyan": return "bg-cyan-500/5 border-cyan-500/20 text-cyan-300 hover:bg-cyan-500/15";
    case "indigo": return "bg-indigo-500/5 border-indigo-500/20 text-indigo-300 hover:bg-indigo-500/15";
    case "rose": return "bg-rose-500/5 border-rose-500/20 text-rose-300 hover:bg-rose-500/15";
    case "emerald": return "bg-emerald-500/5 border-emerald-500/20 text-emerald-300 hover:bg-emerald-500/15";
    case "amber": return "bg-amber-500/5 border-amber-500/20 text-amber-300 hover:bg-amber-500/15";
    case "violet": return "bg-violet-500/5 border-violet-500/20 text-violet-300 hover:bg-violet-500/15";
    default: return "bg-white/5 border-white/10 text-neutral-300 hover:bg-white/10";
  }
}

// ── CopyButton ─────────────────────────────────────────────────────────────
