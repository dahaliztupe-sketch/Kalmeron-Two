import type { MetadataRoute } from 'next';
import { getAllUseCaseSlugs } from '@/src/lib/seo/use-cases';
import { getAllComparisonSlugs } from '@/src/lib/seo/comparisons';
import { getAllIndustrySlugs } from '@/src/lib/seo/industries';
import { getAllExpertSlugs } from '@/src/lib/seo/experts';
import { BLOG_POSTS } from '@/src/lib/seo/blog-posts';
import { getAllTemplateSlugs } from '@/src/lib/seo/templates';
import { getAllGlossarySlugs } from '@/src/lib/seo/glossary';
import { getAllCitySlugs } from '@/src/lib/seo/cities';
import { isRedirectedPath } from '@/src/lib/seo/redirected-paths';
import { SITE_URL } from '@/src/lib/site';

// Always use the production domain in sitemap — never the Replit dev URL
const rawUrl = process.env.NEXT_PUBLIC_APP_URL;
// codeql[js/incomplete-url-substring-sanitization]: environment detection only,
// not a security trust check. Substitutes the dev URL with the canonical
// production domain for the sitemap — no access-control decision is made here.
const siteUrl = (!rawUrl || rawUrl.includes('replit.dev') || rawUrl.includes('localhost'))
  ? SITE_URL
  : rawUrl;

/**
 * App pages that redirect a signed-out visitor to /auth/login. They are real
 * routes, but they are not crawlable content: a sitemap that lists them hands
 * search engines four 307s. Checked live on 2026-12-03, where each returned 307.
 */
export const PRIVATE_APP_PATHS: readonly string[] = [
  '/chat',
  '/ideas/analyze',
  '/plan',
  '/opportunities',
];

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();

  const staticPages: MetadataRoute.Sitemap = [
    { url: siteUrl, lastModified: now, changeFrequency: 'daily', priority: 1.0 },
    { url: `${siteUrl}/pricing`, lastModified: now, changeFrequency: 'weekly', priority: 0.95 },
    { url: `${siteUrl}/use-cases`, lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${siteUrl}/industries`, lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${siteUrl}/compare`, lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${siteUrl}/ai-experts`, lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${siteUrl}/blog`, lastModified: now, changeFrequency: 'daily', priority: 0.85 },
    { url: `${siteUrl}/templates`, lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${siteUrl}/glossary`, lastModified: now, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${siteUrl}/cities`, lastModified: now, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${siteUrl}/founder-mode`, lastModified: now, changeFrequency: 'monthly', priority: 0.85 },
    { url: `${siteUrl}/market-pulse`, lastModified: now, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${siteUrl}/investor-deck`, lastModified: now, changeFrequency: 'monthly', priority: 0.85 },
    { url: `${siteUrl}/api-docs`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${siteUrl}/workflows`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${siteUrl}/integrations`, lastModified: now, changeFrequency: 'monthly', priority: 0.75 },
    { url: `${siteUrl}/marketplace`, lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${siteUrl}/privacy`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${siteUrl}/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${siteUrl}/auth/signup`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${siteUrl}/auth/login`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    // Added in P0/P1 wave (45-expert audit)
    { url: `${siteUrl}/en`, lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${siteUrl}/roi`, lastModified: now, changeFrequency: 'monthly', priority: 0.85 },
    { url: `${siteUrl}/first-100`, lastModified: now, changeFrequency: 'daily', priority: 0.85 },
    { url: `${siteUrl}/changelog`, lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
    // Public pages that existed but were never listed. All returned 200 on
    // 2026-12-03; `test/sitemap-coverage.test.ts` now fails when a public route
    // is neither in this list nor in the documented exclusions below.
    { url: `${siteUrl}/about`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${siteUrl}/agents`, lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${siteUrl}/contact`, lastModified: now, changeFrequency: 'yearly', priority: 0.5 },
    { url: `${siteUrl}/feedback`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${siteUrl}/compliance`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${siteUrl}/trust`, lastModified: now, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${siteUrl}/docs`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${siteUrl}/demo`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${siteUrl}/sample`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${siteUrl}/start`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${siteUrl}/validate`, lastModified: now, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${siteUrl}/quality`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${siteUrl}/free-tools`, lastModified: now, changeFrequency: 'monthly', priority: 0.65 },
    { url: `${siteUrl}/free-tools/cash-runway`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${siteUrl}/free-tools/equity-dilution`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
  ];

  const useCasePages: MetadataRoute.Sitemap = getAllUseCaseSlugs().map((slug) => ({
    url: `${siteUrl}/use-cases/${slug}`,
    lastModified: now,
    changeFrequency: 'monthly',
    priority: 0.85,
  }));

  const comparisonPages: MetadataRoute.Sitemap = getAllComparisonSlugs().map((slug) => ({
    url: `${siteUrl}/compare/${slug}`,
    lastModified: now,
    changeFrequency: 'monthly',
    priority: 0.85,
  }));

  const industryPages: MetadataRoute.Sitemap = getAllIndustrySlugs().map((slug) => ({
    url: `${siteUrl}/industries/${slug}`,
    lastModified: now,
    changeFrequency: 'monthly',
    priority: 0.85,
  }));

  const expertPages: MetadataRoute.Sitemap = getAllExpertSlugs().map((slug) => ({
    url: `${siteUrl}/ai-experts/${slug}`,
    lastModified: now,
    changeFrequency: 'monthly',
    priority: 0.8,
  }));

  const blogPages: MetadataRoute.Sitemap = BLOG_POSTS.map((p) => ({
    url: `${siteUrl}/blog/${p.slug}`,
    lastModified: new Date(p.publishedAt),
    changeFrequency: 'monthly',
    priority: 0.75,
  }));

  const templatePages: MetadataRoute.Sitemap = getAllTemplateSlugs().map((slug) => ({
    url: `${siteUrl}/templates/${slug}`,
    lastModified: now,
    changeFrequency: 'monthly',
    priority: 0.8,
  }));

  const glossaryPages: MetadataRoute.Sitemap = getAllGlossarySlugs().map((slug) => ({
    url: `${siteUrl}/glossary/${slug}`,
    lastModified: now,
    changeFrequency: 'monthly',
    priority: 0.7,
  }));

  const cityPages: MetadataRoute.Sitemap = getAllCitySlugs().map((slug) => ({
    url: `${siteUrl}/cities/${slug}`,
    lastModified: now,
    changeFrequency: 'monthly',
    priority: 0.8,
  }));

  const all: MetadataRoute.Sitemap = [
    ...staticPages,
    ...useCasePages,
    ...comparisonPages,
    ...industryPages,
    ...expertPages,
    ...blogPages,
    ...templatePages,
    ...glossaryPages,
    ...cityPages,
  ];
  // Drop URLs that next.config.ts redirects away, and app pages that bounce a
  // signed-out crawler to the login screen.
  return all.filter((e) => {
    const path = new URL(e.url).pathname;
    return !isRedirectedPath(path) && !PRIVATE_APP_PATHS.includes(path);
  });
}
