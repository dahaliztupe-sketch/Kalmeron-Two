import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { REDIRECTED_PATHS } from '@/src/lib/seo/redirected-paths';

/**
 * next.config.ts is the one file that can silently weaken the whole app: a
 * permissive header, a build that skips the type checker, or a stale comment
 * that hides why an exclusion is still there. These assertions are cheap and
 * they are the only thing standing between a careless edit and production.
 */
const config = readFileSync('next.config.ts', 'utf8');

describe('security headers', () => {
  it('disables the legacy XSS auditor instead of asking for it', () => {
    expect(config).toMatch(/key: 'X-XSS-Protection', value: '0'/);
    expect(config).not.toMatch(/key: 'X-XSS-Protection', value: '1/);
  });

  it('refuses inline event handlers and plugins in the CSP', () => {
    expect(config).toContain("'script-src-attr': [\"'none'\"]");
    expect(config).toContain("'object-src': [\"'none'\"]");
    expect(config).toContain("'base-uri': [\"'self'\"]");
    expect(config).toContain("'frame-ancestors': [\"'self'\"]");
  });
});

describe('build type safety', () => {
  it('lets next build fail on a type error wherever no earlier check ran', () => {
    // This used to assert an unconditional `false`. The Vercel build now runs the
    // project's own tsc (with --stack-size) before it builds, and only that build
    // sets the flag; CI, a laptop and a plain `npm run build` still fail on a type
    // error, because the variable is not there.
    expect(config).toMatch(/^\s*ignoreBuildErrors: process\.env\.KALMERON_TYPE_CHECK_DONE === '1',/m);
    // A comment may name the old value; the setting must never be it.
    expect(config).not.toMatch(/^\s*ignoreBuildErrors: true/m);
    expect(config).not.toMatch(/^\s*ignoreBuildErrors: false/m);
  });

  it('only skips the build check where the build already ran one', () => {
    const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
      buildCommand?: string;
      build?: { env?: Record<string, string> };
    };
    expect(vercel.buildCommand).toContain('npm run typecheck');
    expect(vercel.buildCommand).toContain('npm run build');
    expect(vercel.build?.env?.KALMERON_TYPE_CHECK_DONE).toBe('1');
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> };
    // The stack is the whole point: the default one is what crashed on Vercel.
    expect(pkg.scripts.typecheck).toContain('--stack-size=32768');
  });
});

describe('the skills tracing comment', () => {
  it('no longer claims the runtime reads .agents/skills with existsSync', () => {
    // The loader reads the compiled module and never touches the filesystem;
    // a comment that says otherwise sends the next reader down the wrong path.
    expect(config).not.toContain('existsSync before readFileSync');
    expect(config).toContain('compiled-skills.generated.ts');
  });
});

describe('redirects', () => {
  it('match the list the sitemap filters on', () => {
    const block = config.slice(config.indexOf('async redirects()'), config.indexOf('allowedDevOrigins'));
    const sources = [...block.matchAll(/\{\s*source:\s*'([^']+)'/g)].map((m) => m[1]);
    // Parameterised sources ('/cities/:city') cover a whole family, so the
    // sitemap list carries the bare path; compare the families, not the counts.
    const families = sources.map((s) => s.split('/:')[0]);
    for (const path of REDIRECTED_PATHS) {
      expect(families, path).toContain(path);
    }
  });

  it('are documented in FROZEN_FEATURES.md', () => {
    const doc = readFileSync('docs/FROZEN_FEATURES.md', 'utf8');
    expect(doc).toContain('Redirects in `next.config.ts`');
    expect(doc).toContain('| `/brain` |');
  });
});
