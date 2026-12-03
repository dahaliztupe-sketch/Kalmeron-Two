/**
 * One-click verification for the facts a plan says the founder must check.
 *
 * The analysis has no web access and must not invent market data, so the plan
 * carries a "to verify" list instead. This turns each item into a search URL
 * the founder can open. It builds links only: nothing is fetched, nothing is
 * claimed as a finding, and no provider key or spend is involved.
 */

export interface VerificationLink {
  /** The fact to check, as the plan wrote it. */
  fact: string;
  /** A search URL for that fact. */
  url: string;
}

export interface VerificationLinkOptions {
  /** Interface language for the search page. Defaults to Arabic. */
  lang?: string;
  /** Two-letter country hint for the search page, e.g. "eg". */
  country?: string;
  /** Max characters of the fact kept in the query. */
  maxQueryLength?: number;
}

const MAX_FACT = 300;

export function verificationLinks(
  toVerify: readonly string[],
  opts: VerificationLinkOptions = {},
): VerificationLink[] {
  const lang = opts.lang ?? 'ar';
  const country = (opts.country ?? 'eg').toLowerCase();
  const maxQuery = Math.min(opts.maxQueryLength ?? 160, MAX_FACT);

  const out: VerificationLink[] = [];
  const seen = new Set<string>();

  for (const raw of toVerify) {
    const fact = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_FACT);
    if (!fact) continue;
    const key = fact.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const query = fact.slice(0, maxQuery);
    const params = new URLSearchParams({ q: query, hl: lang, gl: country });
    out.push({ fact, url: `https://www.google.com/search?${params.toString()}` });
  }

  return out;
}

/** Markdown bullet list of the same links, for the plan text. */
export function verificationMarkdown(links: readonly VerificationLink[]): string {
  if (!links.length) return '';
  return links.map((l) => `- ${l.fact} — [ابحث للتحقق](${l.url})`).join('\n');
}
