import { test, expect } from '@playwright/test';

/**
 * Reconnaissance-then-action (Agentman Webapp Testing methodology):
 * load the dynamic app, wait for networkidle, capture console errors,
 * then act on selectors discovered from the rendered state.
 */
test.describe('webapp reconnaissance', () => {
  test('home loads without console errors and chips link to /validate', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(String(err)));

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    const chipLinks = page.locator('a[href^="/validate?idea="]');
    await expect(chipLinks.first()).toBeVisible();
    expect(await chipLinks.count()).toBeGreaterThan(0);

    const fatal = consoleErrors.filter(
      (e) => !/favicon|ResizeObserver|hydration/i.test(e),
    );
    expect(fatal, `console errors: ${fatal.join(' | ')}`).toEqual([]);
  });

  test('health endpoint answers with a correlation id', async ({ request }) => {
    const res = await request.get('/api/health');
    expect([200, 503]).toContain(res.status());
    expect(res.headers()['x-request-id']).toBeTruthy();
    const body = await res.json();
    expect(['healthy', 'degraded']).toContain(body.status);
    if (res.status() === 503) expect(body.status).toBe('degraded');
  });
});
