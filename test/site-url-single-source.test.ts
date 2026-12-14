import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { SITE_URL, resolveBaseUrl } from '@/src/lib/site';

/**
 * The site's own address used to be written out wherever a link was built, and
 * two different environment variables claimed to control it. Setting one moved
 * some links and left the rest - including links in the alert emails and the
 * customer billing emails - pointing at the Vercel host. These tests hold the one
 * resolution and the absence of the copies.
 */
const LITERAL_HOST = 'kalmeron-two.vercel.app';

function sourceFiles(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      sourceFiles(path, found);
    } else if (/\.(ts|tsx)$/.test(entry)) {
      found.push(path);
    }
  }
  return found;
}

describe('the site URL is resolved once', () => {
  it('prefers an explicit NEXT_PUBLIC_APP_URL', () => {
    expect(resolveBaseUrl({ NEXT_PUBLIC_APP_URL: 'https://kalmeron.io/' })).toBe('https://kalmeron.io');
  });

  it('falls back to the host Vercel serves', () => {
    expect(resolveBaseUrl({ VERCEL_PROJECT_PRODUCTION_URL: 'kalmeron.example' })).toBe(
      'https://kalmeron.example',
    );
  });

  it('falls back to the known live host when nothing is set', () => {
    expect(resolveBaseUrl({})).toBe(`https://${LITERAL_HOST}`);
  });

  it('exports SITE_URL without a trailing slash', () => {
    expect(SITE_URL.endsWith('/')).toBe(false);
    expect(SITE_URL.startsWith('http')).toBe(true);
  });

  it('derives SITE_URL from the one resolver instead of a second knob', () => {
    const source = readFileSync('src/lib/site.ts', 'utf8');
    expect(source).toContain('export const SITE_URL = (');
    expect(source).toContain('resolveBaseUrl()');
  });
});

describe('the production host is written in exactly one place', () => {
  it('appears only in src/lib/site.ts', () => {
    const offenders = [...sourceFiles('app'), ...sourceFiles('src'), ...sourceFiles('components')]
      .filter((file) => file !== join('src', 'lib', 'site.ts'))
      .filter((file) => readFileSync(file, 'utf8').includes(LITERAL_HOST));
    expect(offenders).toEqual([]);
  });

  it('reads the old knob only where it is being checked for a dev host', () => {
    // Three files read NEXT_PUBLIC_APP_URL directly on purpose: robots and the
    // sitemap must recognise a dev URL and refuse to advertise it, and the CSRF
    // list must accept an origin an operator set under the old name. Everything
    // that BUILDS a URL goes through SITE_URL.
    const allowed = new Set([
      join('app', 'robots.ts'),
      join('app', 'sitemap.ts'),
      join('src', 'lib', 'security', 'csrf.ts'),
    ]);
    const offenders = [...sourceFiles('app'), ...sourceFiles('src')]
      .filter((file) => file !== join('src', 'lib', 'site.ts'))
      .filter((file) => readFileSync(file, 'utf8').includes('process.env.NEXT_PUBLIC_APP_URL'))
      .filter((file) => !allowed.has(file));
    expect(offenders).toEqual([]);
  });
});
