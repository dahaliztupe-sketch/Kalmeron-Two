import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { PlanId } from '@/src/lib/billing/plans';

/**
 * جدول توصيف لـ`consumeCredits` قبل تبديل توزيعه على الدلاء بقاعدة `splitCharge`.
 *
 * القيم المتوقعة مكتوبة هنا بالأرقام. الغرض تثبيت المخرج الحالي: المبلغ الذي
 * يُخصم من كل دلو، وما يُكتب في الوثيقة، ورسالة الرفض. التبديل يجب أن يمرّ على
 * كل صفّ بلا تغيير؛ ولو تحرّك صفّ واحد فهو سبب للتوقّف لا لإعادة ضبط الرقم.
 *
 * الصفوف تغطي مسار الإلغاء كما يقرأه المنادي: خصم كامل، تفريغ الشهري بالضبط،
 * رفض برصيد صفر، خطة غير محدودة، محفظة على خطة قديمة (تخفيض)، إنفاق من
 * الترحيل وحده، الشهري ثم الترحيل، رفض بعد استنفاد الدلاء، مبلغ كسري، وثيقة
 * بلا `plan` مخزَّن، وترحيل سالب.
 */
const state: any = { wallet: null as any, tx: [] as any[], writes: [] as any[] };

vi.mock('@/src/lib/firebase-admin', () => {
  const docRef = () => ({
    get: async () => ({ exists: !!state.wallet, data: () => state.wallet }),
    set: async (patch: any) => {
      state.wallet = { ...(state.wallet ?? {}), ...patch };
      state.writes.push(patch);
    },
    update: async (patch: any) => {
      state.wallet = { ...(state.wallet ?? {}), ...patch };
      state.writes.push(patch);
    },
  });
  return {
    adminDb: {
      collection: () => ({ doc: docRef }),
      runTransaction: async (fn: any) =>
        fn({
          get: async () => ({ data: () => state.wallet }),
          update: (_ref: any, patch: any) => {
            state.wallet = { ...(state.wallet ?? {}), ...patch };
            state.writes.push(patch);
          },
          set: (_ref: any, doc: any) => { state.tx.push(doc); },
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

const baseWallet = {
  plan: 'free',
  dailyBalance: 100,
  dailyLimit: 100,
  monthlyBalance: 100,
  monthlyLimit: 100,
  rolledOverCredits: 0,
  lifetimeEarned: 100,
  lifetimeConsumed: 0,
  unlimited: false,
};

interface Row {
  label: string;
  wallet: any;
  amount: number;
  planIdHint: PlanId;
  expect: {
    success: boolean;
    charged?: { daily: number; monthly: number; rollover: number; unlimited: boolean };
    monthlyBalance?: number;
    rolledOverCredits?: number;
    lifetimeConsumed?: number;
    plan?: string;
    messageHas?: string[];
    wroteNothing?: boolean;
  };
}

const rows: Row[] = [
  {
    label: 'A. خصم واحد من الشهري',
    wallet: { ...baseWallet },
    amount: 1,
    planIdHint: 'free',
    expect: {
      success: true,
      charged: { daily: 0, monthly: 1, rollover: 0, unlimited: false },
      monthlyBalance: 99,
      rolledOverCredits: 0,
      lifetimeConsumed: 1,
    },
  },
  {
    label: 'B. خصم يفرّغ الشهري بالضبط',
    wallet: { ...baseWallet, monthlyBalance: 1 },
    amount: 1,
    planIdHint: 'free',
    expect: { success: true, charged: { daily: 0, monthly: 1, rollover: 0, unlimited: false }, monthlyBalance: 0, lifetimeConsumed: 1 },
  },
  {
    label: 'C. رفض برصيد صفر',
    wallet: { ...baseWallet, monthlyBalance: 0, rolledOverCredits: 0 },
    amount: 1,
    planIdHint: 'free',
    expect: { success: false, messageHas: ['1', '0'], wroteNothing: true },
  },
  {
    label: 'D. خطة غير محدودة',
    wallet: { ...baseWallet, plan: 'enterprise', unlimited: true, monthlyBalance: 0, dailyBalance: 0, lifetimeConsumed: 5 },
    amount: 3,
    planIdHint: 'enterprise',
    expect: {
      success: true,
      charged: { daily: 0, monthly: 0, rollover: 0, unlimited: true },
      monthlyBalance: 0,
      rolledOverCredits: 0,
      lifetimeConsumed: 8,
      plan: 'enterprise',
    },
  },
  {
    label: 'E. تخفيض: محفظة founder فيها 5,000 والخطة المقروءة free',
    wallet: { ...baseWallet, plan: 'founder', monthlyBalance: 5000, monthlyLimit: 1235, dailyLimit: 1235, dailyBalance: 1235 },
    amount: 5,
    planIdHint: 'free',
    expect: {
      success: true,
      charged: { daily: 0, monthly: 5, rollover: 0, unlimited: false },
      monthlyBalance: 95,
      rolledOverCredits: 4900,
      lifetimeConsumed: 5,
      plan: 'free',
    },
  },
  {
    label: 'F. إنفاق من الترحيل وحده',
    wallet: { ...baseWallet, monthlyBalance: 0, rolledOverCredits: 40 },
    amount: 10,
    planIdHint: 'free',
    expect: {
      success: true,
      charged: { daily: 0, monthly: 0, rollover: 10, unlimited: false },
      monthlyBalance: 0,
      rolledOverCredits: 30,
      lifetimeConsumed: 10,
    },
  },
  {
    label: 'G. الشهري ثم الترحيل (3 + 5 مقابل 4)',
    wallet: { ...baseWallet, monthlyBalance: 3, rolledOverCredits: 5 },
    amount: 4,
    planIdHint: 'free',
    expect: {
      success: true,
      charged: { daily: 0, monthly: 3, rollover: 1, unlimited: false },
      monthlyBalance: 0,
      rolledOverCredits: 4,
      lifetimeConsumed: 4,
    },
  },
  {
    label: 'H. رفض بعد استنفاد الدلاء (2 + 3 مقابل 10)',
    wallet: { ...baseWallet, monthlyBalance: 2, rolledOverCredits: 3 },
    amount: 10,
    planIdHint: 'free',
    expect: { success: false, messageHas: ['10', '5'], wroteNothing: true },
  },
  {
    label: 'I. مبلغ كسري',
    wallet: { ...baseWallet },
    amount: 0.5,
    planIdHint: 'free',
    expect: {
      success: true,
      charged: { daily: 0, monthly: 0.5, rollover: 0, unlimited: false },
      monthlyBalance: 99.5,
      lifetimeConsumed: 0.5,
    },
  },
  {
    label: 'J. وثيقة بلا plan مخزَّن: تُقرأ الخطة ولا يُعاد ملء الرصيد',
    wallet: { dailyBalance: 100, dailyLimit: 100, monthlyBalance: 50, monthlyLimit: 100, rolledOverCredits: 0, lifetimeConsumed: 0, unlimited: false },
    amount: 5,
    planIdHint: 'free',
    expect: {
      success: true,
      charged: { daily: 0, monthly: 5, rollover: 0, unlimited: false },
      monthlyBalance: 45,
      lifetimeConsumed: 5,
      plan: 'free',
    },
  },
  {
    label: 'K. ترحيل سالب لا يزيد الطلب',
    wallet: { ...baseWallet, monthlyBalance: 2, rolledOverCredits: -20 },
    amount: 5,
    planIdHint: 'free',
    expect: { success: false, messageHas: ['5', '-18'], wroteNothing: true },
  },
];

describe('consumeCredits — جدول التوصيف', () => {
  beforeEach(() => {
    state.wallet = { ...baseWallet };
    state.tx = [];
    state.writes = [];
  });

  it.each(rows)('$label', async (row) => {
    state.wallet = { ...row.wallet };
    const { CreditManager } = await import('@/src/lib/billing/credit-manager');
    const result: any = await new CreditManager('u1').consumeCredits(row.amount, 'test', 'test-model', 0, row.planIdHint);

    expect(result.success).toBe(row.expect.success);
    if (row.expect.charged) {
      expect(result.charged).toEqual(row.expect.charged);
    }
    if (row.expect.messageHas) {
      for (const fragment of row.expect.messageHas) {
        expect(result.message).toContain(fragment);
      }
    }
    if (row.expect.wroteNothing) {
      expect(state.writes).toEqual([]);
      expect(state.tx).toEqual([]);
      expect(state.wallet.monthlyBalance).toBe(row.wallet.monthlyBalance);
      return;
    }
    expect(state.wallet.monthlyBalance).toBe(row.expect.monthlyBalance);
    if (row.expect.rolledOverCredits !== undefined) {
      expect(state.wallet.rolledOverCredits).toBe(row.expect.rolledOverCredits);
    }
    expect(state.wallet.lifetimeConsumed).toBe(row.expect.lifetimeConsumed);
    if (row.expect.plan) {
      expect(state.wallet.plan).toBe(row.expect.plan);
    }
    expect(state.tx.length).toBe(1);
  });
});
