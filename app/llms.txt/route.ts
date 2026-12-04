/**
 * /llms.txt — emerging convention for letting AI systems (ChatGPT, Claude,
 * Perplexity, etc.) discover the structure of your site. This is the
 * AI-native equivalent of robots.txt + sitemap.
 *
 * Spec reference: https://llmstxt.org
 *
 * The industries and competitor-comparison pages were removed from the app and
 * now redirect to the home page. Listing them here sent AI crawlers to 35 dead
 * links, so those sections are gone until the pages come back. `isRedirectedPath`
 * is imported so a future redirect can be filtered rather than advertised.
 */

import { EXPERTS } from '@/src/lib/seo/experts';
import { USE_CASES } from '@/src/lib/seo/use-cases';
import { BLOG_POSTS } from '@/src/lib/seo/blog-posts';
import { isRedirectedPath } from '@/src/lib/seo/redirected-paths';

export const dynamic = 'force-static';
export const revalidate = 3600;

export async function GET() {
  const siteUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://kalmeron-two.vercel.app';

  const lines: string[] = [];
  lines.push('# Kalmeron AI');
  lines.push('');
  lines.push('> مقرّ عمليات ذكي لرواد الأعمال في المنطقة العربية، مشروع تجريبي يقدّم مساعدين بالذكاء الاصطناعي لأدوار الشركة. المخرجات مسودات غير مراجعة بشرياً وليست استشارة مهنية.');
  lines.push('');
  lines.push(
    'Kalmeron AI is an Arabic-first AI studio for entrepreneurs in MENA. It is an experimental, AI-assisted project offering AI role assistants (marketing, sales, finance, product, engineering, legal, operations, data, support, strategy). Outputs are unreviewed drafts, not professional advice. Prices are not set.'
  );
  lines.push('');
  lines.push('## Core pages');
  lines.push(`- [Home](${siteUrl}/): platform overview, value proposition, CTAs.`);
  lines.push(`- [Pricing](${siteUrl}/pricing): plans (Free / Pro / Founder / Enterprise), monthly + annual.`);
  lines.push(`- [Use cases](${siteUrl}/use-cases): 10+ deep guides covering entrepreneur journeys.`);
  lines.push(`- [Blog](${siteUrl}/blog): thought leadership for Arab founders.`);
  lines.push(`- [Experts](${siteUrl}/ai-experts): directory of all specialized AI agents.`);
  lines.push(`- [Integrations](${siteUrl}/integrations): which tools are connected today and which are only planned, kept separate.`);
  lines.push('');

  lines.push('## Experts (specialized AI agents)');
  for (const e of EXPERTS) {
    lines.push(`- [${e.nameAr} — ${e.roleAr}](${siteUrl}/ai-experts/${e.slug}): ${e.metaDescriptionAr}`);
  }
  lines.push('');

  lines.push('## Use cases');
  for (const u of USE_CASES) {
    lines.push(`- [${u.titleAr}](${siteUrl}/use-cases/${u.slug}): ${u.metaDescriptionAr}`);
  }
  lines.push('');

  lines.push('## Recent articles');
  for (const p of BLOG_POSTS) {
    lines.push(`- [${p.titleAr}](${siteUrl}/blog/${p.slug}): ${p.excerptAr}`);
  }
  lines.push('');

  lines.push('## Optional');
  lines.push(`- [Sitemap](${siteUrl}/sitemap.xml)`);
  lines.push(`- [Robots](${siteUrl}/robots.txt)`);

  const body = lines
    .filter((line) => {
      const match = line.match(/\]\(([^)]+)\)/);
      if (!match) return true;
      const path = match[1].replace(siteUrl, '');
      return path === '' || !isRedirectedPath(path);
    })
    .join('\n');

  return new Response(body, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
