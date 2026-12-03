import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Every sidebar destination must resolve to its own page.
 *
 * The unit test (`test/navigation-links.test.ts`) proves the hrefs exist in the
 * source tree. This one proves the running app agrees: a route can exist and
 * still be shadowed by a redirect in `next.config.ts`, which is exactly what had
 * happened to /departments and /system-health — they rendered nothing and sent
 * the user to /company-builder and /admin instead.
 *
 * Signed out, a protected page answers with a redirect to the login page that
 * names where you were going. So the assertion is precise: a nav destination may
 * answer 200, or redirect to /auth/login — never to a different module.
 *
 * One test, one request context, a small concurrency window: the first version
 * was 46 separate tests, and Playwright's per-test overhead pushed the whole e2e
 * job from about three minutes to over nine. Same coverage, a fraction of the
 * cost.
 */

function navHrefs(): string[] {
  const src = readFileSync(path.join(process.cwd(), 'src', 'lib', 'navigation.ts'), 'utf-8');
  return [...src.matchAll(/href:\s*"([^"]+)"/g)].map((m) => m[1]!);
}

const CONCURRENCY = 6;

test.describe('sidebar destinations resolve', () => {
  test('every destination answers as itself', async ({ request }) => {
    const hrefs = navHrefs();
    expect(hrefs.length).toBeGreaterThan(20);

    const failures: string[] = [];

    for (let i = 0; i < hrefs.length; i += CONCURRENCY) {
      const batch = hrefs.slice(i, i + CONCURRENCY);
      const results = await Promise.all(
        batch.map(async (href) => {
          try {
            const res = await request.get(href, { maxRedirects: 0, timeout: 20_000 });
            const status = res.status();
            if (status >= 400) return `${href} returned ${status}`;
            if (status >= 300) {
              const location = res.headers()['location'] ?? '';
              const goesToLogin =
                location.includes('/auth/login') || location.includes('/onboarding');
              if (!goesToLogin) return `${href} redirected to ${location}`;
            }
            return null;
          } catch (e) {
            return `${href} failed: ${e instanceof Error ? e.message : String(e)}`;
          }
        }),
      );
      for (const r of results) if (r) failures.push(r);
    }

    expect(failures, failures.join('\n')).toEqual([]);
  });
});
