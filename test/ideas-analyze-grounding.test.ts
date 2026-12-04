/**
 * P0-3 at the route level: when grounding succeeds, the sources reach both the
 * model prompt and the response. When it fails, the prompt must still say it has
 * no web access. A plan that cites sources it never got is worse than no sources.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const generate = vi.fn();
vi.mock('@/src/lib/gemini', () => ({ ai: { models: { generateContent: (a: unknown) => generate(a) } } }));
const grounding = vi.fn();
vi.mock('@/src/lib/plan/grounding', () => ({ buildPlanGrounding: (i: string, n: string) => grounding(i, n) }));
const verifyIdToken = vi.fn();
vi.mock('@/src/lib/firebase-admin', () => ({ adminAuth: { verifyIdToken: (t: string) => verifyIdToken(t) } }));
vi.mock('@/src/lib/security/rate-limit', () => ({
  rateLimit: () => ({ success: true }),
  rateLimitResponse: () => new Response('rl', { status: 429 }),
}));
vi.mock('@/src/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import { POST } from '@/app/api/ideas/analyze/route';

const plan = {
  idea: 'x', verdict: 'refine', verdictReason: 'r',
  swot: { strengths: [], weaknesses: [], opportunities: [], threats: [] },
  targetCustomer: 't', competitors: [], risks: [],
  nextSteps: [{ action: 'a', days: 3, costEgp: null }],
};

const req = (body: object) =>
  new NextRequest('http://localhost/api/ideas/analyze', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { Authorization: 'Bearer token' },
  });

describe('/api/ideas/analyze grounding (signed in)', () => {
  beforeEach(() => {
    generate.mockReset();
    grounding.mockReset();
    verifyIdToken.mockReset();
    verifyIdToken.mockResolvedValue({ uid: 'u1' });
  });

  it('puts the searched sources in the prompt and returns them', async () => {
    grounding.mockResolvedValue({
      ok: true,
      sources: [{ title: 'منافس أ', url: 'https://a.example' }],
      queries: ['q1', 'q2', 'q3'],
      promptBlock: '\n\nSOURCES BLOCK [1] https://a.example',
    });
    generate.mockResolvedValueOnce({ text: JSON.stringify(plan) });

    const res = await POST(req({ ideaDesc: 'فكرة', industry: 'صيدليات', format: 'plan' }));
    const j = await res.json();

    expect(j.grounded).toBe(true);
    expect(j.sources).toEqual([{ title: 'منافس أ', url: 'https://a.example' }]);
    const prompt = String(generate.mock.calls[0][0].contents);
    expect(prompt).toContain('SOURCES BLOCK');
    expect(prompt).toContain('A live web search was run for you');
    expect(prompt).not.toContain('You have no web access');
  });

  it('keeps the no-web-access wording and returns no sources when grounding failed', async () => {
    grounding.mockResolvedValue({ ok: false, sources: [], queries: [], promptBlock: '', error: 'timeout' });
    generate.mockResolvedValueOnce({ text: JSON.stringify(plan) });

    const res = await POST(req({ ideaDesc: 'فكرة', format: 'plan' }));
    const j = await res.json();

    expect(j.grounded).toBe(false);
    expect(j.sources).toEqual([]);
    const prompt = String(generate.mock.calls[0][0].contents);
    expect(prompt).toContain('You have no web access');
    expect(prompt).not.toContain('A live web search was run for you');
  });

  it('does not search when the request is not a plan', async () => {
    generate.mockResolvedValueOnce({ text: 'تحليل نصي' });
    await POST(req({ ideaDesc: 'فكرة' }));
    expect(grounding).not.toHaveBeenCalled();
  });
});
