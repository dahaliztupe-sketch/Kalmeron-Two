/**
 * عنوان التبويب لكل مسار.
 *
 * كل صفحات التطبيق كانت تحمل عنوان تبويب واحداً («لوحة التحكم | Kalmeron AI
 * Studio») لأن الـ layout يضبط metadata مرة واحدة، والصفحات كلها مكوّنات عميل
 * لا تستطيع ضبط metadata. النتيجة: عشرون تبويباً متطابقة، ولا يمكن التمييز
 * بينها في المتصفح ولا في سجل الزيارات.
 *
 * الحل: التسمية تأتي من نفس مصدر تسميات التنقّل (`FLAT_NAV`)، فلا توجد قائمة
 * ثانية تتفرّق عن الأولى. الأطول مطابقةً يفوز، لأن /settings/usage أدق من
 * /settings.
 */

export const APP_TITLE_SUFFIX = "كلميرون Kalmeron AI Studio";

export interface TitleSource {
  href: string;
  label: string;
  exact?: boolean;
}

function matches(pathname: string, href: string): boolean {
  if (pathname === href) return true;
  if (href === "/") return false;
  return pathname.startsWith(href + "/");
}

/** التسمية العربية لهذا المسار، أو null إذا لم يكن في التنقّل. */
export function titleForPath(pathname: string, items: readonly TitleSource[]): string | null {
  if (!pathname) return null;
  const clean = pathname.split("?")[0]?.split("#")[0] ?? pathname;
  let best: TitleSource | null = null;
  for (const item of items) {
    if (!matches(clean, item.href)) continue;
    if (!best || item.href.length > best.href.length) best = item;
  }
  return best?.label ?? null;
}

/** العنوان الكامل الذي يُكتب في التبويب. */
export function documentTitleFor(pathname: string, items: readonly TitleSource[]): string {
  const label = titleForPath(pathname, items);
  return label ? `${label} | ${APP_TITLE_SUFFIX}` : APP_TITLE_SUFFIX;
}
