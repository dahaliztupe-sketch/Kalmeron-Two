import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * مسار الدفع: الخطة من الجسم، والسعر من خريطة الخادم، والعميل من وثيقة المستخدم.
 * الاختبار يثبت الأربعة: من لا يملك رمزاً لا يصل، والخطة غير المعروفة خطأ،
 * والخطة بلا سعر منشور تُحوَّل للمبيعات بدل أن تُشترى بسعر مخترع، والعميل
 * يُقرأ من Firestore لا من الطلب.
 */
const state = vi.hoisted(() => ({
  customerId: null as string | null,
  createdCustomer: 0,
  sessions: [] as Record<string, unknown>[],
  setCalls: [] as Record<string, unknown>[],
  throwOnSession: false,
}));

vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: {
    verifyIdToken: async (t: string) => {
      if (t !== 'good') throw new Error('bad token');
      return { uid: 'user-1', email: 'user@example.com' };
    },
  },
  adminDb: {
    collection: () => ({
      doc: () => ({
        get: async () => ({ data: () => (state.customerId ? { stripeCustomerId: state.customerId } : {}) }),
        set: async (v: Record<string, unknown>) => {
          state.setCalls.push(v);
          state.customerId = String(v.stripeCustomerId);
        },
      }),
    }),
  },
}));

vi.mock('@/src/lib/security/rate-limit', () => ({
  rateLimit: () => ({ success: true, remaining: 5 }),
  rateLimitResponse: () => new Response('{}', { status: 429 }),
}));

vi.mock('stripe', () => {
  class Stripe {
    customers = {
      create: async () => {
        state.createdCustomer += 1;
        return { id: 'cus_new' };
      },
    };
    checkout = {
      sessions: {
        create: async (params: Record<string, unknown>) => {
          if (state.throwOnSession) throw new Error('stripe is down');
          state.sessions.push(params);
          return { id: 'cs_test_1', url: 'https://checkout.stripe.test/cs_test_1' };
        },
      },
    };
    constructor(_key: string) {}
  }
  return { default: Stripe };
});

function post(body: unknown, token?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request('http://localhost/api/billing/checkout', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }) as never;
}

beforeEach(async () => {
  state.customerId = null;
  state.createdCustomer = 0;
  state.sessions = [];
  state.setCalls = [];
  state.throwOnSession = false;
  process.env.STRIPE_PRICE_PRO_MONTHLY_USD = 'price_pro_month_usd';
  process.env.STRIPE_SECRET_KEY = 'sk_test';
  vi.resetModules();
});

describe('POST /api/billing/checkout', () => {
  it('refuses a request with no token', async () => {
    const { POST } = await import('@/app/api/billing/checkout/route');
    const res = await POST(post({ plan: 'pro' }));
    expect(res.status).toBe(401);
    expect(state.sessions).toHaveLength(0);
  });

  it('refuses an invalid JSON body', async () => {
    const { POST } = await import('@/app/api/billing/checkout/route');
    const res = await POST(post('{not json', 'good'));
    expect(res.status).toBe(400);
  });

  it('refuses the free plan and the enterprise plan', async () => {
    const { POST } = await import('@/app/api/billing/checkout/route');
    expect((await POST(post({ plan: 'free' }, 'good'))).status).toBe(400);
    expect((await POST(post({ plan: 'enterprise' }, 'good'))).status).toBe(400);
    expect(state.sessions).toHaveLength(0);
  });

  it('refuses a plan name that does not exist instead of treating it as unpriced', async () => {
    const { POST } = await import('@/app/api/billing/checkout/route');
    const res = await POST(post({ plan: 'garbage-plan' }, 'good'));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('invalid_plan');
    expect(state.sessions).toHaveLength(0);
  });

  it('sends a plan with no published price to sales, not to Stripe', async () => {
    delete process.env.STRIPE_PRICE_PRO_MONTHLY_USD;
    const { POST } = await import('@/app/api/billing/checkout/route');
    const res = await POST(post({ plan: 'pro' }, 'good'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { url: string | null; fallback: string };
    expect(body.url).toBeNull();
    expect(body.fallback).toBe('sales_contact');
    expect(state.sessions).toHaveLength(0);
  });

  it('opens a session with the server price and a customer taken from the user document', async () => {
    state.customerId = 'cus_existing';
    const { POST } = await import('@/app/api/billing/checkout/route');
    const res = await POST(post({ plan: 'pro', cycle: 'monthly', currency: 'usd' }, 'good'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { url: string };
    expect(body.url).toContain('checkout.stripe.test');
    expect(state.sessions[0]).toMatchObject({
      customer: 'cus_existing',
      line_items: [{ price: 'price_pro_month_usd', quantity: 1 }],
    });
    // The customer comes from the stored document, never from the request body.
    expect(state.createdCustomer).toBe(0);
  });

  it('creates and stores a customer when the user has none', async () => {
    const { POST } = await import('@/app/api/billing/checkout/route');
    await POST(post({ plan: 'pro' }, 'good'));
    expect(state.createdCustomer).toBe(1);
    expect(state.setCalls[0]).toMatchObject({ stripeCustomerId: 'cus_new' });
    expect(state.sessions[0]).toMatchObject({ customer: 'cus_new' });
  });

  it('answers a code, not the Stripe message, when Stripe fails', async () => {
    state.throwOnSession = true;
    const { POST } = await import('@/app/api/billing/checkout/route');
    const res = await POST(post({ plan: 'pro' }, 'good'));
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('checkout_failed');
    expect(JSON.stringify(body)).not.toContain('stripe is down');
  });
});
