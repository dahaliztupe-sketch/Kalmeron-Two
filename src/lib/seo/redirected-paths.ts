/**
 * Paths that next.config.ts redirects away. They must not appear in the sitemap:
 * a sitemap that lists redirected URLs wastes crawl budget and looks sloppy.
 * test/sitemap-redirects.test.ts checks this list against next.config.ts.
 */
export const REDIRECTED_PATHS: readonly string[] = [
  '/arabic-templates',
  '/benchmarking',
  '/brain',
  '/brand-voice',
  '/cap-table',
  '/cash-runway',
  '/cfo',
  '/cities',
  '/cofounder-health',
  '/compare',
  '/competitor-watch',
  '/contract-review',
  '/crews',
  '/customer-discovery',
  '/daily-brief',
  '/decision-journal',
  '/departments',
  '/email-ai',
  '/en',
  '/experts',
  '/first-100',
  '/founder-agreement',
  '/founder-mode',
  '/founder-network',
  '/glossary',
  '/growth-lab',
  '/hr',
  '/hr-ai',
  '/industries',
  '/investor',
  '/investor-deck',
  '/investors',
  '/labs',
  '/launchpad',
  '/learned-skills',
  '/legal-ai',
  '/legal-templates',
  '/market-intelligence',
  '/market-lab',
  '/market-pulse',
  '/marketplace',
  '/mcp-server',
  '/meetings',
  '/mistake-shield',
  '/okr',
  '/operations',
  '/org-chart',
  '/pitch-practice',
  '/real-estate',
  '/recipes',
  '/roadmap',
  '/roi',
  '/sales',
  '/sales-coach',
  '/setup-egypt',
  '/skills',
  '/smart-pricing',
  '/success-museum',
  '/supply-chain',
  '/system-health',
  '/term-sheet-analyzer',
  '/trending-tools',
  '/usage',
  '/value-proposition',
  '/virtual-office',
  '/vs/chatgpt',
  '/weekly-report',
  '/wellbeing',
  '/whatsapp-agent',
  '/why-arabic',
  '/workflows-runner',
];

export function isRedirectedPath(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, "") || "/";
  return REDIRECTED_PATHS.some((b) => p === b || p.startsWith(b + "/"));
}

/**
 * Redirected routes whose destination is a live page doing the same job.
 *
 * A frozen feature redirects to /dashboard, which is a dead end for a link:
 * there is nothing to point at, so the UI hides it. These are the other kind:
 * the route moved rather than disappeared, so a link should follow the move
 * instead of vanishing. Only destinations that are real pages are listed here.
 */
export const REDIRECT_DESTINATIONS: Readonly<Record<string, string>> = {
  '/brain': '/chat',
  '/experts': '/chat',
  '/departments': '/company-builder',
  '/hr': '/company-builder',
  '/org-chart': '/company-builder',
  '/supply-chain': '/company-builder',
  '/system-health': '/admin',
  '/usage': '/settings/usage',
  '/mistake-shield': '/validate',
  '/legal-templates': '/validate',
  '/market-lab': '/ideas/analyze',
  '/trending-tools': '/ideas/analyze',
  '/setup-egypt': '/onboarding',
};

/** Where a redirected path should point instead, or null when it is a dead end. */
export function redirectTarget(pathname: string): string | null {
  const p = pathname.replace(/\/+$/, "") || "/";
  return REDIRECT_DESTINATIONS[p] ?? null;
}
