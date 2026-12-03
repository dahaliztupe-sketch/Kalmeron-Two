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
 */

function navHrefs(): string[] {
  const src = readFileSync(path.join(process.cwd(), 'src', 'lib', 'navigation.ts'), 'utf-8');
  return [...src.matchAll(/href:\s*"([^"]+)"/g)].map((m) => m[1]!);
}

test.describe('sidebar destinations resolve', () => {
  const hrefs = navHrefs();

  test('there are destinations to check', () => {
    expect(hrefs.length).toBeGreaterThan(20);
  });

  for (const href of hrefs) {
    test(`${href} resolves to itself`, async ({ request }) => {
      const res = await request.get(href, { maxRedirects: 0 });
      const status = res.status();

      expect(status, `${href} returned ${status}`).toBeLessThan(400);

      if (status >= 300) {
        const location = res.headers()['location'] ?? '';
        const goesToLogin = location.includes('/auth/login') || location.includes('/onboarding');
        expect(goesToLogin, `${href} redirected to ${location}`).toBeTruthy();
      }
    });
  }
});
