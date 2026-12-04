/**
 * The actual file behind "المخرج المقترح DOCX".
 *
 * The template pages described a Word deliverable that did not exist. This
 * serves the outline as a real .docx. Templates whose format is something else
 * (xlsx, pptx, notion, figma) answer 409 with the format named, instead of
 * quietly handing out a Word file with the wrong extension.
 */
import { NextResponse } from 'next/server';
import { TEMPLATES } from '@/src/lib/seo/templates';
import { templateDocBuffer, templateFileName } from '@/src/lib/templates/docx';
import { buildTemplateMarkdown, templateMarkdownFileName } from '@/src/lib/templates/markdown';
import { buildFinancialModelXlsx, xlsxFileName, XLSX_TEMPLATE_SLUGS } from '@/src/lib/templates/xlsx';

export const runtime = 'nodejs';

const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const template = TEMPLATES.find((t) => t.slug === slug);
  if (!template) {
    return NextResponse.json({ error: 'template_not_found' }, { status: 404 });
  }
  if (template.format === 'notion') {
    // Notion imports Markdown as pages with headings and to-dos, so this is the
    // same outline in the format the page promises.
    const markdown = buildTemplateMarkdown(template);
    return new Response(markdown, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="${templateMarkdownFileName(template)}"`,
        'Cache-Control': 'public, max-age=86400, immutable',
      },
    });
  }

  if (template.format === 'xlsx' && XLSX_TEMPLATE_SLUGS.includes(template.slug)) {
    const buffer = await buildFinancialModelXlsx();
    return new Response(new Uint8Array(buffer), {
      headers: {
        'Content-Type': XLSX_MIME,
        'Content-Disposition': `attachment; filename="${xlsxFileName(template.slug)}"`,
        'Content-Length': String(buffer.byteLength),
        'Cache-Control': 'public, max-age=86400, immutable',
      },
    });
  }

  if (template.format !== 'docx') {
    return NextResponse.json(
      {
        error: 'format_not_available',
        format: template.format,
        message: `هذا القالب مخرجاته ${template.format.toUpperCase()} ولا يتوفر ملف للتنزيل بعد.`,
      },
      { status: 409 },
    );
  }

  const buffer = await templateDocBuffer(template);
  return new Response(new Uint8Array(buffer), {
    headers: {
      'Content-Type': DOCX_MIME,
      'Content-Disposition': `attachment; filename="${templateFileName(template)}"`,
      'Content-Length': String(buffer.byteLength),
      'Cache-Control': 'public, max-age=86400, immutable',
    },
  });
}
