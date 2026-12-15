import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * نداءان لنفس الطلب لا يمنحان الخطة مرتين.
 *
 * المطالبة بالطلب (قراءة الحالة ثم كتابة `paid`) كانت خارج معاملة: نداءان
 * متزامنان يقرآن `status !== 'paid'` معاً فيمرّان معاً. هذا الاختبار يجعل
 * الكتابة خارج المعاملة عاجزة عن نقل الحالة - كما هي في Firestore حين تُكتب
 * دفعة بعد قراءة قديمة - فلو عاد الكود إلى القراءة/الكتابة المنفصلتين يسقط.
 */
const db = vi.hoisted(() => ({
  orders: {} as Record<string, any>,
  grants: 0,
  rewards: 0,
  txWrites: [] as string[],
}));

vi.mock('@/src/lib/firebase-admin', () => {
  const orderRef = (id: string) => ({
    id,
    get: async () => ({ exists: !!db.orders[id], data: () => db.orders[id] }),
    // كتابة خارج معاملة لا تنقل الحالة إلى `paid` في هذا النموذج.
    update: async (patch: any) => {
      if (patch.status === 'paid') return;
      db.orders[id] = { ...(db.orders[id] ?? {}), ...patch };
    },
    set: async (patch: any) => {
      db.orders[id] = { ...(db.orders[id] ?? {}), ...patch };
    },
  });
  return {
    adminDb: {
      collection: (name: string) => ({
        doc: (id: string) => {
          if (name === 'fawry_orders') return orderRef(id);
          return { id, get: async () => ({ exists: false }), set: async () => {}, update: async () => {} };
        },
      }),
      runTransaction: async (fn: any) =>
        fn({
          get: async (ref: any) => ref.get(),
          set: (ref: any, v: any) => {
            db.orders[ref.id] = { ...(db.orders[ref.id] ?? {}), ...v };
          },
          update: (ref: any, v: any) => {
            // داخل المعاملة الكتابة تنفّذ: هذا هو الفرق الذي يقيسه الاختبار.
            db.txWrites.push(`${ref.id}:${v.status ?? 'update'}`);
            db.orders[ref.id] = { ...(db.orders[ref.id] ?? {}), ...v };
          },
        }),
      batch: () => ({
        set: () => {},
        update: () => {},
        delete: () => {},
        commit: async () => {},
      }),
    },
    adminAuth: {},
  };
});

vi.mock('@/src/lib/billing/apply-plan', () => ({
  applyPlanToUser: async () => {
    db.grants += 1;
  },
}));
vi.mock('@/src/lib/referrals/manager', () => ({
  rewardReferrerOnUpgrade: async () => {
    db.rewards += 1;
  },
}));
vi.mock('@/src/lib/notifications/email', () => ({
  sendSubscriptionConfirmation: async () => {},
}));
vi.mock('@/src/lib/billing/fawry/client', async () => {
  const actual = await vi.importActual<any>('@/src/lib/billing/fawry/client');
  return {
    ...actual,
    fawryConfigProblem: () => null,
    isFawryConfigured: () => true,
    signatureMatches: () => true,
    getFawryConfig: () => ({ merchantCode: 'm', secureKey: 'k', baseUrl: 'https://x' }),
  };
});
vi.mock('@/src/lib/logger', () => {
  const stub: any = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
  stub.child = () => stub;
  return { logger: stub };
});

const body = () => ({
  fawryRefNumber: 'REF1',
  merchantRefNumber: 'MR1',
  paymentAmount: 199,
  orderAmount: 199,
  orderStatus: 'PAID',
  paymentMethod: 'PAYATFAWRY',
  paymentRefrenceNumber: 'PR1',
  messageSignature: 'sig',
});

function req() {
  // المسار يقرأ `nextUrl` للحارس، فالنموذج يجب أن يكون طلب Next لا Request عادياً.
  return new NextRequest('http://x/api/billing/fawry/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body()),
  });
}

beforeEach(() => {
  db.orders = {
    MR1: { userId: 'u1', planId: 'pro', cycle: 'monthly', amountEgp: 199, status: 'new', userEmail: null },
  };
  db.grants = 0;
  db.rewards = 0;
  db.txWrites = [];
  process.env.FAWRY_MERCHANT_CODE = 'm';
  process.env.FAWRY_SECURITY_KEY = 'k';
  process.env.FAWRY_BASE_URL = 'https://www.atfawry.com';
});

describe('fawry webhook claim', () => {
  it('refuses a callback that reports a smaller amount paid', async () => {
    const { POST } = await import('@/app/api/billing/fawry/webhook/route');
    const underpaid = { ...body(), paymentAmount: 1 };
    const req = new NextRequest('http://x/api/billing/fawry/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(underpaid),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(db.grants).toBe(0);
    expect(db.orders.MR1.status).toBe('amount_mismatch');
  });

  it('grants the plan once when the same callback arrives twice', async () => {
    const { POST } = await import('@/app/api/billing/fawry/webhook/route');
    const first = await POST(req());
    const second = await POST(req());
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(db.grants).toBe(1);
    expect(db.rewards).toBe(1);
    expect(db.orders.MR1.status).toBe('paid');
  });
});
