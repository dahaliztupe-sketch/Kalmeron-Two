import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { readFileSync } from 'node:fs';

/**
 * One council, one price.
 *
 * `/api/council/stream` charged nothing and `/api/council` charged
 * `councilTurnCost()` (3 by default) for a single agent, and neither applied the
 * Firestore daily guest cap on the single-agent route. Both now take their
 * ceiling and their price from `src/lib/billing/council-cost.ts`, so a change to
 * one cannot leave the other behind.
 */

const state = vi.hoisted(() => ({
  charges: [] as Array<{ amount: number; agent: string }>,
  refunds: [] as string[],
  guestAllowed: true,
  guestCalls: 0,
  council: { markdown: 'إجابة', result: { output: {} } as unknown, error: undefined as string | undefined },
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

vi.mock('@/src/lib/llm/turn-budget', () => ({
  councilEnabled: () => true,
  councilTurnCost: () => 3,
}));

vi.mock('@/src/lib/plan/guest-cap', () => ({
  consumeGuestQuota: async () => {
    state.guestCalls += 1;
    return state.guestAllowed;
  },
  guestIdentity: () => 'hashed-identity',
  GUEST_CAP_MESSAGES: { plans: 'p', roles: 'r', chats: 'c', councils: 'بلغ المجلس المجاني حدّه اليومي.' },
}));

vi.mock('@/src/lib/billing/authoritative-plan', () => ({
  resolvePlanId: async () => ({ planId: 'free', source: 'default', mismatch: false }),
}));

vi.mock('@/src/lib/billing/credit-manager', () => ({
  CreditManager: class {
    async consumeCredits(amount: number, agent: string) {
      state.charges.push({ amount, agent });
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
  runCouncilSafe: async () => state.council,
}));

import { POST } from '@/app/api/council/route';
import {
  councilCredits,
  COUNCIL_CREDITS_PER_AGENT,
  FIXED_COUNCIL_CREDITS,
  MAX_COUNCIL_AGENTS,
} from '@/src/lib/billing/council-cost';

function post(body: unknown, init: { token?: string } = {}): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-forwarded-for': `203.0.113.${Math.floor(Math.random() * 200) + 1}`,
  };
  if (init.token) headers['Authorization'] = `Bearer ${init.token}`;
  return POST(
    new NextRequest('https://kalmeron.test/api/council', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  state.charges = [];
  state.refunds = [];
  state.guestAllowed = true;
  state.guestCalls = 0;
  state.council = { markdown: 'إجابة', result: { output: {} }, error: undefined };
});

describe('council price', () => {
  it('is one credit per agent, clamped to the shared ceiling', () => {
    expect(COUNCIL_CREDITS_PER_AGENT).toBe(1);
    expect(councilCredits(1)).toBe(1);
    expect(councilCredits(5)).toBe(5);
    expect(councilCredits(9)).toBe(MAX_COUNCIL_AGENTS);
    expect(councilCredits(0)).toBe(1);
  });

  it('prices the fixed panel flat and the dynamic council per agent', () => {
    // Architect ruling, 2026-12-09 (NEEDS_HUMAN #38): the fixed panel is three
    // credits per request; the dynamic stream is one credit per requested agent.
    expect(FIXED_COUNCIL_CREDITS).toBe(3);
    const single = readFileSync('app/api/council/route.ts', 'utf8');
    const stream = readFileSync('app/api/council/stream/route.ts', 'utf8');
    for (const source of [single, stream]) {
      expect(source).toContain("from '@/src/lib/billing/council-cost'");
      // Neither route reads the old env-tunable per-turn price any more.
      expect(source).not.toContain('councilTurnCost(');
    }
    expect(single).toContain('FIXED_COUNCIL_CREDITS');
    expect(stream).toContain('councilCredits(');
  });
});

describe('/api/council', () => {
  it('charges the flat panel price for the fixed panel', async () => {
    const res = await post({ agentName: 'ceo-agent', message: 'ما رأيك في هذه الفكرة؟' }, { token: 'good' });
    expect(res.status).toBe(200);
    expect(state.charges).toEqual([{ amount: FIXED_COUNCIL_CREDITS, agent: 'Council' }]);
  });

  it('holds a guest to the Firestore council cap', async () => {
    state.guestAllowed = false;
    const res = await post({ message: 'سؤال مجهول' });
    expect(res.status).toBe(429);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('guest_cap');
    expect(state.guestCalls).toBe(1);
    expect(state.charges).toHaveLength(0);
  });

  it('refunds the charge when the council returns nothing', async () => {
    state.council = { markdown: '', result: undefined as unknown, error: 'timeout' };
    const res = await post({ message: 'سؤال' }, { token: 'good' });
    expect(res.status).toBe(502);
    expect(state.refunds).toEqual(['council_failed']);
  });

  it('keeps the charge when the council answered', async () => {
    const res = await post({ message: 'سؤال' }, { token: 'good' });
    expect(res.status).toBe(200);
    expect(state.refunds).toEqual([]);
  });
});
