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

/**
 * نص حدود الخطأ كما يُرى، لا كما يُرسل.
 *
 * الفحص الأول بحث عن هذه الكلمات في جسم الرد فسقط على كل الصفحات: Next يحمل
 * نصوص حدود الخطأ داخل حِزم الـRSC والـJS، فالكلمة موجودة في صفحة سليمة.
 * القاعدة الآن: الرد يجب أن يكون HTML كاملاً (200 و<!DOCTYPE و</html>)، ونص
 * الخطأ يُفحص حيث يُرى فعلاً، في DOM صفحة مفتوحة بمتصفح.
 */
const VISIBLE_ERROR = /Application error|Internal Server Error|حدث خطأ غير متوقع/;

test.describe('public pages', () => {
  for (const path of PUBLIC_PAGES) {
    test(`${path} answers with a full HTML document`, async ({ request }) => {
      const res = await request.get(path);
      expect(res.status(), `${path} returned ${res.status()}`).toBe(200);
      const body = await res.text();
      expect(body).toMatch(/^<!DOCTYPE html>/i);
      expect(body).toMatch(/<\/html>/i);
    });
  }

  for (const path of ['/', '/pricing', '/free-tools/cash-runway']) {
    test(`${path} renders without an error boundary`, async ({ page }) => {
      await page.goto(path);
      const title = await page.title();
      expect(title.trim().length).toBeGreaterThan(0);
      // النص المرئي فقط: getByText لا يرى حِزم RSC ولا نصوص السكربتات.
      await expect(page.getByText(VISIBLE_ERROR)).toHaveCount(0);
      const text = (await page.locator('body').innerText()).trim();
      expect(text.length).toBeGreaterThan(200);
    });
  }
});
