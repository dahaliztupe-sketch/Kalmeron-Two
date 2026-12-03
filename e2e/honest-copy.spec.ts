import { test, expect } from '@playwright/test';

/**
 * Guards the honesty fixes at the rendered-page level.
 *
 * These strings were on the site at some point and were removed because they
 * promised something the product does not do. The source-level guard lives in
 * test/honest-copy.test.ts; this one checks what a visitor actually sees.
 */

const WITHDRAWN = ['مجاني للأبد', 'بدون بطاقة', 'سبعة أقسام', '57 مساعداً', '٥٧ مساعداً'];

test.describe('honest copy', () => {
  test('homepage carries no withdrawn claims', async ({ page }) => {
    await page.goto('/');
    const body = (await page.locator('body').innerText()) || '';
    for (const claim of WITHDRAWN) {
      expect(body, `homepage still claims: ${claim}`).not.toContain(claim);
    }
  });

  test('pricing page takes no money and sets no price', async ({ page }) => {
    await page.goto('/pricing');
    const body = (await page.locator('body').innerText()) || '';
    for (const claim of [...WITHDRAWN, 'ابدأ مجاناً']) {
      expect(body, `pricing still claims: ${claim}`).not.toContain(claim);
    }
    expect(body).toMatch(/تجريبي/);
  });
});

/**
 * Rendered pages must not leak JavaScript values into the copy.
 *
 * Three bugs of this shape shipped during one session: an empty member list
 * printed "0 مساعدين", capability chips printed "process-optimization", and a
 * failed send printed a provider's English error. The first two are caught by
 * the "undefined / NaN" check below when a value is missing; the third has its
 * own unit test. These pages render in CI because MOCK_AUTH is on.
 */
const VALUE_LEAKS = ['undefined', 'NaN', '[object Object]'];

function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ');
}

test.describe('rendered pages', () => {
  for (const route of ['/departments', '/departments/marketing', '/agents', '/notifications']) {
    test(`${route} renders no raw JavaScript values`, async ({ request }) => {
      // The server-side guard only checks that the session cookie exists;
      // real authorization happens in the API routes. Sending the marker lets
      // the page chrome render so its copy can be checked.
      const res = await request.get(route, {
        maxRedirects: 0,
        timeout: 30_000,
        headers: { Cookie: 'kal_session=1' },
      });
      expect(res.status(), `${route} status`).toBe(200);
      const text = visibleText(await res.text());
      for (const leak of VALUE_LEAKS) {
        expect(text, `${route} shows "${leak}"`).not.toContain(leak);
      }
    });
  }
});
