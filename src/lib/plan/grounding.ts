/**
 * Grounding for the validated plan (gap-analysis P0-3).
 *
 * The plan prompt used to say "you have no web access", and that was true: the
 * core journey (idea -> chat -> validated plan) never searched anything, so
 * every competitor, price and licence claim came from model memory and was
 * labelled "needs_check". This module runs three searches before the plan call
 * and hands the model a numbered source list it must lean on.
 *
 * Honesty rule: when no search provider is configured, or the search fails or
 * times out, this returns ok:false and the caller keeps the old wording. It
 * never claims a search happened when one did not.
 */
import { webSearchConfigured, webSearchMany } from '@/src/lib/integrations/web-search';

export interface PlanSource {
  title?: string;
  url: string;
}

export interface PlanGrounding {
  /** True only when at least one search returned at least one citation. */
  ok: boolean;
  sources: PlanSource[];
  queries: string[];
  /** Arabic block appended to the plan prompt. Empty when ok is false. */
  promptBlock: string;
  /** Why grounding did not happen: 'not_configured' | 'no_results' | 'timeout' | 'error'. */
  error?: string;
}

/**
 * Three queries, in the language of the market: competitors, prices, and the
 * licence/regulator question. Industry is the sharper subject when the founder
 * gave one; otherwise the idea text stands in for it.
 */
export function planSearchQueries(idea: string, industry: string): string[] {
  const subject = (industry.trim() || idea.trim()).replace(/\s+/g, ' ').slice(0, 120);
  return [
    `${subject} منافسون شركات في مصر`,
    `${subject} أسعار وتكلفة السوق المصري`,
    `${subject} ترخيص وتنظيم الجهة الرسمية مصر`,
  ];
}

/** The prompt block for a numbered source list. Empty when there is nothing to cite. */
export function groundingPromptBlock(sources: PlanSource[], queries: string[]): string {
  if (sources.length === 0) return '';
  const list = sources
    .map((s, i) => `[${i + 1}] ${s.title ? `${s.title} — ` : ''}${s.url}`)
    .join('\n');
  return `

نتائج بحث ويب حقيقي جُرّب الآن (${queries.length} استعلامات):
${list}

قواعد ملزمة مع هذه المصادر: استخدمها وحدها لأي ادعاء عن منافس أو سعر أو ترخيص؛ اذكر رقم المصدر بين قوسين مربعين مثل [2] بعد كل ادعاء مبني عليه؛ وأي شيء من معرفتك العامة يبقى basis "needs_check". وضّح في toVerify ما لم تجده في المصادر.`;
}

/** Default ceiling: the plan call already costs one model round trip, so search may not stall it. */
const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_SOURCES = 8;

export async function buildPlanGrounding(
  idea: string,
  industry: string,
  opts: { timeoutMs?: number; maxSources?: number } = {},
): Promise<PlanGrounding> {
  const queries = planSearchQueries(idea, industry);
  if (!webSearchConfigured()) {
    return { ok: false, sources: [], queries, promptBlock: '', error: 'not_configured' };
  }

  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxSources = opts.maxSources ?? DEFAULT_MAX_SOURCES;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), timeoutMs);
  });

  try {
    const raced = await Promise.race([
      webSearchMany(queries, { maxResults: 4, language: 'ar', country: 'eg' }),
      timeout,
    ]);
    if (raced === 'timeout') {
      return { ok: false, sources: [], queries, promptBlock: '', error: 'timeout' };
    }
    const seen = new Set<string>();
    const sources: PlanSource[] = [];
    for (const c of raced.citations) {
      if (!c?.url || seen.has(c.url)) continue;
      seen.add(c.url);
      sources.push({ title: c.title, url: c.url });
      if (sources.length >= maxSources) break;
    }
    if (sources.length === 0) {
      return { ok: false, sources: [], queries, promptBlock: '', error: raced.ok ? 'no_results' : 'error' };
    }
    return { ok: true, sources, queries, promptBlock: groundingPromptBlock(sources, queries) };
  } catch (e) {
    return {
      ok: false,
      sources: [],
      queries,
      promptBlock: '',
      error: `error:${String((e as Error)?.message ?? e).slice(0, 80)}`,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
