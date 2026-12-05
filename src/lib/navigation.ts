import type React from "react";
import {
  LayoutDashboard,
  MessageSquareText,
  Inbox,
  Building2,
  FlaskConical,
  Sparkles,
  User as UserIcon,
  LineChart,
  Radar,
  Settings,
  Target,
  Users,
  Brain,
  BookOpen,
  BarChart3,
  Workflow,
  Activity,
  Bell,
  Calculator,
  Heart,
  TrendingUp,
  Server,
  PieChart,
  Scale,
  UserCheck,
  LayoutTemplate,
  Mic,
  Globe,
  FileText,
  MessageSquare,
  Shield,
} from "lucide-react";

import { isRedirectedPath, redirectTarget } from "@/src/lib/seo/redirected-paths";

export type NavItem = {
  href: string;
  label: string;
  /**
   * Words a founder might actually type when looking for this page.
   * The command palette searches these too, so "توظيف" finds مساعد التوظيف and
   * "أسهم" finds جدول الملكية without the user knowing our label for it.
   */
  keywords?: string[];
  icon: React.ComponentType<{ className?: string; size?: number }>;
  exact?: boolean;
  badge?: string;
  badgeColor?: "cyan" | "amber" | "emerald" | "violet" | "rose";
};

export type NavSection = {
  heading: string;
  items: NavItem[];
};

export const NAV_SECTIONS: NavSection[] = ([
  {
    heading: "الرئيسي",
    items: [
      { href: "/dashboard", label: "لوحة القيادة", icon: LayoutDashboard, exact: true },
      { href: "/validate", label: "تحقق من فكرتك", icon: Brain, badge: "الأساسي", badgeColor: "emerald", keywords: ["فكرة", "تحقق", "validation", "فالديشن"] },
      { href: "/chat", label: "المساعد الذكي", icon: MessageSquareText, badge: "AI", badgeColor: "cyan", keywords: ["محادثة", "اسأل", "مساعد", "شات"] },
      { href: "/inbox", label: "الموافقات", icon: Inbox, keywords: ["موافقات", "طلبات", "approvals"] },
      { href: "/notifications", label: "الإشعارات والإيجاز", icon: Bell, keywords: ["إشعارات", "إيجاز", "ملخص يومي", "بريد"] },
    ],
  },
  {
    heading: "شركتي",
    items: [
      { href: "/company-builder", label: "بناء الشركة", icon: Building2, keywords: ["شركة", "بناء", "تأسيس"] },
      { href: "/departments", label: "الأقسام", icon: Users },
      { href: "/plan", label: "الأهداف والخطة", icon: Target, keywords: ["خطة", "أهداف", "okr", "مهام"] },
      { href: "/plans", label: "خططي المحفوظة", icon: BookOpen, keywords: ["خطط", "محفوظة", "plans", "روابط"] },
      { href: "/financial-model", label: "النموذج المالي", icon: BarChart3, badge: "جديد", badgeColor: "cyan", keywords: ["مالي", "نموذج", "تدفق نقدي", "ميزانية"] },
      { href: "/cap-table", label: "جدول الملكية", icon: PieChart, keywords: ["أسهم", "ملكية", "equity", "جدول الملكية"] },
      { href: "/weekly-report", label: "التقرير الأسبوعي", icon: FileText, keywords: ["تقرير", "أسبوعي", "ملخص"] },
      { href: "/workflows-runner", label: "مشغّل الأتمتة", icon: Workflow, keywords: ["أتمتة", "سير عمل", "workflow"] },
      { href: "/mistake-shield", label: "درع الأخطاء", icon: Shield, keywords: ["أخطاء", "تحذير", "مخاطر"] },
    ],
  },
  {
    heading: "التمويل والاستثمار",
    items: [
      { href: "/investor", label: "ملف المستثمر", icon: TrendingUp, keywords: ["مستثمر", "عرض", "pitch", "تمويل"] },
      { href: "/term-sheet-analyzer", label: "تحليل الترم شيت", icon: Scale, keywords: ["ترم شيت", "تمويل", "شروط", "term sheet"] },
      { href: "/benchmarking", label: "المقارنات المرجعية", icon: LineChart, keywords: ["مقارنة", "معايير", "benchmark"] },
      { href: "/egypt-calc", label: "الحاسبة المصرية", icon: Calculator, badge: "جديد", badgeColor: "emerald", keywords: ["مصر", "ضرائب", "حاسبة", "تأسيس"] },
      { href: "/legal-templates", label: "قوالب قانونية", icon: FileText, keywords: ["قوالب قانونية", "عقود", "اتفاقية"] },
    ],
  },
  {
    heading: "النمو والسوق",
    items: [
      { href: "/opportunities", label: "رادار الفرص", icon: Radar, keywords: ["فرص", "منح", "مسابقات", "رادار"] },
      { href: "/ideas/analyze", label: "مختبر الأفكار", icon: Brain, badge: "AI", badgeColor: "emerald" },
      { href: "/ideas/canvas", label: "كانفاس الأعمال", icon: LayoutTemplate, badge: "جديد", badgeColor: "violet" },
      { href: "/customer-discovery", label: "اكتشاف العملاء", icon: Users, keywords: ["عملاء", "مقابلات", "اكتشاف"] },
      { href: "/competitor-watch", label: "مراقبة المنافسين", icon: Globe, keywords: ["منافسين", "مراقبة", "competitors"] },
      { href: "/market-intelligence", label: "ذكاء السوق", icon: Activity },
      { href: "/growth-lab", label: "مختبر النمو", icon: FlaskConical },
      { href: "/sales-coach", label: "مدرب البيع", icon: MessageSquare, keywords: ["بيع", "مبيعات", "sales"] },
      { href: "/smart-pricing", label: "التسعير الذكي", icon: Calculator, keywords: ["تسعير", "سعر", "pricing"] },
      { href: "/pitch-practice", label: "تدريب العرض", icon: Mic, keywords: ["عرض", "تدريب", "pitch"] },
      { href: "/lab", label: "المختبر", icon: FlaskConical },
    ],
  },
  {
    heading: "المحتوى والهوية",
    items: [
      { href: "/arabic-templates", label: "قوالب عربية", icon: LayoutTemplate, keywords: ["قوالب", "مستندات", "templates"] },
      { href: "/brand-voice", label: "صوت العلامة", icon: Sparkles, keywords: ["علامة", "هوية", "صوت", "brand"] },
      { href: "/email-ai", label: "البريد الذكي", icon: MessageSquareText, keywords: ["بريد", "إيميل", "email"] },
      { href: "/whatsapp-agent", label: "وكيل واتساب", icon: MessageSquare, keywords: ["واتساب", "whatsapp", "رسائل"] },
      { href: "/library", label: "مكتبة المستندات", icon: BookOpen, keywords: ["مكتبة", "مستندات", "ملفات", "rag"] },
      { href: "/recipes", label: "الوصفات", icon: Workflow, keywords: ["وصفات", "أتمتة", "recipes"] },
    ],
  },
  {
    heading: "الفريق",
    items: [
      { href: "/team", label: "الفريق ومساحة العمل", icon: Users, keywords: ["فريق", "أعضاء", "مساحة عمل", "team"] },
      { href: "/hr-ai", label: "مساعد التوظيف", icon: UserCheck, keywords: ["توظيف", "موظفين", "hr", "مقابلات"] },
      { href: "/ai-experts", label: "المستشارون الذكيون", icon: Brain, keywords: ["خبراء", "مستشارين", "experts"] },
      { href: "/cofounder-health", label: "صحتك كشريك مؤسس", icon: Heart, keywords: ["صحة", "إرهاق", "burnout", "شريك"] },
      { href: "/contract-review", label: "مراجعة العقود", icon: FileText, keywords: ["عقود", "مراجعة", "contracts"] },
      { href: "/legal-ai", label: "المساعد القانوني", icon: Scale, keywords: ["قانوني", "قانون", "legal"] },
      { href: "/settings/referrals", label: "برنامج الإحالات", icon: Sparkles, badge: "جديد", badgeColor: "violet", keywords: ["إحالات", "دعوة", "referral"] },
    ],
  },
  {
    heading: "الحساب",
    items: [
      { href: "/profile", label: "الملف الشخصي", icon: UserIcon },
      { href: "/settings/usage", label: "الاستخدام", icon: PieChart, keywords: ["استخدام", "رصيد", "تكلفة", "usage"] },
      { href: "/settings", label: "الإعدادات", icon: Settings },
    ],
  },
  {
    heading: "النظام",
    items: [
      { href: "/system-health", label: "صحة النظام", icon: Server },
    ],
  },
] as NavSection[])
  // A nav item whose route is redirected away would bounce the user back to
  // the dashboard. If the route merely moved, follow the move; if it is a dead
  // end, hide the item. Each destination appears once, so frozen tools that all
  // moved to /company-builder do not become identical rows.
  // Removing a redirect in next.config.ts brings its item back as written.
  .reduce<NavSection[]>((sections, section) => {
    const seen = new Set(sections.flatMap((s) => s.items.map((i) => i.href)));
    const items: NavItem[] = [];
    for (const item of section.items) {
      const href = isRedirectedPath(item.href) ? redirectTarget(item.href) : item.href;
      if (!href || seen.has(href)) continue;
      seen.add(href);
      items.push(href === item.href ? item : { ...item, href });
    }
    if (items.length) sections.push({ ...section, items });
    return sections;
  }, []);

export const FLAT_NAV: NavItem[] = NAV_SECTIONS.flatMap((s) => s.items);

export const FOOTER_NAV: NavItem[] = [];

export function isActive(pathname: string, href: string, exact?: boolean): boolean {
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(href + "/");
}
