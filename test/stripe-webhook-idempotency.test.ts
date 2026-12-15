import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * A paid Stripe event must not be lost by its own idempotency guard.
 *
 * The handler used to write the dedupe marker and only then do the work. A
 * handler failure returned 500, Stripe retried, and the retry found the marker
 * and answered `dedup` - so the customer's plan was never applied while the
 * money had already been taken. These tests hold the marker to being a claim:
 * written before the work, released when the work fails, marked done when it
 * succeeds, and taken over when a claim goes stale.
 */

const state = vi.hoisted(() => ({
  docs: new Map<string, Record<string, unknown>>(),
  applied: [] as Array<{ uid: string; plan: string }>,
  event: {} as Record<string, unknown>,
  applyThrows: false,
  warnings: [] as unknown[],
  // خريطة أسعار وهمية: السعر ← خطة، وهل الخريطة مضبوطة أصلاً.
  priceMap: {} as Record<string, { planId: string; cycle: 'monthly' | 'annual' }>,
  priceMapConfigured: false,
}));

vi.mock('stripe', () => {
  class FakeStripe {
    webhooks = {
      constructEvent: (body: string, sig: string) => {
        if (sig !== 'good') throw new Error('No signatures found matching the expected signature');
        return JSON.parse(body) as Record<string, unknown>;
      },
    };
    constructor(_key: string, _opts?: unknown) {}
  }
  return { default: FakeStripe };
});

vi.mock('@/src/lib/logger', () => {
  const stub = {
    info: () => {},
    warn: (payload: unknown) => state.warnings.push(payload),
    error: () => {},
    debug: () => {},
  };
  return { logger: stub, createRequestLogger: () => stub };
});

vi.mock('@/src/lib/firebase-admin', () => ({
  adminDb: {
    collection: (name: string) => ({
      doc: (id: string) => {
        const key = `${name}/${id}`;
        return {
          get: async () => ({
            exists: state.docs.has(key),
            data: () => state.docs.get(key),
          }),
          set: async (data: Record<string, unknown>, opts?: { merge?: boolean }) => {
            const prev = opts?.merge ? (state.docs.get(key) ?? {}) : {};
            state.docs.set(key, { ...prev, ...data });
          },
          delete: async () => {
            state.docs.delete(key);
          },
          update: async (data: Record<string, unknown>) => {
            state.docs.set(key, { ...(state.docs.get(key) ?? {}), ...data });
          },
        };
      },
      where: () => ({
        limit: () => ({
          get: async () => ({ empty: true, docs: [] }),
        }),
      }),
    }),
    // الحجز صار داخل معاملة: هذا النموذج ينفّذها على الحالة نفسها، وهو ما يكفي
    // لتثبيت أن الحجز يُكتب ويُقرأ في نفس الخطوة.
    runTransaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        get: async (ref: { get: () => Promise<{ exists: boolean; data: () => unknown }> }) => ref.get(),
        set: (ref: { set: (d: Record<string, unknown>, o?: { merge?: boolean }) => Promise<void> }, data: Record<string, unknown>, opts?: { merge?: boolean }) =>
          ref.set(data, opts),
        update: (ref: { update: (d: Record<string, unknown>) => Promise<void> }, data: Record<string, unknown>) =>
          ref.update(data),
      }),
  },
  adminAuth: { getUser: async () => ({ email: 'buyer@example.com' }) },
}));

vi.mock('@/src/lib/billing/apply-plan', () => ({
  applyPlanToUser: async (uid: string, plan: string) => {
    if (state.applyThrows) throw new Error('firestore unavailable');
    state.applied.push({ uid, plan });
  },
}));

vi.mock('@/src/lib/billing/plans', () => ({
  getPlan: (id: string) => ({ id, nameAr: `خطة ${id}` }),
  planFromStripePriceId: (priceId: string) => state.priceMap[priceId] ?? null,
  hasStripePriceMap: () => state.priceMapConfigured,
}));

vi.mock('@/src/lib/notifications/email', () => ({
  sendSubscriptionConfirmation: async () => {},
  sendAnnualRenewalConfirmation: async () => {},
}));

vi.mock('@/src/lib/referrals/manager', () => ({
  rewardReferrerOnUpgrade: async () => {},
}));

vi.mock('@/src/lib/security/rate-limit', () => ({
  rateLimit: () => ({ success: true }),
  rateLimitResponse: () => new Response('limited', { status: 429 }),
}));

function checkoutEvent(id: string): Record<string, unknown> {
  return {
    id,
    type: 'checkout.session.completed',
    data: {
      object: {
        metadata: { firebaseUid: 'uid-buyer', planId: 'pro', cycle: 'monthly' },
        amount_total: 1900,
        currency: 'usd',
        // الجلسة اكتملت والمال وصل: هذا ما يسمح بالمنح.
        payment_status: 'paid',
      },
    },
  };
}

async function post(body: unknown, sig = 'good') {
  vi.resetModules();
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_fake');
  vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_fake');
  const { POST } = await import('@/app/api/webhooks/stripe/route');
  const req = new NextRequest('http://localhost/api/webhooks/stripe', {
    method: 'POST',
    headers: { 'stripe-signature': sig, 'x-forwarded-for': '203.0.113.20' },
    body: JSON.stringify(body),
  });
  return POST(req);
}

beforeEach(() => {
  state.docs.clear();
  state.applied = [];
  state.applyThrows = false;
  state.warnings = [];
});

describe('stripe webhook idempotency', () => {
  it('applies the plan and marks the event done', async () => {
    const res = await post(checkoutEvent('evt_1'));
    expect(res.status).toBe(200);
    expect(state.applied).toEqual([{ uid: 'uid-buyer', plan: 'pro' }]);
    expect(state.docs.get('stripe_events/evt_1')).toMatchObject({ status: 'done' });
  });

  it('answers a duplicate delivery without applying anything twice', async () => {
    await post(checkoutEvent('evt_2'));
    state.applied = [];
    const res = await post(checkoutEvent('evt_2'));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, dedup: true });
    expect(state.applied).toEqual([]);
  });

  it('releases the claim when the handler fails, so the retry can work', async () => {
    state.applyThrows = true;
    const res = await post(checkoutEvent('evt_3'));
    expect(res.status).toBe(500);
    // The claim is gone: a retry is not answered "dedup" for an event that
    // never reached the customer.
    expect(state.docs.has('stripe_events/evt_3')).toBe(false);

    state.applyThrows = false;
    const retry = await post(checkoutEvent('evt_3'));
    expect(retry.status).toBe(200);
    expect(state.applied).toEqual([{ uid: 'uid-buyer', plan: 'pro' }]);
  });

  it('takes over a claim that died mid-event', async () => {
    state.docs.set('stripe_events/evt_4', {
      type: 'checkout.session.completed',
      status: 'processing',
      createdAt: Date.now() - 11 * 60_000,
    });
    const res = await post(checkoutEvent('evt_4'));
    expect(res.status).toBe(200);
    expect(state.applied).toEqual([{ uid: 'uid-buyer', plan: 'pro' }]);
    expect(state.warnings.some((w) => String(JSON.stringify(w)).includes('stripe_webhook_stale_claim'))).toBe(true);
  });

  it('does not reprocess a claim another delivery is still holding', async () => {
    state.docs.set('stripe_events/evt_5', {
      type: 'checkout.session.completed',
      status: 'processing',
      createdAt: Date.now() - 5_000,
    });
    const res = await post(checkoutEvent('evt_5'));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ dedup: true });
    expect(state.applied).toEqual([]);
  });

  it('treats a marker written before this change as processed', async () => {
    // Legacy rows carry no `status`; presence always meant "done". Reprocessing
    // them would re-send confirmation mail for events delivered months ago.
    state.docs.set('stripe_events/evt_6', { type: 'checkout.session.completed', createdAt: Date.now() - 90 * 24 * 3600_000 });
    const res = await post(checkoutEvent('evt_6'));
    expect(await res.json()).toMatchObject({ dedup: true });
    expect(state.applied).toEqual([]);
  });

  it('rejects a bad signature before touching any state', async () => {
    const res = await post(checkoutEvent('evt_7'), 'bad');
    expect(res.status).toBe(400);
    expect(state.docs.has('stripe_events/evt_7')).toBe(false);
    expect(state.applied).toEqual([]);
  });
});

/**
 * الاسترداد والاعتراض: تسجيل وتحويل للمراجعة، بلا تخفيض تلقائي.
 *
 * إزالة صلاحية تلقائية على اعتراض قد تضر عميلاً حقيقياً. فالحادثة تُكتب في
 * `admin_review`، والدفعة تُعلَّم معكوسة على وثيقة المستخدم، وخطته لا تتغيّر.
 */
describe('refund and dispute handling', () => {
  it('flags the payment for review and leaves the plan alone', async () => {
    state.applied = [];
    state.docs.clear();
    const res = await post({
      id: 'evt_refund_1',
      type: 'charge.refunded',
      data: { object: { id: 'ch_1', payment_intent: 'pi_1', amount: 1900, currency: 'usd', customer: 'cus_1' } },
    });
    expect(res.status).toBe(200);
    expect(state.applied).toHaveLength(0);
    const review = state.docs.get('admin_review/charge_refunded_evt_refund_1');
    expect(review?.policy).toBe('no_automatic_downgrade');
    expect(review?.status).toBe('open');
  });
});

/**
 * الخطة تأتي من سعر Stripe لا من المتاديتا.
 *
 * المتاديتا يكتبها من ينشئ الجلسة، فلا تصلح مرجعاً لسعر؛ ومن يدفع 1 دولار
 * ويكتب `planId: 'enterprise'` كان يحصل عليها. السعر يُقرأ من عناصر الجلسة،
 * وإن غاب السعر مع وجود خريطة أسعار على الخادم فلا يُمنح شيء.
 */
describe('checkout plan resolution', () => {
  it('grants nothing when the price is not in the server map', async () => {
    state.priceMapConfigured = true;
    state.applied = [];
    state.docs.clear();
    const event = checkoutEvent('evt_unknown_price');
    (event.data as any).object.line_items = { data: [{ price: { id: 'price_not_ours' } }] };
    const res = await post(event);
    expect(res.status).toBe(200);
    expect(state.applied).toHaveLength(0);
  });

  it('grants the plan the price belongs to, not the one in metadata', async () => {
    state.priceMapConfigured = true;
    state.priceMap = { price_starter_monthly: { planId: 'starter', cycle: 'monthly' } };
    state.applied = [];
    state.docs.clear();
    const event = checkoutEvent('evt_price_mapped');
    (event.data as any).object.line_items = { data: [{ price: { id: 'price_starter_monthly' } }] };
    const res = await post(event);
    expect(res.status).toBe(200);
    expect(state.applied).toEqual([{ uid: 'uid-buyer', plan: 'starter' }]);
  });
});
