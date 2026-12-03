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
  '/org-chart',
  '/real-estate',

  '/roadmap',
  '/roi',
  '/sales',
  '/setup-egypt',
  '/skills',
  '/success-museum',
  '/supply-chain',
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
  '/cash-runway': '/free-tools/cash-runway',
  '/founder-agreement': '/legal-templates',
  '/investor-deck': '/investor',
  '/launchpad': '/ideas/analyze',
  '/okr': '/plan',
  '/wellbeing': '/cofounder-health',
  '/experts': '/chat',
  '/hr': '/company-builder',
  '/org-chart': '/company-builder',
  '/supply-chain': '/company-builder',
  '/usage': '/settings/usage',
  '/market-lab': '/ideas/analyze',
  '/trending-tools': '/ideas/analyze',
  '/setup-egypt': '/onboarding',
};

/** Where a redirected path should point instead, or null when it is a dead end. */
export function redirectTarget(pathname: string): string | null {
  const p = pathname.replace(/\/+$/, "") || "/";
  return REDIRECT_DESTINATIONS[p] ?? null;
}

/**
 * The href a link should actually use.
 *
 * A link to a moved route should follow the move instead of bouncing the
 * founder through a redirect. Returns null for frozen features that have no
 * destination, so callers can drop the card rather than ship a dead end.
 */
export function resolveHref(href: string): string | null {
  if (!isRedirectedPath(href)) return href;
  return redirectTarget(href);
}
