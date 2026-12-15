import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * `.github/dependabot.yml` had two `ignore:` keys in the same npm block. The
 * second replaces the first instead of adding to it, so the firebase-admin hold
 * was silently dropped and dependabot opened a major bump the file meant to
 * block (PR #672). These assertions read the raw text, because the duplicate is
 * legal YAML: a parser resolves it happily and keeps only the last one.
 */
const raw = readFileSync(join(process.cwd(), '.github/dependabot.yml'), 'utf8');

function blockFor(ecosystem: string): string {
  const blocks = raw.split(/^ {2}- package-ecosystem:/m);
  const found = blocks.find((b) => b.trimStart().startsWith(`"${ecosystem}"`));
  if (!found) throw new Error(`no ${ecosystem} block in dependabot.yml`);
  return found;
}

describe('dependabot config', () => {
  it('declares exactly one ignore key per update block', () => {
    for (const ecosystem of ['npm', 'github-actions']) {
      const keys = blockFor(ecosystem).match(/^ {4}ignore:/gm) ?? [];
      expect(keys.length, `${ecosystem} ignore keys`).toBe(1);
    }
  });

  it('holds firebase-admin at 13.x on a semver major', () => {
    const block = blockFor('npm');
    expect(block).toMatch(
      /dependency-name: "firebase-admin"\s*\n\s+update-types: \["version-update:semver-major"\]/,
    );
  });

  it('still holds the framework majors', () => {
    const block = blockFor('npm');
    for (const name of ['next', 'react', 'react-dom', 'typescript', 'tailwindcss']) {
      expect(block).toContain(`dependency-name: "${name}"`);
    }
  });
});
