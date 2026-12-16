import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * /api/council/stream ran up to eight parallel model calls per request with no
 * credit charged, no guest daily cap and no cost line: the most expensive
 * surface in the product was the one nobody paid for. It now caps the roster at
 * five, holds guests to the same Firestore daily cap as the other anonymous
 * surfaces, charges one credit per requested agent, and gives the charge back
 * when the request ends without a single answer.
 */

const state = vi.hoisted(() => ({
  charges: [] as Array<{ amount: number; agent: string }>,
  refunds: [] as string[],
  chargeBehaviour: 'ok' as 'ok' | 'fail' | 'refuse',
  guestAllowed: true,
  guestCalls: 0,
  council: [] as Array<{ markdown: string; error?: string }>,
}));

vi.mock('@/src/lib/logger', () => {
  const stub = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
  return { logger: stub, createRequestLogger: () => stub };
});

vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: {
    verifyIdToken: async (token: string) => {
      if (token === 'good') return { uid: `uid-${Math.random().toString(36).slice(2)}` };
      throw new Error('bad token');
    },
  },
}));

vi.mock('@/src/lib/plan/guest-cap', () => ({
  consumeGuestQuota: async () => {
    state.guestCalls += 1;
    return state.guestAllowed;
  },
  guestIdentity: () => 'hashed-identity',
  GUEST_CAP_MESSAGES: {
    plans: 'plans cap',
    roles: 'roles cap',
    chats: 'chats cap',
    councils: 'بلغ المجلس المجاني حدّه اليومي.',
  },
}));

vi.mock('@/src/lib/billing/credit-manager', () => ({
  CreditManager: class {
    async consumeCredits(amount: number, agent: string) {
      state.charges.push({ amount, agent });
      if (state.chargeBehaviour === 'fail') throw new Error('firestore unavailable');
      if (state.chargeBehaviour === 'refuse') {
        return {
          success: false,
          message: 'نفد رصيدك',
          resetsAt: '2027-01-01T00:00:00.000Z',
          charged: { daily: 0, monthly: 0, rollover: 0, unlimited: false },
        };
      }
      return {
        success: true,
        message: 'ok',
        charged: { daily: 0, monthly: amount, rollover: 0, unlimited: false },
      };
    }

    async refundCredits(_charged: unknown, reason: string) {
      state.refunds.push(reason);
      return { outcome: 'moved', moved: { daily: 0, monthly: 1, rollover: 0, amount: 1 } };
    }
  },
}));

vi.mock('@/src/ai/panel', () => ({
  runCouncilSafe: async () => {
    const next = state.council.shift();
    return next ?? { markdown: '', error: 'no_answer' };
  },
}));

import { POST } from '@/app/api/council/stream/route';

function post(body: unknown, init: { token?: string; ip?: string } = {}): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-forwarded-for': init.ip ?? `203.0.113.${Math.floor(Math.random() * 200) + 1}`,
  };
  if (init.token) headers['Authorization'] = `Bearer ${init.token}`;
  return POST(
    new NextRequest('https://kalmeron.test/api/council/stream', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  state.charges = [];
  state.refunds = [];
  state.chargeBehaviour = 'ok';
  state.guestAllowed = true;
  state.guestCalls = 0;
  state.council = [];
});

describe('roster cap', () => {
  it('rejects a request for more than five agents', async () => {
    const res = await post({
      question: 'ما رأيكم في هذه الفكرة؟',
      agentIds: ['ceo-agent', 'cfo-agent', 'marketing-strategist', 'legal-guide', 'operations-manager', 'plan-builder'],
    });
    expect(res.status).toBe(400);
  });

  it('accepts five and charges one credit per agent', async () => {
    state.council = [
      { markdown: 'ok-1' },
      { markdown: 'ok-2' },
      { markdown: 'ok-3' },
      { markdown: 'ok-4' },
      { markdown: 'ok-5' },
    ];
    const res = await post(
      {
        question: 'ما رأيكم في هذه الفكرة؟',
        agentIds: ['ceo-agent', 'cfo-agent', 'marketing-strategist', 'legal-guide', 'operations-manager'],
      },
      { token: 'good' },
    );
    expect(res.status).toBe(200);
    expect(state.charges).toHaveLength(1);
    expect(state.charges[0]?.amount).toBe(5);
    await res.text();
  });
});

describe('guest cap', () => {
  it('holds an anonymous request to the Firestore daily cap', async () => {
    state.guestAllowed = false;
    const res = await post({ question: 'سؤال مجهول', agentIds: ['ceo-agent'] });
    expect(res.status).toBe(429);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('guest_cap');
    expect(state.guestCalls).toBe(1);
    expect(state.charges, 'a guest is never charged').toHaveLength(0);
  });

  it('lets a guest through while the day has room, still without charging', async () => {
    state.council = [{ markdown: 'ok' }];
    const res = await post({ question: 'سؤال مجهول', agentIds: ['ceo-agent'] });
    expect(res.status).toBe(200);
    await res.text();
    expect(state.charges).toHaveLength(0);
    expect(state.refunds).toHaveLength(0);
  });
});

describe('charge and refund', () => {
  it('keeps the charge when an agent answered', async () => {
    state.council = [{ markdown: 'إجابة' }, { markdown: '', error: 'timeout' }];
    const res = await post(
      { question: 'سؤال', agentIds: ['ceo-agent', 'cfo-agent'] },
      { token: 'good' },
    );
    await res.text();
    expect(state.charges[0]?.amount).toBe(2);
    expect(state.refunds).toEqual([]);
  });

  it('refunds when no agent produced an answer', async () => {
    state.council = [
      { markdown: '', error: 'timeout' },
      { markdown: '', error: 'rate_limited' },
    ];
    const res = await post(
      { question: 'سؤال', agentIds: ['ceo-agent', 'cfo-agent'] },
      { token: 'good' },
    );
    await res.text();
    expect(state.refunds).toEqual(['no_agent_output']);
  });

  it('refuses with 402 and the shared body when the wallet is empty', async () => {
    state.chargeBehaviour = 'refuse';
    const res = await post({ question: 'سؤال', agentIds: ['ceo-agent'] }, { token: 'good' });
    expect(res.status).toBe(402);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe('credits_exhausted');
    expect(state.refunds).toEqual([]);
  });

  it('answers 503 rather than serving a free council when the wallet cannot be read', async () => {
    state.chargeBehaviour = 'fail';
    const res = await post({ question: 'سؤال', agentIds: ['ceo-agent'] }, { token: 'good' });
    expect(res.status).toBe(503);
    const body = (await res.json()) as { error: string; retryable: boolean };
    expect(body.error).toBe('billing_unavailable');
    expect(body.retryable).toBe(true);
  });
});

describe('error text in the stream', () => {
  it('sends a code and a reference, never the raw provider message', async () => {
    // خطأ المزوّد أو Firestore يحمل مسارات وأسماء داخلية. البثّ يحمل رمزاً ومرجعاً،
    // والسجل يحمل النص.
    state.council = [
      { markdown: '', error: 'projects/kalmeron-prod/databases: permission denied for collection admin_review' },
    ];
    const res = await post({ question: 'سؤال', agentIds: ['ceo-agent'] }, { token: 'good' });
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('agent_failed');
    expect(body).toContain('errorRef');
    expect(body).not.toContain('permission denied');
    expect(body).not.toContain('admin_review');
  });
});
