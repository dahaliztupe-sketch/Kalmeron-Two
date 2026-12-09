import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';

/**
 * The decision file cannot point at files that are not there.
 *
 * NEEDS_HUMAN #31: this is the file a future reader lands on, and a wrong
 * sentence in it is worse than no sentence. #534 was exactly that - three
 * components described as unused when three of four already had importers.
 *
 * This is the mechanical half of that item: every repo path named in the file
 * must exist, or be declared below with the reason it does not. A declaration
 * that stops being needed fails too, so the list cannot outlive what it was
 * written for. It cannot check that a sentence is true; it can check that the
 * thing it names is still there.
 */
const DOC = 'docs/NEEDS_HUMAN.md';

/** Paths the file names on purpose even though they do not exist. */
const DECLARED: { path: string; why: string }[] = [
  {
    path: 'src/lib/billing/wallet-rules.ts',
    why: 'proposed in item 29 as the file that would own the wallet rules; never built, and the item says so',
  },
];

const PATH = /`((?:src|app|components|test|tests|scripts|docs|services|messages|public|\.github)\/[A-Za-z0-9_@./\-]+\.(?:ts|tsx|mjs|js|json|md|yml|yaml|py|css))`/g;

function namedPaths(): string[] {
  const text = readFileSync(DOC, 'utf8');
  const found = new Set<string>();
  for (const match of text.matchAll(PATH)) found.add(match[1]!);
  return [...found].sort();
}

describe('NEEDS_HUMAN names files that exist', () => {
  const paths = namedPaths();

  it('the scan finds paths at all', () => {
    expect(paths.length).toBeGreaterThan(10);
  });

  it('every path it names exists, or is declared with a reason', () => {
    const missing = paths.filter(
      (p) => !existsSync(p) && !DECLARED.some((d) => d.path === p),
    );
    expect(missing, 'update the sentence, or declare why the path is absent').toEqual([]);
  });

  it('no declaration outlives the path it was written for', () => {
    const stale = DECLARED.filter((d) => existsSync(d.path) || !paths.includes(d.path));
    expect(stale.map((d) => d.path)).toEqual([]);
  });
});
