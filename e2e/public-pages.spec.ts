import { test, expect } from '@playwright/test';

/**
 * كل صفحة عامة يجب أن تفتح لزائر بلا حساب.
 *
 * هذا الاختبار يفشل إذا صارت صفحة عامة 500 أو صفحة خطأ Next: يتحقق من الحالة،
 * ومن أن الجسم HTML فعلي، ومن أنه لا يحمل نص حدود الخطأ. القائمة أُخذت من
 * شجرة app/ وتحقّقت على الإنتاج (كلها 200) عند كتابة الملف، لا من الذاكرة.
 */
const PUBLIC_PAGES = [
  '/',
  '/about',
  '/pricing',
  '/blog',
  '/free-tools',
  '/free-tools/cash-runway',
  '/free-tools/equity-dilution',
  '/contact',
  '/status',
  '/privacy',
  '/terms',
  '/trust',
  '/compliance',
  '/docs',
  '/use-cases',
  '/templates',
  '/legal-templates',
  '/changelog',
  '/integrations',
  '/quality',
  '/mistake-shield',
  '/feedback',
  '/ai-experts',
  '/agents',
] as const;

/** نص حدود الخطأ: ظهوره يعني أن الصفحة انهارت ولو ردّت 200. */
const ERROR_BOUNDARY = /Application error|Internal Server Error|__NEXT_ERROR|حدث خطأ غير متوقع/;

test.describe('public pages', () => {
  for (const path of PUBLIC_PAGES) {
    test(`${path} opens for a visitor`, async ({ request }) => {
      const res = await request.get(path);
      expect(res.status(), `${path} returned ${res.status()}`).toBe(200);
      const body = await res.text();
      expect(body).toMatch(/<html/i);
      expect(body).not.toMatch(ERROR_BOUNDARY);
    });
  }

  test('a public page carries a real title', async ({ page }) => {
    await page.goto('/pricing');
    const title = await page.title();
    expect(title.trim().length).toBeGreaterThan(0);
    expect(title).not.toMatch(ERROR_BOUNDARY);
  });
});
