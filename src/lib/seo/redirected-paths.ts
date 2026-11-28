/**
 * Paths that next.config.ts redirects away. They must not appear in the sitemap:
 * a sitemap that lists redirected URLs wastes crawl budget and looks sloppy.
 * test/sitemap-redirects.test.ts checks this list against next.config.ts.
 */
export const REDIRECTED_PATHS: readonly string[] = [
  '/brain',
  '/cash-runway',
  '/cfo',
  '/cities',
  '/compare',
  '/crews',
  '/daily-brief',
  '/decision-journal',
  '/departments',
  '/en',
  '/experts',
  '/first-100',
  '/founder-agreement',
  '/founder-mode',
  '/founder-network',
  '/glossary',
  '/hr',
  '/industries',
  '/investor-deck',
  '/investors',
  '/labs',
  '/launchpad',
  '/learned-skills',
  '/market-lab',
  '/market-pulse',
  '/marketplace',
  '/mcp-server',
  '/meetings',
  '/okr',
  '/operations',
  '/opportunities',
  '/org-chart',
  '/real-estate',
  '/recipes',
  '/roadmap',
  '/roi',
  '/sales',
  '/setup-egypt',
  '/skills',
  '/success-museum',
  '/supply-chain',
  '/system-health',
  '/trending-tools',
  '/usage',
  '/value-proposition',
  '/virtual-office',
  '/vs/chatgpt',
  '/wellbeing',
  '/why-arabic',
];

export function isRedirectedPath(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, "") || "/";
  return REDIRECTED_PATHS.some((b) => p === b || p.startsWith(b + "/"));
}
