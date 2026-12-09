import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * A plan that cannot be read is not the free plan, on the screen or anywhere
 * else.
 *
 * `resolvePlanId` caught every Firestore error and answered `free`, so
 * /api/user/credits printed the free ceiling for a paid account during a blip
 * and /api/usage/turns printed a limit the charge path would never use. Both now
 * answer 503 `billing_unavailable` instead of a number that is a guess.
 */

const db = vi.hoisted(() => ({
  fail: false,
  wallet: null as Record<string, unknown> | null,
  user: null as Record<string, unknown> | null,
}));

vi.mock('@/src/lib/firebase-admin', () => {
  const docFor = (col: string) => ({
    get: async () => {
      if (db.fail) throw new Error('firestore unavailable');
      const data = col === 'user_credits' ? db.wallet : db.user;
      return { exists: data !== null, data: () => data ?? undefined };
    },
  });
  return {
    adminDb: { collection: (col: string) => ({ doc: () => docFor(col) }) },
    adminAuth: {
      verifyIdToken: async (token: string) => {
        if (token === 'good') return { uid: 'uid-plan-test' };
        throw new Error('bad token');
      },
    },
  };
});

vi.mock('@/src/lib/logger', () => {
  const stub = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
  return { logger: stub, createRequestLogger: () => stub };
});

import { resolvePlanId } from '@/src/lib/billing/authoritative-plan';
import { BillingServiceUnavailableError } from '@/src/lib/billing/credit-manager';
import { GET as creditsGET } from '@/app/api/user/credits/route';
import { GET as turnsGET } from '@/app/api/usage/turns/route';

function request(path: string): NextRequest {
  return new NextRequest(`https://kalmeron.test${path}`, {
    headers: {
      Authorization: 'Bearer good',
      'x-forwarded-for': `198.51.100.${Math.floor(Math.random() * 200) + 1}`,
    },
  });
}

beforeEach(() => {
  db.fail = false;
  db.wallet = null;
  db.user = null;
});

describe('resolvePlanId', () => {
  it('throws a typed 503 error instead of answering "free"', async () => {
    db.fail = true;
    const error = await resolvePlanId('uid-1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BillingServiceUnavailableError);
    expect((error as BillingServiceUnavailableError).status).toBe(503);
  });

  it('answers "free" when the documents were read and say so', async () => {
    db.user = { displayName: 'someone' };
    await expect(resolvePlanId('uid-1')).resolves.toMatchObject({ planId: 'free', source: 'default' });
  });

  it('reads the paid plan from the server-only wallet', async () => {
    db.wallet = { plan: 'pro' };
    db.user = { plan: 'free' };
    await expect(resolvePlanId('uid-1')).resolves.toMatchObject({ planId: 'pro', source: 'wallet' });
  });

  it('keeps the server-marker rule for a client-written plan', async () => {
    db.user = { plan: 'founder', planUpdatedAt: 123 };
    await expect(resolvePlanId('uid-1')).resolves.toMatchObject({ planId: 'founder', source: 'server-marker' });
  });
});

describe('/api/user/credits', () => {
  it('answers 503 with a named error when the plan cannot be read', async () => {
    db.fail = true;
    const res = await creditsGET(request('/api/user/credits'));
    expect(res.status).toBe(503);
    const body = (await res.json()) as { error: string; code: string; retryable: boolean };
    expect(body.error).toBe('billing_unavailable');
    expect(body.code).toBe('billing_unavailable');
    expect(body.retryable).toBe(true);
  });

  it('still answers the balance when the documents are readable', async () => {
    db.user = { displayName: 'someone' };
    const res = await creditsGET(request('/api/user/credits'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { plan: string; initialized: boolean };
    expect(body.plan).toBe('free');
    expect(body.initialized).toBe(false);
  });
});

describe('/api/usage/turns', () => {
  it('answers 503 rather than printing a limit for a plan it could not read', async () => {
    db.fail = true;
    const res = await turnsGET(request('/api/usage/turns'));
    expect(res.status).toBe(503);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe('billing_unavailable');
  });
});
