import { test, expect } from '@playwright/test';

test.describe('Mobile RTL landing', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('home is RTL with touch-sized suggestion chips to /validate', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    const chips = page.locator('a[href^="/validate?idea="]');
    const count = await chips.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      const box = await chips.nth(i).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });

  test('page title has no duplicated brand', async ({ page }) => {
    await page.goto('/pricing');
    const title = await page.title();
    expect(title.match(/كلميرون/g)?.length ?? 0).toBeLessThanOrEqual(1);
  });
});
