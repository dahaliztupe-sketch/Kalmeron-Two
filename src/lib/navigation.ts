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
      { href: "/validate", label: "تحقق من فكرتك", icon: Brain, badge: "الأساسي", badgeColor: "emerald" },
      { href: "/chat", label: "المساعد الذكي", icon: MessageSquareText, badge: "AI", badgeColor: "cyan" },
      { href: "/inbox", label: "الموافقات", icon: Inbox },
      { href: "/notifications", label: "الإشعارات والإيجاز", icon: Bell },
    ],
  },
  {
    heading: "شركتي",
    items: [
      { href: "/company-builder", label: "بناء الشركة", icon: Building2 },
      { href: "/departments", label: "الأقسام", icon: Users },
      { href: "/plan", label: "الأهداف والخطة", icon: Target },
      { href: "/financial-model", label: "النموذج المالي", icon: BarChart3, badge: "جديد", badgeColor: "cyan" },
      { href: "/cap-table", label: "جدول الملكية", icon: PieChart },
      { href: "/weekly-report", label: "التقرير الأسبوعي", icon: FileText },
      { href: "/workflows-runner", label: "مشغّل الأتمتة", icon: Workflow },
      { href: "/mistake-shield", label: "درع الأخطاء", icon: Shield },
    ],
  },
  {
    heading: "التمويل والاستثمار",
    items: [
      { href: "/investor", label: "ملف المستثمر", icon: TrendingUp },
      { href: "/term-sheet-analyzer", label: "تحليل الترم شيت", icon: Scale },
      { href: "/benchmarking", label: "المقارنات المرجعية", icon: LineChart },
      { href: "/egypt-calc", label: "الحاسبة المصرية", icon: Calculator, badge: "جديد", badgeColor: "emerald" },
      { href: "/legal-templates", label: "قوالب قانونية", icon: FileText },
    ],
  },
  {
    heading: "النمو والسوق",
    items: [
      { href: "/opportunities", label: "رادار الفرص", icon: Radar },
      { href: "/ideas/analyze", label: "مختبر الأفكار", icon: Brain, badge: "AI", badgeColor: "emerald" },
      { href: "/ideas/canvas", label: "كانفاس الأعمال", icon: LayoutTemplate, badge: "جديد", badgeColor: "violet" },
      { href: "/customer-discovery", label: "اكتشاف العملاء", icon: Users },
      { href: "/competitor-watch", label: "مراقبة المنافسين", icon: Globe },
      { href: "/market-intelligence", label: "ذكاء السوق", icon: Activity },
      { href: "/growth-lab", label: "مختبر النمو", icon: FlaskConical },
      { href: "/sales-coach", label: "مدرب البيع", icon: MessageSquare },
      { href: "/smart-pricing", label: "التسعير الذكي", icon: Calculator },
      { href: "/pitch-practice", label: "تدريب العرض", icon: Mic },
      { href: "/lab", label: "المختبر", icon: FlaskConical },
    ],
  },
  {
    heading: "المحتوى والهوية",
    items: [
      { href: "/arabic-templates", label: "قوالب عربية", icon: LayoutTemplate },
      { href: "/brand-voice", label: "صوت العلامة", icon: Sparkles },
      { href: "/email-ai", label: "البريد الذكي", icon: MessageSquareText },
      { href: "/whatsapp-agent", label: "وكيل واتساب", icon: MessageSquare },
      { href: "/library", label: "مكتبة المستندات", icon: BookOpen },
      { href: "/recipes", label: "الوصفات", icon: Workflow },
    ],
  },
  {
    heading: "الفريق",
    items: [
      { href: "/team", label: "الفريق ومساحة العمل", icon: Users },
      { href: "/hr-ai", label: "مساعد التوظيف", icon: UserCheck },
      { href: "/ai-experts", label: "المستشارون الذكيون", icon: Brain },
      { href: "/cofounder-health", label: "صحتك كشريك مؤسس", icon: Heart },
      { href: "/contract-review", label: "مراجعة العقود", icon: FileText },
      { href: "/legal-ai", label: "المساعد القانوني", icon: Scale },
      { href: "/settings/referrals", label: "برنامج الإحالات", icon: Sparkles, badge: "جديد", badgeColor: "violet" },
    ],
  },
  {
    heading: "الحساب",
    items: [
      { href: "/profile", label: "الملف الشخصي", icon: UserIcon },
      { href: "/settings/usage", label: "الاستخدام", icon: PieChart },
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
