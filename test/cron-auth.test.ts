import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cronAuthorized } from '@/src/lib/security/cron-auth';

/**
 * The cron secret check had twenty implementations: eight routes carried their
 * own `authorized()` and twelve compared the header inline. Only the eight
 * accepted `x-cron-secret`, so a Replit scheduled deploy got 401 from half the
 * jobs and 200 from the other half. One module answers it now, and these tests
 * hold both halves of that: what the answer is, and that no route grows its own
 * copy back.
 */
function req(headers: Record<string, string>): { headers: { get(name: string): string | null } } {
  const lower = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return { headers: { get: (name: string) => lower.get(name.toLowerCase()) ?? null } };
}

describe('cronAuthorized', () => {
  it('accepts the bearer header Vercel Cron sends', () => {
    expect(cronAuthorized(req({ Authorization: 'Bearer s3cret' }), 's3cret')).toBe(true);
  });

  it('accepts the header a Replit scheduled deploy sends', () => {
    expect(cronAuthorized(req({ 'x-cron-secret': 's3cret' }), 's3cret')).toBe(true);
  });

  it('reads the header name case-insensitively', () => {
    expect(cronAuthorized(req({ authorization: 'Bearer s3cret' }), 's3cret')).toBe(true);
    expect(cronAuthorized(req({ 'X-Cron-Secret': 's3cret' }), 's3cret')).toBe(true);
  });

  it('refuses a wrong secret, a wrong scheme, and no header at all', () => {
    expect(cronAuthorized(req({ Authorization: 'Bearer wrong' }), 's3cret')).toBe(false);
    expect(cronAuthorized(req({ Authorization: 's3cret' }), 's3cret')).toBe(false);
    expect(cronAuthorized(req({ Authorization: 'Bearer s3cret ' }), 's3cret')).toBe(false);
    expect(cronAuthorized(req({}), 's3cret')).toBe(false);
  });

  it('fails closed when the deployment has no secret', () => {
    // A route answers 503 in that case; this must never say yes, or an
    // unconfigured deployment would be drivable by "Bearer undefined".
    expect(cronAuthorized(req({ Authorization: 'Bearer undefined' }), undefined)).toBe(false);
    expect(cronAuthorized(req({ Authorization: 'Bearer ' }), '')).toBe(false);
    expect(cronAuthorized(req({ 'x-cron-secret': 'undefined' }), undefined)).toBe(false);
  });
});

describe('cron routes', () => {
  const dir = join(process.cwd(), 'app/api/cron');
  const routes = readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => join(dir, d.name, 'route.ts'))
    .filter((p) => {
      try {
        readFileSync(p);
        return true;
      } catch {
        return false;
      }
    });

  it('finds the cron routes', () => {
    expect(routes.length).toBeGreaterThanOrEqual(20);
  });

  it('none of them writes its own secret check any more', () => {
    for (const path of routes) {
      const src = readFileSync(path, 'utf8');
      expect(src, path).not.toMatch(/function authorized\(/);
      expect(src, path).not.toMatch(/!==\s*`Bearer \$\{/);
    }
  });
});
