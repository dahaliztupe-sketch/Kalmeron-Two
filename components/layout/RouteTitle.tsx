"use client";

/**
 * يضبط عنوان التبويب حسب المسار الحالي.
 *
 * الصفحات في هذا التطبيق مكوّنات عميل، فلا تستطيع تصدير `metadata`، ولهذا كان
 * كل تبويب يحمل نفس العنوان. هذا المكوّن يقرأ المسار ويترجمه إلى تسمية من
 * مصدر تسميات التنقّل نفسه.
 */
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { FLAT_NAV } from "@/src/lib/navigation";
import { documentTitleFor } from "@/src/lib/nav/route-title";

export function RouteTitle() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;
    document.title = documentTitleFor(pathname, FLAT_NAV);
  }, [pathname]);

  return null;
}
