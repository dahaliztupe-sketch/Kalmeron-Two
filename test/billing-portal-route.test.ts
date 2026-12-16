import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * بوابة الفواتير: العميل يُقرأ من وثيقة المستخدم لا من الطلب، وفشل Stripe
 * كان يطلع كـ500 افتراضي بلا سطر في السجل.
 */
const state = vi.hoisted(() => ({
  customerId: null as string | null,
  throwOnPortal: false,
  created: [] as Record<string, unknown>[],
}));

vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: {
    verifyIdToken: async (t: string) => {
      if (t !== 'good') throw new Error('bad token');
      return { uid: 'user-1' };
    },
  },
  adminDb: {
    collection: () => ({
      doc: () => ({ get: async () => ({ data: () => (state.customerId ? { stripeCustomerId: state.customerId } : {}) }) }),
    }),
  },
}));

vi.mock('@/src/lib/security/rate-limit', () => ({
  rateLimit: () => ({ success: true, remaining: 5 }),
  rateLimitResponse: () => new Response('{}', { status: 429 }),
}));

vi.mock('@/src/lib/logger', () => {
  const stub: any = { info: () => {}, warn: () => {}, error: vi.fn(), debug: () => {} };
  stub.child = () => stub;
  return { logger: stub };
});

vi.mock('stripe', () => {
  class Stripe {
    billingPortal = {
      sessions: {
        create: async (params: Record<string, unknown>) => {
          if (state.throwOnPortal) throw new Error('portal: no such customer cus_x for account acct_123');
          state.created.push(params);
          return { url: 'https://billing.stripe.test/session' };
        },
      },
    };
    constructor(_k: string) {}
  }
  return { default: Stripe };
});

function post(token?: string) {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request('http://localhost/api/billing/portal', { method: 'POST', headers }) as never;
}

beforeEach(() => {
  state.customerId = null;
  state.throwOnPortal = false;
  state.created = [];
  process.env.STRIPE_SECRET_KEY = 'sk_test';
  vi.resetModules();
});

describe('POST /api/billing/portal', () => {
  it('refuses a request with no token', async () => {
    const { POST } = await import('@/app/api/billing/portal/route');
    expect((await POST(post())).status).toBe(401);
  });

  it('answers 404 when the account has no Stripe customer', async () => {
    const { POST } = await import('@/app/api/billing/portal/route');
    const res = await POST(post('good'));
    expect(res.status).toBe(404);
    expect(state.created).toHaveLength(0);
  });

  it('opens a portal session for the customer stored on the user document', async () => {
    state.customerId = 'cus_stored';
    const { POST } = await import('@/app/api/billing/portal/route');
    const res = await POST(post('good'));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { url: string }).url).toContain('billing.stripe.test');
    expect(state.created[0]).toMatchObject({ customer: 'cus_stored' });
  });

  it('answers a code and logs the reason when Stripe fails', async () => {
    state.customerId = 'cus_stored';
    state.throwOnPortal = true;
    const { POST } = await import('@/app/api/billing/portal/route');
    const res = await POST(post('good'));
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('internal_error');
    expect(JSON.stringify(body)).not.toContain('cus_x');
  });

  it('answers 503 when Stripe is not configured', async () => {
    delete process.env.STRIPE_SECRET_KEY;
    const { POST } = await import('@/app/api/billing/portal/route');
    expect((await POST(post('good'))).status).toBe(503);
  });
});
