/**
 * Builds a real, openable .docx from a template definition.
 *
 * The template pages used to say "المخرج المقترح DOCX" with no file behind it.
 * This produces the outline the page describes: every section with its title,
 * what it must contain, and room to write. It is deliberately an outline and
 * says so in the document itself — it is not a filled-in business plan, and
 * passing it off as one would be the same lie in a different format.
 */
import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import type { SeoTemplate } from '@/src/lib/seo/templates';
import { BRAND } from '@/src/lib/brand';

const FONT = 'Arial';

function ar(text: string, opts: { bold?: boolean; size?: number } = {}): TextRun {
  return new TextRun({
    text,
    bold: opts.bold,
    size: opts.size ?? 24, // half-points: 24 = 12pt
    font: FONT,
    rightToLeft: true,
  });
}

function arParagraph(
  text: string,
  opts: { bold?: boolean; size?: number; heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel] } = {},
): Paragraph {
  return new Paragraph({
    bidirectional: true,
    alignment: AlignmentType.RIGHT,
    heading: opts.heading,
    spacing: { after: 120 },
    children: [ar(text, opts)],
  });
}

/** Blank ruled lines for handwriting or typing, so the file is usable on paper too. */
function writingLines(count: number): Paragraph[] {
  return Array.from({ length: count }, () =>
    new Paragraph({
      bidirectional: true,
      alignment: AlignmentType.RIGHT,
      spacing: { after: 160 },
      children: [ar('…………………………………………………………………………………', { size: 22 })],
    }),
  );
}

export function buildTemplateDoc(t: SeoTemplate): Document {
  const children: Paragraph[] = [
    arParagraph(t.titleAr, { bold: true, size: 40, heading: HeadingLevel.TITLE }),
    arParagraph(t.titleEn, { size: 22 }),
    arParagraph(
      `هيكل جاهز للتعبئة · ${t.sections.length} أقسام · الوقت المتوقع ${t.estimatedTimeMinutes} دقيقة`,
      { size: 20 },
    ),
    arParagraph(
      'هذا الملف هيكل، لا خطة مكتملة. كل قسم فيه عنوانه ووصف ما يجب أن يحتويه، وأسطر فارغة تكتب فيها. ' +
        'املأه بنفسك، أو استخدم الوكيل المخصص له في المنصة لتوليد مسودة أولى ثم راجعها.',
      { size: 20 },
    ),
  ];

  t.sections.forEach((section, i) => {
    children.push(
      arParagraph(`${i + 1}. ${section.title}`, {
        bold: true,
        size: 28,
        heading: HeadingLevel.HEADING_1,
      }),
    );
    children.push(arParagraph(section.description, { size: 22 }));
    children.push(...writingLines(3));
  });

  children.push(
    arParagraph('المخرجات المتوقعة', { bold: true, size: 28, heading: HeadingLevel.HEADING_1 }),
  );
  t.outcomes.forEach((o) => {
    children.push(
      new Paragraph({
        bidirectional: true,
        alignment: AlignmentType.RIGHT,
        bullet: { level: 0 },
        spacing: { after: 80 },
        children: [ar(o, { size: 22 })],
      }),
    );
  });

  children.push(
    arParagraph(
      `أُنشئ هذا الهيكل من مكتبة القوالب في ${BRAND.nameAr}. القالب مجاني، والاستخدام مسؤوليتك.`,
      { size: 18 },
    ),
  );

  return new Document({
    creator: BRAND.orgName,
    title: t.titleAr,
    description: t.metaDescriptionAr,
    styles: {
      default: {
        document: { run: { font: FONT, size: 24 } },
      },
    },
    sections: [{ properties: {}, children }],
  });
}

/** The .docx bytes, ready to stream as a download. */
export async function templateDocBuffer(t: SeoTemplate): Promise<Buffer> {
  return Packer.toBuffer(buildTemplateDoc(t));
}

/** Filename a browser saves: the slug, so two downloads never collide. */
export function templateFileName(t: SeoTemplate): string {
  return `${t.slug}.docx`;
}
