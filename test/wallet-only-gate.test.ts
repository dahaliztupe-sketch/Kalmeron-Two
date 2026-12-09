import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * قرار صاحب المنتج 2026-12-07: المحفظة وحدها هي البوابة.
 *
 * كان هناك عدّاد أدوار ثانٍ يُصفَّر مع الشهر الميلادي بينما تُصفَّر المحفظة بعد
 * ثلاثين يوماً من إنشاء الحساب. من سجّل في 20 نوفمبر: في 1 ديسمبر يُصفَّر
 * العدّاد ولا تُصفَّر المحفظة، فإن استهلك 100 رسالة قبل 20 ديسمبر رُفض وهو يرى
 * 100 رصيد متاح، مع تاريخ تجدّد 1 يناير. رقمان لشيء واحد وتقويمان مختلفان.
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

const RESET_AT = Date.parse('2026-12-20T00:00:00Z');

describe('the wallet is the only gate', () => {
  beforeEach(() => {
    state.txs = [];
    state.wallet = {
      plan: 'free',
      dailyBalance: 0,
      dailyLimit: 100,
      dailyResetAt: { toMillis: () => RESET_AT },
      monthlyBalance: 0,
      monthlyLimit: 100,
      monthlyResetAt: { toMillis: () => RESET_AT },
      rolledOverCredits: 0,
      lifetimeEarned: 100,
      lifetimeConsumed: 100,
      unlimited: false,
    };
  });

  it('refuses on the wallet, and names the wallet’s own reset date', async () => {
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const res = await new CreditManager('u1').consumeCredits(1, 'Supervisor', 'flash', 0);
    expect(res.success).toBe(false);
    expect(res.resetsAt).toBe('2026-12-20T00:00:00.000Z');
    // لا 1 يناير: التقويم الميلادي لم يعد له رأي في متى يعود الرصيد.
    expect(res.resetsAt).not.toBe('2027-01-01T00:00:00.000Z');
  });

  it('charges when the wallet has a credit, whoever signed up when', async () => {
    state.wallet.monthlyBalance = 1;
    state.wallet.dailyBalance = 100;
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const res = await new CreditManager('u1').consumeCredits(1, 'Supervisor', 'flash', 0);
    expect(res.success).toBe(true);
    // الخصم من الرصيد الشهري، وهو الرقم الظاهر. الدلو اليومي لا يُمسّ.
    expect(state.wallet.monthlyBalance).toBe(0);
    expect(state.wallet.dailyBalance).toBe(100);
  });

  it('has no code path left in the chat route that refuses on a turn budget', () => {
    const route = readFileSync('app/api/chat/route.ts', 'utf8');
    expect(route).not.toContain('reserveTurns');
    expect(route).not.toContain('releaseTurns');
    expect(route).not.toContain('turn_budget_exhausted');
    expect(route).toContain('creditRefusalBody(');
  });
});

describe('no second gate anywhere in the app routes', () => {
  const read = (p: string) => readFileSync(p, 'utf8');

  it('the council route charges the wallet, not a turn counter', () => {
    const route = read('app/api/council/route.ts');
    expect(route).not.toContain('reserveTurns');
    expect(route).not.toContain('releaseTurns');
    expect(route).not.toContain('turn_budget_exhausted');
    expect(route).toContain('creditRefusalBody(');
    expect(route).toContain('refundCredits');
  });

  it('the turns endpoint reports the wallet balance, not the counter', () => {
    const route = read('app/api/usage/turns/route.ts');
    expect(route).not.toContain('readTurnBalance');
    expect(route).toContain('monthlyResetAt');
  });

  it('the credits endpoint shows the wallet number the enforcer uses', () => {
    const route = read('app/api/user/credits/route.ts');
    expect(route).not.toContain('readTurnBalance');
    expect(route).toContain('balanceView(userPlanId, null, w)');
  });

  it('a stored wallet above the plan limit is displayed clamped, not inflated', async () => {
    const { balanceView } = await import('@/src/lib/billing/balance-view');
    const view = balanceView('free', null, { monthlyBalance: 250, monthlyLimit: 100, rolledOverCredits: 40 });
    // الحد المعروض من الإعداد، والرصيد مقصوص عنده: لا 290 رصيداً في خطة 100.
    expect(view.monthlyLimit).toBe(100);
    expect(view.monthlyBalance).toBe(100);
    expect(view.rolledOverCredits).toBe(40);
    expect(view.source).toBe('wallet');
  });
});
