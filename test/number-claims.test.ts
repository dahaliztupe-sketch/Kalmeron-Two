import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { COMPARISONS } from '../src/lib/seo/comparisons';
import { PLANS } from '../src/lib/billing/plans';

/**
 * A number on a public page has to come from the code that enforces it.
 *
 * The complaint that produced this file (NEEDS_HUMAN #30, 2026-12-07): six
 * surfaces in one day promised a credit number, a percentage or a duration the
 * code did not produce - a "+500" bonus nothing granted, a daily limit the
 * enforcement no longer had, an evaluation no CI job ran, 2,880 monitored
 * minutes from three samples.
 *
 * The rule: a digit next to a claim word in user-facing code must either be
 * interpolated from the plans config (so it cannot drift) or be declared below
 * with the reason it is written by hand. A declaration that stops matching also
 * fails, so the list cannot quietly outlive what it was written for.
 */
const CLAIM = /(?<![\d,])(\d{1,3}(?:,\d{3})*|\d+)\s*(?:رسالة|رسائل|رصيد|أرصدة|credits?|messages?)/;

interface Declaration {
  file: string;
  text: string;
  why: string;
}

const DECLARED: Declaration[] = [
  {
    file: 'src/lib/seo/comparisons.ts',
    text: '50 messages',
    why: "a competitor's published limit, quoted as their number, never ours",
  },
];

const ROOTS = ['src/lib/seo', 'app', 'components'];

function walk(dir: string, out: string[] = []): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry === 'node_modules' || entry === '.next' || entry === '.git') continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

/** A comment may name a number while explaining it; only code is scanned. */
function codeLines(src: string): string[] {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/\/\/.*$/, ''))
    .filter((line) => line.trim().length > 0);
}

function hits(): { file: string; text: string }[] {
  const found: { file: string; text: string }[] = [];
  for (const root of ROOTS) {
    for (const file of walk(root)) {
      for (const line of codeLines(readFileSync(file, 'utf8'))) {
        const match = CLAIM.exec(line);
        if (match) found.push({ file, text: match[0] });
      }
    }
  }
  return found;
}

describe('numbers on user-facing surfaces', () => {
  const found = hits();

  it('every hand-written credit number is declared with a reason', () => {
    const undeclared = found.filter(
      (h) => !DECLARED.some((d) => d.file === h.file && h.text.includes(d.text)),
    );
    expect(
      undeclared.map((h) => `${h.file}: ${h.text}`),
      'state the number from the plans config, or declare it with a reason',
    ).toEqual([]);
  });

  it('no declaration outlives the number it was written for', () => {
    const stale = DECLARED.filter(
      (d) => !found.some((h) => h.file === d.file && h.text.includes(d.text)),
    );
    expect(stale.map((d) => `${d.file}: ${d.text}`)).toEqual([]);
  });

  it('every comparison that states the free allowance takes it from the config', () => {
    const expected = `${PLANS.free.monthlyCredits.toLocaleString('en-US')} رسالة شهرياً`;
    const stating = COMPARISONS.filter((c) =>
      c.pricingComparison.some((row) => row.kalmeron.includes('رسالة شهرياً')),
    );
    // Some comparisons say "متوفر" instead of a number; those make no claim to check.
    expect(stating.length).toBeGreaterThan(0);
    for (const comparison of stating) {
      for (const row of comparison.pricingComparison) {
        if (!row.kalmeron.includes('رسالة شهرياً')) continue;
        expect(row.kalmeron, comparison.slug).toBe(expected);
      }
    }
  });

  it('the free plan line is interpolated, not typed', () => {
    const src = readFileSync('src/lib/seo/comparisons.ts', 'utf8');
    expect(src).toContain('PLANS.free.monthlyCredits');
    expect(src).not.toContain(`'${PLANS.free.monthlyCredits.toLocaleString('en-US')} رسالة شهرياً'`);
  });
});
