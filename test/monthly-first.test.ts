import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * الرصيد الشهري أولاً.
 *
 * ما ظهر على الإنتاج 2026-12-07: محادثة كاملة على خطة 100 شهرياً، والشاشة تقول
 * «الرصيد الشهري المتبقي 100» و«مستخدَم هذا الشهر 0». السبب أن `consumeCredits`
 * كان يستهلك الدلو اليومي أولاً، وحجمه يساوي الحد الشهري، فيتجدّد كل يوم ويعطي
 * مئة رسالة يومياً بينما الرقم الظاهر لا يتحرك.
 */
const state: any = { wallet: null as any, txs: [] as any[] };

vi.mock('@/src/lib/firebase-admin', () => {
  const docRef = () => ({
    get: async () => ({ exists: !!state.wallet, data: () => state.wallet }),
    set: async (patch: any) => { state.wallet = { ...(state.wallet ?? {}), ...patch }; },
    update: async (patch: any) => { state.wallet = { ...(state.wallet ?? {}), ...patch }; },
  });
  return {
    adminDb: {
      collection: () => ({ doc: docRef }),
      runTransaction: async (fn: any) =>
        fn({
          get: async () => ({ data: () => state.wallet }),
          update: (_r: any, patch: any) => { state.wallet = { ...(state.wallet ?? {}), ...patch }; },
          set: (_r: any, doc: any) => { state.txs.push(doc); },
        }),
    },
    adminAuth: {},
  };
});

vi.mock('@/src/lib/logger', () => {
  const stub: any = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
  stub.child = () => stub;
  return { logger: stub };
});

const RESET_AT = Date.parse('2027-01-05T09:55:00Z');

describe('the monthly balance is the one that gets spent', () => {
  beforeEach(() => {
    state.txs = [];
    state.wallet = {
      plan: 'free',
      dailyBalance: 100,
      dailyLimit: 100,
      dailyResetAt: { toMillis: () => Date.parse('2026-12-08T09:00:00Z') },
      monthlyBalance: 100,
      monthlyLimit: 100,
      monthlyResetAt: { toMillis: () => RESET_AT },
      rolledOverCredits: 0,
      lifetimeEarned: 200,
      lifetimeConsumed: 0,
      unlimited: false,
    };
  });

  it('one message takes one from the monthly balance the customer sees', async () => {
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const res = await new CreditManager('u1').consumeCredits(1, 'Supervisor', 'flash', 0);
    expect(res.success).toBe(true);
    expect(state.wallet.monthlyBalance).toBe(99);
    // الدلو اليومي لم يُمسّ: هو سقف، لا مصدر.
    expect(state.wallet.dailyBalance).toBe(100);
  });

  it('there is no second bucket left to charge into', () => {
    const source = readFileSync('src/lib/billing/credit-manager.ts', 'utf8');
    const body = source.slice(source.indexOf('async consumeCredits'), source.indexOf('async checkAndNotifyThreshold'));
    // الدلو اليومي أُزيل من مسار الخصم (قرار 2026-12-07): لا خصم من رصيد
    // لا يراه المستخدم، ولا سقف ثانٍ يُنفَّذ بجانب الشهري.
    expect(body).not.toContain('dailyBalance -');
    expect(body).not.toContain('dailyDecision');
    expect(body).not.toContain('enforceDaily');
    expect(body).not.toContain('daily_cap');
  });

  it('when the month runs out, the refusal names the wallet reset date', async () => {
    state.wallet.monthlyBalance = 0;
    state.wallet.dailyBalance = 100;
    state.wallet.rolledOverCredits = 0;
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const res = await new CreditManager('u1').consumeCredits(1, 'Supervisor', 'flash', 0);
    // الدلو اليومي المتبقي لا يُصرف: المئة التي رآها المستخدم هي المئة التي تُصرف.
    expect(res.success).toBe(false);
    expect(res.resetsAt).toBe('2027-01-05T09:55:00.000Z');
    expect(state.wallet.dailyBalance).toBe(100);
  });
});

describe('no route can bring a second bucket back', () => {
  const routes = [
    'app/api/chat/route.ts',
    'app/api/council/route.ts',
    'app/api/usage/turns/route.ts',
    'app/api/user/credits/route.ts',
  ];

  it('no route asks for a daily cap or refuses on one', () => {
    for (const p of routes) {
      const src = readFileSync(p, 'utf8');
      expect(src, p).not.toContain('enforceDaily');
      expect(src, p).not.toContain('daily_cap');
    }
  });

  it('the wallet library has no second bucket to spend', () => {
    const src = readFileSync('src/lib/billing/credit-manager.ts', 'utf8');
    const body = src.slice(src.indexOf('async consumeCredits'), src.indexOf('async checkAndNotifyThreshold'));
    // الحقول القديمة تبقى في الوثيقة كما هي، لكن لا كود يخصم منها.
    expect(body).not.toContain('workingWallet.dailyBalance -');
    expect(body).not.toContain('dailyBalance -');
  });
});
