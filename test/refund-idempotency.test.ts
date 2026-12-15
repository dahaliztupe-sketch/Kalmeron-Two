import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * الردّ الواحد واحد، مهما بلغ عدد المسارات التي تحاوله.
 *
 * نفس الدور يمكن أن يرده ثلاثة أشياء في الوقت نفسه: تسوية الطلب، والمُكنسة بعد
 * مهلة، وزر الإيقاف. بلا معرّف مشتق من هوية الدور، كل واحد منها يكتب صفّ ردّ
 * عشوائياً ويزيد الرصيد مرة أخرى. هنا يُكتب صفّ واحد، والثاني يقرأه ولا يحرّك.
 */
const store: Record<string, any> = {};

vi.mock('@/src/lib/firebase-admin', () => {
  const ref = (id: string) => ({
    id,
    get: async () => ({ exists: id in store, data: () => store[id] }),
    set: async (value: any) => {
      store[id] = value;
    },
    update: async (value: any) => {
      store[id] = { ...(store[id] ?? {}), ...value };
    },
  });
  return {
    adminDb: {
      collection: () => ({ doc: (id?: string) => ref(id ?? `random-${Math.random().toString(36).slice(2)}`) }),
      runTransaction: async (fn: any) =>
        fn({
          get: async (r: any) => r.get(),
          set: (r: any, value: any) => {
            store[r.id] = value;
          },
          update: (r: any, value: any) => {
            store[r.id] = { ...(store[r.id] ?? {}), ...value };
          },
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

const RESET_AT = Date.parse('2027-01-05T00:00:00Z');

describe('ردّ واحد لنفس الدور', () => {
  beforeEach(() => {
    for (const key of Object.keys(store)) delete store[key];
    store.u1 = {
      plan: 'free',
      dailyBalance: 100,
      dailyLimit: 100,
      dailyResetAt: { toMillis: () => RESET_AT },
      monthlyBalance: 50,
      monthlyLimit: 100,
      monthlyResetAt: { toMillis: () => RESET_AT },
      rolledOverCredits: 0,
      lifetimeEarned: 100,
      lifetimeConsumed: 50,
      unlimited: false,
    };
  });

  it('يردّ مرة واحدة ويعلن الثانية', async () => {
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const mgr = new CreditManager('u1');
    const charged = { daily: 0, monthly: 1, rollover: 0, unlimited: false };

    const first = await mgr.refundCredits(charged, 'client_abort', 'turn-abc');
    expect(first.outcome).toBe('moved');
    expect(store.u1.monthlyBalance).toBe(51);

    const second = await mgr.refundCredits(charged, 'sweeper_timeout', 'turn-abc');
    expect(second.outcome).toBe('already_refunded');
    expect(second.moved.amount).toBe(1);
    expect(store.u1.monthlyBalance).toBe(51);

    const refundRows = Object.values(store).filter((doc: any) => doc?.type === 'refund');
    expect(refundRows).toHaveLength(1);
  });

  it('دور آخر يُردّ باستقلال', async () => {
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const mgr = new CreditManager('u1');
    const charged = { daily: 0, monthly: 1, rollover: 0, unlimited: false };
    await mgr.refundCredits(charged, 'client_abort', 'turn-one');
    const other = await mgr.refundCredits(charged, 'client_abort', 'turn-two');
    expect(other.outcome).toBe('moved');
    expect(store.u1.monthlyBalance).toBe(52);
  });

  it('بلا معرّف دور يبقى السلوك القديم: صفّ لكل نداء', async () => {
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const mgr = new CreditManager('u1');
    const charged = { daily: 0, monthly: 1, rollover: 0, unlimited: false };
    await mgr.refundCredits(charged, 'legacy');
    const again = await mgr.refundCredits(charged, 'legacy');
    expect(again.outcome).toBe('moved');
    expect(store.u1.monthlyBalance).toBe(52);
  });
});

describe('خصم واحد لنفس الدور', () => {
  beforeEach(() => {
    for (const key of Object.keys(store)) delete store[key];
    store.u1 = {
      plan: 'free',
      dailyBalance: 100,
      dailyLimit: 100,
      dailyResetAt: { toMillis: () => RESET_AT },
      monthlyBalance: 50,
      monthlyLimit: 100,
      monthlyResetAt: { toMillis: () => RESET_AT },
      rolledOverCredits: 0,
      lifetimeEarned: 100,
      lifetimeConsumed: 50,
      unlimited: false,
    };
  });

  it('إعادة الطلب نفسه لا تخصم مرتين', async () => {
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const mgr = new CreditManager('u1');
    const first = await mgr.consumeCredits(1, 'Supervisor', 'flash', 0, 'free', 'turn-xyz');
    expect(first.success).toBe(true);
    expect(first.duplicate).toBeUndefined();
    expect(store.u1.monthlyBalance).toBe(49);

    const second = await mgr.consumeCredits(1, 'Supervisor', 'flash', 0, 'free', 'turn-xyz');
    expect(second.success).toBe(true);
    expect(second.duplicate).toBe(true);
    expect(second.charged?.monthly).toBe(1);
    expect(store.u1.monthlyBalance).toBe(49);

    const rows = Object.values(store).filter((doc: any) => doc?.type === 'consume');
    expect(rows).toHaveLength(1);
  });
});
