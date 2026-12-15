/**
 * Single source of truth for the public site URL.
 * Falls back to the real production URL. Set NEXT_PUBLIC_SITE_URL once a
 * custom domain is owned and connected.
 */
/** Contact address confirmed by the owner (2026-11-26). Personal Gmail until a project domain exists. */
export const CONTACT_EMAIL = "abdalrahman32008@gmail.com";

/**
 * The site's own address, resolved once.
 *
 * This used to be a second, independent knob: `NEXT_PUBLIC_SITE_URL` here and
 * `NEXT_PUBLIC_APP_URL` in `resolveBaseUrl` below, with the production host
 * written out again wherever a link was built. Setting one variable moved some
 * links and left the rest pointing at the Vercel host - including the links in
 * the alert emails, which a user clicks.
 *
 * Now there is one order: an explicit `NEXT_PUBLIC_SITE_URL`, then everything
 * `resolveBaseUrl` already knows (Replit, `NEXT_PUBLIC_APP_URL`, Vercel's own
 * production host), then the known live host.
 */
/**
 * The host the deployment actually serves today.
 *
 * Exported because one caller needs it as a fact rather than as a fallback: the
 * CSRF allow-list has to accept the production origin even when an environment
 * variable points the app somewhere else, and writing the literal there again is
 * what this change is removing.
 */
export const KNOWN_LIVE_URL = "https://kalmeron-two.vercel.app";

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL?.trim() || resolveBaseUrl()
).replace(/\/+$/, "");

/**
 * The base URL the site should call itself.
 *
 * Order matters, and the old order was wrong: next.config.ts used to inject
 * NEXT_PUBLIC_APP_URL from a hardcoded 'https://kalmeron.app' fallback, which
 * does not resolve. That value then overrode the correct fallbacks in
 * robots.ts and sitemap.ts, so robots.txt advertised a dead Host and Sitemap
 * and every canonical pointed at a domain nobody owns.
 *
 *   1. REPLIT_DEV_DOMAIN  - the dev host, when running on Replit.
 *   2. NEXT_PUBLIC_APP_URL - explicit owner choice, once a domain exists.
 *   3. Vercel's own production host - what the deployment actually serves.
 *   4. The known live host, so a local build is never wrong by default.
 */
export function resolveBaseUrl(env: Record<string, string | undefined> = process.env): string {
  const replit = env.REPLIT_DEV_DOMAIN?.trim();
  if (replit) return `https://${replit}`;

  const explicit = env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");

  const vercelHost = (env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL || "").trim();
  if (vercelHost) return `https://${vercelHost}`.replace(/\/+$/, "");

  return KNOWN_LIVE_URL;
}
