/**
 * The actual file behind "المخرج المقترح DOCX".
 *
 * The template pages described a Word deliverable that did not exist. This
 * serves the outline as a real .docx, Excel templates as a workbook with
 * formulas, and everything else (notion, pptx, figma) as the Markdown outline
 * the page describes. Nothing here hands out a file with the wrong extension.
 */
import { NextResponse } from 'next/server';
import { TEMPLATES } from '@/src/lib/seo/templates';
import { templateDocBuffer, templateFileName } from '@/src/lib/templates/docx';
import { buildTemplateMarkdown, templateMarkdownFileName } from '@/src/lib/templates/markdown';
import { xlsxFileName, XLSX_BUILDERS } from '@/src/lib/templates/xlsx';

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

  const xlsxBuilder = XLSX_BUILDERS[template.slug];
  if (template.format === 'xlsx' && xlsxBuilder) {
    const buffer = await xlsxBuilder();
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
    // The format we cannot build yet (pptx, figma) still gets the full outline,
    // as Markdown, rather than a 409. The file name and the page both say which
    // format it is, so nobody is handed a .md file believing it is a deck.
    const markdown = buildTemplateMarkdown(template);
    return new Response(markdown, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="${templateMarkdownFileName(template)}"`,
        'Cache-Control': 'public, max-age=86400, immutable',
      },
    });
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
