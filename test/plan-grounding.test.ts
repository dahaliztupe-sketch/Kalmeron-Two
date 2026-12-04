/**
 * P0-3: the core plan now searches the web before it writes.
 *
 * These tests pin the two things that can silently go wrong: the queries have to
 * name the market (a generic query returns nothing useful), and grounding must
 * report ok:false when no search actually ran, so the prompt keeps its old
 * "no web access" wording instead of claiming sources it does not have.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const configured = vi.fn();
const many = vi.fn();
vi.mock('@/src/lib/integrations/web-search', () => ({
  webSearchConfigured: () => configured(),
  webSearchMany: (q: string[], o: unknown) => many(q, o),
}));

import {
  planSearchQueries,
  groundingPromptBlock,
  buildPlanGrounding,
} from '@/src/lib/plan/grounding';

describe('planSearchQueries', () => {
  it('builds three queries about competitors, prices and licensing in Egypt', () => {
    const qs = planSearchQueries('تطبيق توصيل أدوية', 'صيدليات');
    expect(qs).toHaveLength(3);
    expect(qs.every((q) => q.includes('مصر'))).toBe(true);
    expect(qs[0]).toContain('صيدليات');
    expect(qs[0]).toContain('منافسون');
    expect(qs[1]).toContain('أسعار');
    expect(qs[2]).toContain('ترخيص');
  });

  it('falls back to the idea text when no industry was given', () => {
    const qs = planSearchQueries('  منصة   حجز مواعيد  ', '');
    expect(qs[0]).toContain('منصة حجز مواعيد');
  });
});

describe('groundingPromptBlock', () => {
  it('is empty with no sources, so the caller cannot cite nothing', () => {
    expect(groundingPromptBlock([], ['q'])).toBe('');
  });

  it('numbers the sources and requires a citation', () => {
    const block = groundingPromptBlock(
      [{ title: 'منافس أ', url: 'https://a.example' }, { url: 'https://b.example' }],
      ['q1', 'q2', 'q3'],
    );
    expect(block).toContain('[1] منافس أ — https://a.example');
    expect(block).toContain('[2] https://b.example');
    expect(block).toContain('3 استعلامات');
    expect(block).toContain('needs_check');
  });
});

describe('buildPlanGrounding', () => {
  beforeEach(() => {
    configured.mockReset();
    many.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports not_configured and does not search when no provider is set', async () => {
    configured.mockReturnValue(false);
    const g = await buildPlanGrounding('فكرة', 'مجال');
    expect(g.ok).toBe(false);
    expect(g.error).toBe('not_configured');
    expect(g.promptBlock).toBe('');
    expect(many).not.toHaveBeenCalled();
  });

  it('dedupes citations by URL and caps the list', async () => {
    configured.mockReturnValue(true);
    many.mockResolvedValue({
      ok: true,
      source: 'gemini_grounded',
      citations: [
        { url: 'https://a.example', title: 'A' },
        { url: 'https://a.example', title: 'A again' },
        { url: 'https://b.example' },
        { url: 'https://c.example' },
      ],
    });
    const g = await buildPlanGrounding('فكرة', 'مجال', { maxSources: 2 });
    expect(g.ok).toBe(true);
    expect(g.sources.map((s) => s.url)).toEqual(['https://a.example', 'https://b.example']);
    expect(g.promptBlock).toContain('https://b.example');
  });

  it('stays honest when the search returns nothing usable', async () => {
    configured.mockReturnValue(true);
    many.mockResolvedValue({ ok: true, source: 'duckduckgo', citations: [] });
    const g = await buildPlanGrounding('فكرة', 'مجال');
    expect(g.ok).toBe(false);
    expect(g.error).toBe('no_results');
    expect(g.promptBlock).toBe('');
  });

  it('gives up at the timeout instead of stalling the plan call', async () => {
    configured.mockReturnValue(true);
    many.mockReturnValue(new Promise(() => {}));
    const g = await buildPlanGrounding('فكرة', 'مجال', { timeoutMs: 20 });
    expect(g.ok).toBe(false);
    expect(g.error).toBe('timeout');
  });

  it('turns a thrown search into ok:false, never a crash', async () => {
    configured.mockReturnValue(true);
    many.mockRejectedValue(new Error('boom'));
    const g = await buildPlanGrounding('فكرة', 'مجال');
    expect(g.ok).toBe(false);
    expect(g.error).toContain('boom');
  });
});
