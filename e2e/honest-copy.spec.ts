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
