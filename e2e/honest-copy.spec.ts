import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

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

/**
 * Raw identifiers must not reach the screen.
 *
 * Two bugs of this shape shipped this session: a department page listed agent
 * keys that exist nowhere in the registry (printing "digital-twin" instead of an
 * Arabic name), and the capability chips printed "process-optimization". Both
 * are English data values shown to an Arabic reader. These ids are precise
 * strings, so the check cannot fire on ordinary copy.
 */
function registryAgentKeys(): string[] {
  const src = readFileSync(path.join(process.cwd(), 'src', 'ai', 'agents', 'registry.ts'), 'utf-8');
  return [...src.matchAll(/^ {2}'([a-z0-9-]+)': \{/gm)].map((m) => m[1]!);
}

function capabilityIds(): string[] {
  const src = readFileSync(
    path.join(process.cwd(), 'src', 'ai', 'organization', 'enterprise', 'hierarchy.ts'),
    'utf-8',
  );
  const ids = new Set<string>();
  for (const block of src.matchAll(/capabilities: \[([^\]]*)\]/g)) {
    for (const id of block[1]!.matchAll(/'([^']+)'/g)) ids.add(id[1]!);
  }
  return [...ids];
}

test.describe('rendered pages', () => {
  test('department and agent pages print no raw identifiers', async ({ request }) => {
    const agentKeys = registryAgentKeys();
    const caps = capabilityIds();
    expect(agentKeys.length).toBeGreaterThan(40);
    expect(caps.filter((id) => id.includes('-')).length).toBeGreaterThan(10);

    const failures: string[] = [];
    for (const route of ['/departments', '/departments/marketing', '/departments/legal', '/agents']) {
      // Only hyphenated capability ids are checked: the rest are ordinary
      // English words (content, growth, tax) that appear in URLs and link text
      // for legitimate reasons. A chip that leaks shows the kebab-case form.
      const chips = caps.filter((id) => id.includes('-'));
      const forbidden = route.startsWith('/departments') ? [...agentKeys, ...chips] : agentKeys;
      const res = await request.get(route, {
        maxRedirects: 0,
        timeout: 30_000,
        headers: { Cookie: 'kal_session=1' },
      });
      if (res.status() !== 200) {
        failures.push(`${route} returned ${res.status()}`);
        continue;
      }
      const text = visibleText(await res.text());
      for (const id of forbidden) {
        // A word boundary keeps "security" from matching inside longer words.
        if (new RegExp(`(^|[^a-zA-Z0-9-])${id}([^a-zA-Z0-9-]|$)`).test(text)) {
          failures.push(`${route} shows raw id "${id}"`);
        }
      }
    }
    expect(failures, failures.join(' | ')).toEqual([]);
  });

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
