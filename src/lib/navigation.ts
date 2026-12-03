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
  Sun,
  BarChart3,
  Workflow,
  Activity,
  Bell,
  Rocket,
  Calculator,
  Heart,
  TrendingUp,
  Flame,
  Server,
  PieChart,
  Scale,
  UserCheck,
  LayoutTemplate,
  MapPin,
  Mic,
  Globe,
  Home,
  Package,
  ShoppingCart,
  Network,
  Video,
  CalendarDays,
  FileText,
  MessageSquare,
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
      { href: "/daily-brief", label: "إيجاز الصباح", icon: Sun },
      { href: "/inbox", label: "الموافقات", icon: Inbox },
    ],
  },
  {
    heading: "شركتي",
    items: [
      { href: "/company-builder", label: "بناء الشركة", icon: Building2 },
      { href: "/departments", label: "الأقسام", icon: Users },
      { href: "/launchpad", label: "منصة الإطلاق", icon: Rocket, badge: "جديد", badgeColor: "violet" },
      { href: "/plan", label: "الأهداف والخطة", icon: Target },
      { href: "/cash-runway", label: "المدرج المالي", icon: Calculator },
      { href: "/meetings", label: "اجتماعات الفريق", icon: Video },
    ],
  },
  {
    heading: "الأدوات",
    items: [
      { href: "/ideas/analyze", label: "مختبر الأفكار", icon: Brain, badge: "AI", badgeColor: "emerald" },
      { href: "/ideas/canvas", label: "كانفاس الأعمال", icon: LayoutTemplate, badge: "جديد", badgeColor: "violet" },
      { href: "/opportunities", label: "رادار الفرص", icon: Radar },
      { href: "/market-lab", label: "مختبر السوق", icon: FlaskConical },
      { href: "/setup-egypt", label: "التأسيس في مصر", icon: MapPin },
      { href: "/egypt-calc", label: "الحاسبة المصرية", icon: Calculator, badge: "جديد", badgeColor: "emerald" },
      { href: "/real-estate", label: "تحليل العقارات", icon: Home },
      { href: "/decision-journal", label: "دفتر القرارات", icon: BookOpen },
      { href: "/financial-model", label: "النموذج المالي", icon: BarChart3, badge: "جديد", badgeColor: "cyan" },
      { href: "/supply-chain", label: "سلسلة التوريد", icon: Package },
      { href: "/sales", label: "التسويق والمبيعات", icon: ShoppingCart },
      { href: "/okr", label: "أهداف OKR", icon: BarChart3 },
      { href: "/operations", label: "غرفة العمليات", icon: Activity },
      { href: "/brain", label: "رسم المعرفة", icon: Network },
      { href: "/trending-tools", label: "أدوات AI الرائجة", icon: Flame },
    ],
  },
  {
    heading: "الفريق",
    items: [
      { href: "/org-chart", label: "الهيكل التنظيمي", icon: Network },
      { href: "/hr", label: "مساعد التوظيف", icon: Users },
      { href: "/experts", label: "المستشارون الذكيون", icon: Brain },
      { href: "/wellbeing", label: "صحتك النفسية", icon: Heart },
      { href: "/founder-agreement", label: "معالج اتفاقية المؤسسين", icon: Scale, badge: "جديد", badgeColor: "emerald" },
      { href: "/settings/referrals", label: "برنامج الإحالات", icon: Sparkles, badge: "جديد", badgeColor: "violet" },
    ],
  },
  {
    heading: "الحساب",
    items: [
      { href: "/profile", label: "الملف الشخصي", icon: UserIcon },
      { href: "/notifications", label: "الإشعارات", icon: Bell },
      { href: "/usage", label: "الاستخدام", icon: PieChart },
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
