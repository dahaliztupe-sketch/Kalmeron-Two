/**
 * The Markdown outline for templates whose output lives in Notion.
 *
 * Notion imports Markdown as real pages with headings and to-dos, so this is a
 * usable deliverable rather than a promise: paste the file into Notion and you
 * have the same structure the page describes. Like the Word file it is an
 * outline, and it says so.
 */
import type { SeoTemplate } from '@/src/lib/seo/templates';
import { BRAND } from '@/src/lib/brand';

export function buildTemplateMarkdown(t: SeoTemplate): string {
  const lines: string[] = [];
  lines.push(`# ${t.titleAr}`);
  lines.push('');
  lines.push(`*${t.titleEn}*`);
  lines.push('');
  lines.push(
    `هيكل جاهز للتعبئة · ${t.sections.length} أقسام · الوقت المتوقع ${t.estimatedTimeMinutes} دقيقة`,
  );
  lines.push('');
  lines.push(
    'هذا الملف هيكل، لا خطة مكتملة. كل قسم فيه عنوانه ووصف ما يجب أن يحتويه، وأسطر فارغة تكتب فيها.',
  );
  lines.push('');
  lines.push('---');
  lines.push('');

  t.sections.forEach((section, i) => {
    lines.push(`## ${i + 1}. ${section.title}`);
    lines.push('');
    lines.push(section.description);
    lines.push('');
    lines.push('- ');
    lines.push('- ');
    lines.push('');
  });

  lines.push('## المخرجات المتوقعة');
  lines.push('');
  t.outcomes.forEach((o) => lines.push(`- [ ] ${o}`));
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push(`أُنشئ هذا الهيكل من مكتبة القوالب في ${BRAND.nameAr}. القالب مجاني، والاستخدام مسؤوليتك.`);
  lines.push('');
  return lines.join('\n');
}

export function templateMarkdownFileName(t: SeoTemplate): string {
  return `${t.slug}.md`;
}
