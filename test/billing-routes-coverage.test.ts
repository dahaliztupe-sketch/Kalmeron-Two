import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * مسارات الفوترة الأربعة + فوري لم يكن عليها أي اختبار.
 * الاختبار يثبت: من لا يملك رمزاً لا يصل، والحد الأقصى للصفحة يُقصّ،
 * والتجميع يقرأ ما في السجل، وفوري لا يمنح أي استحقاق — الطلب يُسجَّل
 * 'pending' والمرجع يأتي من فوري وحده.
 */
const state = vi.hoisted(() => ({
  docs: [] as Record<string, any>[],
  failQuery: false,
  userCredits: 0 as number | undefined,
  sets: [] as Record<string, unknown>[],
  updates: [] as Record<string, unknown>[],
  wheres: [] as unknown[][],
  lastLimit: 0,
  lastStartAfter: null as string | null,
  stripeConfigured: true,
  fawryConfigured: true,
  chargeOk: true,
  chargeArgs: [] as Record<string, unknown>[],
}));

vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: {
    verifyIdToken: async (t: string) => {
      if (t !== 'good') throw new Error('bad token');
      return { uid: 'user-1', email: 'user@example.com' };
    },
  },
  adminDb: {
    collection: (name: string) => {
      const q: any = {
        where: (...a: unknown[]) => {
          state.wheres.push([name, ...a]);
          return q;
        },
        orderBy: () => q,
        limit: (n: number) => {
          state.lastLimit = n;
          return q;
        },
        startAfter: (c: string) => {
          state.lastStartAfter = c;
          return q;
        },
        get: async () => {
          if (state.failQuery) throw new Error('firestore is down');
          return {
            docs: state.docs.map((d, i) => ({ id: d.id ?? `doc-${i}`, data: () => d })),
          };
        },
        doc: (id: string) => ({
          get: async () => ({ data: () => ({ credits: state.userCredits }) }),
          set: async (v: Record<string, unknown>) => {
            state.sets.push({ id, ...v });
          },
          update: async (v: Record<string, unknown>) => {
            state.updates.push({ id, ...v });
          },
        }),
      };
      return q;
    },
  },
}));

vi.mock('@/src/lib/security/rate-limit', () => ({
  rateLimit: () => ({ success: true, remaining: 5 }),
  rateLimitResponse: () => new Response('{}', { status: 429 }),
}));

vi.mock('@/src/lib/billing/plans', async () => {
  const actual = await vi.importActual<typeof import('@/src/lib/billing/plans')>(
    '@/src/lib/billing/plans',
  );
  return { ...actual, isStripeConfigured: () => state.stripeConfigured };
});

vi.mock('@/src/lib/billing/fawry/client', () => ({
  isFawryConfigured: () => state.fawryConfigured,
  FAWRY_PAYMENT_METHODS: ['PAYATFAWRY', 'CARD', 'MWALLET'],
  createCharge: async (args: Record<string, unknown>) => {
    state.chargeArgs.push(args);
    if (!state.chargeOk) return { ok: false, reason: 'fawry declined the merchant' };
    return { ok: true, referenceNumber: '931000123', expirationTime: '2026-12-17T10:00:00Z' };
  },
}));

vi.mock('@/src/lib/logger', () => {
  const stub: any = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
  stub.child = () => stub;
  return { logger: stub };
});

function get(path: string, token?: string) {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  return new NextRequest(`http://localhost${path}`, { headers });
}

function post(body: unknown, token?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request('http://localhost/api/billing/fawry/checkout', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }) as never;
}

beforeEach(() => {
  state.docs = [];
  state.failQuery = false;
  state.userCredits = 0;
  state.sets = [];
  state.updates = [];
  state.wheres = [];
  state.lastLimit = 0;
  state.lastStartAfter = null;
  state.stripeConfigured = true;
  state.fawryConfigured = true;
  state.chargeOk = true;
  state.chargeArgs = [];
  process.env.STRIPE_SECRET_KEY = 'sk_test';
  vi.resetModules();
});

describe('GET /api/billing/status', () => {
  it('answers only the boolean, never a price id or a key', async () => {
    const { GET } = await import('@/app/api/billing/status/route');
    const res = await GET(get('/api/billing/status'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toEqual({ stripeConfigured: true });
    expect(res.headers.get('Cache-Control')).toContain('max-age=60');
  });

  it('says false when the secret key is missing', async () => {
    delete process.env.STRIPE_SECRET_KEY;
    const { GET } = await import('@/app/api/billing/status/route');
    const body = (await (await GET(get('/api/billing/status'))).json()) as {
      stripeConfigured: boolean;
    };
    expect(body.stripeConfigured).toBe(false);
  });

  it('says false when the plan map has no published price', async () => {
    state.stripeConfigured = false;
    const { GET } = await import('@/app/api/billing/status/route');
    const body = (await (await GET(get('/api/billing/status'))).json()) as {
      stripeConfigured: boolean;
    };
    expect(body.stripeConfigured).toBe(false);
  });
});

describe('GET /api/billing/transactions', () => {
  it('refuses a request with no token or a bad one', async () => {
    const { GET } = await import('@/app/api/billing/transactions/route');
    expect((await GET(get('/api/billing/transactions'))).status).toBe(401);
    expect((await GET(get('/api/billing/transactions', 'bad'))).status).toBe(401);
  });

  it('scopes the query to the caller and caps the page at 50', async () => {
    state.docs = [
      { type: 'consume', amount: -5, createdAt: { toDate: () => new Date('2026-12-15T10:00:00Z') } },
    ];
    const { GET } = await import('@/app/api/billing/transactions/route');
    const res = await GET(get('/api/billing/transactions?limit=999', 'good'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      transactions: { amount: number; description: string; createdAt: string }[];
    };
    expect(state.lastLimit).toBe(50);
    expect(state.wheres[0]).toEqual(['credit_transactions', 'userId', '==', 'user-1']);
    expect(body.transactions[0].description).toBe('استخدام 5 رصيد');
    expect(body.transactions[0].createdAt).toBe('2026-12-15T10:00:00.000Z');
  });

  it('labels a transaction from its type instead of showing the raw type', async () => {
    state.docs = [
      { type: 'topup', amount: 100, createdAt: null },
      { type: 'reset', amount: 0, createdAt: null },
      { type: 'mystery', amount: 1, createdAt: null },
    ];
    const { GET } = await import('@/app/api/billing/transactions/route');
    const body = (await (await GET(get('/api/billing/transactions', 'good'))).json()) as {
      transactions: { description: string }[];
    };
    expect(body.transactions.map((t) => t.description)).toEqual([
      'إضافة 100 رصيد',
      'تجديد يومي / شهري',
      'معاملة',
    ]);
  });

  it('answers an empty list rather than a failure when the read fails', async () => {
    state.failQuery = true;
    const { GET } = await import('@/app/api/billing/transactions/route');
    const res = await GET(get('/api/billing/transactions', 'good'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ transactions: [] });
  });
});

describe('GET /api/billing/usage/summary', () => {
  it('refuses a request with no token or a bad one', async () => {
    const { GET } = await import('@/app/api/billing/usage/summary/route');
    expect((await GET(get('/api/billing/usage/summary'))).status).toBe(401);
    expect((await GET(get('/api/billing/usage/summary', 'bad'))).status).toBe(401);
  });

  it('totals what the log says, per agent and per day', async () => {
    state.userCredits = 42;
    state.docs = [
      { agent: 'council', credits: 3, costUsd: 0.02, createdAt: '2026-12-15T09:00:00Z' },
      { agent: 'council', credits: 2, costUsd: 0.01, createdAt: '2026-12-15T11:00:00Z' },
      { credits: 1, costUsd: 0.005, createdAt: '2026-12-16T08:00:00Z' },
    ];
    const { GET } = await import('@/app/api/billing/usage/summary/route');
    const res = await GET(get('/api/billing/usage/summary', 'good'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.creditsUsed).toBe(6);
    expect(body.creditsRemaining).toBe(42);
    expect(body.requestsThisMonth).toBe(3);
    expect(body.estimatedCostUsd).toBeCloseTo(0.035, 6);
    expect(body.byAgent.map((a: any) => [a.agent, a.requests])).toEqual([
      ['council', 2],
      ['general', 1],
    ]);
    expect(body.daily.map((d: any) => d.date)).toEqual(['2026-12-15', '2026-12-16']);
    expect(body.daily[0]).toMatchObject({ requests: 2, credits: 5 });
  });

  it('answers zeros, not a failure, when the read fails', async () => {
    state.failQuery = true;
    const { GET } = await import('@/app/api/billing/usage/summary/route');
    const body = (await (await GET(get('/api/billing/usage/summary', 'good'))).json()) as any;
    expect(body.creditsUsed).toBe(0);
    expect(body.requestsThisMonth).toBe(0);
    expect(body.byAgent).toEqual([]);
  });
});

describe('GET /api/billing/usage/events', () => {
  it('refuses a request with no token or a bad one', async () => {
    const { GET } = await import('@/app/api/billing/usage/events/route');
    expect((await GET(get('/api/billing/usage/events'))).status).toBe(401);
    expect((await GET(get('/api/billing/usage/events', 'bad'))).status).toBe(401);
  });

  it('reads one extra row to decide whether there is a next page', async () => {
    state.docs = [
      { id: 'a', agent: 'council', createdAt: '2026-12-16T08:00:00Z' },
      { id: 'b', createdAt: '2026-12-16T07:00:00Z' },
      { id: 'c', createdAt: '2026-12-16T06:00:00Z' },
    ];
    const { GET } = await import('@/app/api/billing/usage/events/route');
    const res = await GET(get('/api/billing/usage/events?limit=2', 'good'));
    const body = (await res.json()) as any;
    expect(state.lastLimit).toBe(3);
    expect(body.events.map((e: any) => e.id)).toEqual(['a', 'b']);
    expect(body.events[1].agent).toBe('general');
    expect(body.nextCursor).toBe('2026-12-16T07:00:00Z');
  });

  it('starts after the cursor it was given and ends the list when nothing follows', async () => {
    state.docs = [{ id: 'c', createdAt: '2026-12-16T06:00:00Z' }];
    const { GET } = await import('@/app/api/billing/usage/events/route');
    const body = (await (
      await GET(get('/api/billing/usage/events?limit=2&cursor=2026-12-16T07:00:00Z', 'good'))
    ).json()) as any;
    expect(state.lastStartAfter).toBe('2026-12-16T07:00:00Z');
    expect(body.nextCursor).toBeNull();
    expect(body.events).toHaveLength(1);
  });

  it('answers an empty page rather than a failure when the read fails', async () => {
    state.failQuery = true;
    const { GET } = await import('@/app/api/billing/usage/events/route');
    const res = await GET(get('/api/billing/usage/events', 'good'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ events: [], nextCursor: null });
  });
});

describe('POST /api/billing/fawry/checkout', () => {
  const valid = {
    plan: 'pro',
    cycle: 'monthly',
    paymentMethod: 'PAYATFAWRY',
    customerMobile: '01012345678',
  };

  it('says so plainly when Fawry is not configured', async () => {
    state.fawryConfigured = false;
    const { POST } = await import('@/app/api/billing/fawry/checkout/route');
    const res = await POST(post(valid, 'good'));
    expect(res.status).toBe(503);
    expect(state.sets).toHaveLength(0);
  });

  it('refuses a request with no token or a bad one', async () => {
    const { POST } = await import('@/app/api/billing/fawry/checkout/route');
    expect((await POST(post(valid))).status).toBe(401);
    expect((await POST(post(valid, 'bad'))).status).toBe(401);
    expect(state.sets).toHaveLength(0);
  });

  it('refuses a body that is not JSON, a free plan, an unknown plan and a bad mobile', async () => {
    const { POST } = await import('@/app/api/billing/fawry/checkout/route');
    expect((await POST(post('{nope', 'good'))).status).toBe(400);
    expect((await POST(post({ ...valid, plan: 'free' }, 'good'))).status).toBe(400);
    expect((await POST(post({ ...valid, plan: 'enterprise' }, 'good'))).status).toBe(400);
    const badMobile = await POST(post({ ...valid, customerMobile: '12345' }, 'good'));
    expect(badMobile.status).toBe(400);
    expect(((await badMobile.json()) as { error: string }).error).toBe('invalid-mobile');
    expect(state.chargeArgs).toHaveLength(0);
    expect(state.sets).toHaveLength(0);
  });

  it('charges the server price for the cycle, not a price from the body', async () => {
    const { PLANS } = await import('@/src/lib/billing/plans');
    const expected = PLANS.pro.priceMonthlyEgp;
    const { POST } = await import('@/app/api/billing/fawry/checkout/route');
    const res = await POST(post({ ...valid, amount: 1 }, 'good'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.ok).toBe(true);
    // السعر من خريطة الخادم، لا من الجسم ولا من رقم مكتوب في الاختبار.
    expect(expected).toBeGreaterThan(1);
    expect(body.amount).toBe(expected);
    expect(state.chargeArgs[0]).toMatchObject({ amount: expected, customerMobile: '01012345678' });
    expect(body.instructionsAr).toContain('931000123');
  });

  it('records the order as pending before asking Fawry, so the webhook can verify intent', async () => {
    const { PLANS } = await import('@/src/lib/billing/plans');
    const { POST } = await import('@/app/api/billing/fawry/checkout/route');
    await POST(post(valid, 'good'));
    expect(state.sets).toHaveLength(1);
    expect(state.sets[0]).toMatchObject({
      userId: 'user-1',
      planId: 'pro',
      amountEgp: PLANS.pro.priceMonthlyEgp,
      status: 'pending',
    });
    expect(state.updates[0]).toMatchObject({ fawryReferenceNumber: '931000123' });
  });

  it('marks the order failed and says why when Fawry refuses', async () => {
    state.chargeOk = false;
    const { POST } = await import('@/app/api/billing/fawry/checkout/route');
    const res = await POST(post(valid, 'good'));
    expect(res.status).toBe(502);
    const body = (await res.json()) as any;
    expect(body.error).toBe('fawry-charge-failed');
    expect(state.updates[0]).toMatchObject({
      status: 'failed',
      failureReason: 'fawry declined the merchant',
    });
    expect(JSON.stringify(body)).not.toContain('931000123');
  });
});
