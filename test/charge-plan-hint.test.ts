import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * تمرير الخطة المقروءة إلى الخصم لا يغيّر ما يُكتب.
 *
 * السبب: المسار صار يقرأ الخطة مع كتابة وثيقة الدور بدل قراءتها داخل الخصم،
 * لتوفير جولة ذهاب وعودة. الخطر أن يتغيّر شكل ما يُكتب على المحفظة أو صفّ
 * المعاملة. هذا الملف يثبّت الشكلين: بالخطة الممرَّرة وبدونها.
 */
const state: any = { wallet: null as any, txs: [] as any[], plan: "free" };

vi.mock("@/src/lib/firebase-admin", () => {
  const docFor = (col: string) => ({
    get: async () => ({
      exists: col === "users" ? true : !!state.wallet,
      data: () => (col === "users" ? { plan: state.plan } : state.wallet),
    }),
    set: async (patch: any) => {
      if (col !== "users") state.wallet = { ...(state.wallet ?? {}), ...patch };
    },
    update: async (patch: any) => {
      if (col !== "users") state.wallet = { ...(state.wallet ?? {}), ...patch };
    },
  });
  return {
    adminDb: {
      collection: (col: string) => ({ doc: () => docFor(col) }),
      runTransaction: async (fn: any) =>
        fn({
          get: async () => ({ data: () => state.wallet }),
          update: (_r: any, patch: any) => {
            state.wallet = { ...(state.wallet ?? {}), ...patch };
          },
          set: (_r: any, doc: any) => {
            state.txs.push(doc);
          },
        }),
    },
    adminAuth: {},
  };
});

vi.mock("@/src/lib/logger", () => {
  const stub: any = {
    info: () => {},
    warn: () => {},
    error: () => {},
    debug: () => {},
  };
  stub.child = () => stub;
  return { logger: stub };
});

const { CreditManager } = await import("@/src/lib/billing/credit-manager");

function walletFixture() {
  return {
    plan: "free",
    dailyLimit: 100,
    dailyBalance: 100,
    monthlyLimit: 100,
    monthlyBalance: 100,
    rolledOverCredits: 0,
    unlimited: false,
    lifetimeConsumed: 0,
  };
}

describe("consumeCredits with a plan hint", () => {
  beforeEach(() => {
    state.wallet = walletFixture();
    state.txs = [];
    state.plan = "free";
  });

  it("writes exactly what the same charge writes without the hint", async () => {
    const withoutHint = await new CreditManager("u1").consumeCredits(
      1,
      "Supervisor",
      "flash",
      0,
    );
    const walletAfterFirst = { ...state.wallet };
    const txAfterFirst = state.txs.map((t: any) => ({ ...t }));

    state.wallet = walletFixture();
    state.txs = [];
    const withHint = await new CreditManager("u1").consumeCredits(
      1,
      "Supervisor",
      "flash",
      0,
      "free",
    );

    // الطوابع الزمنية تختلف بين النداءين، وليست جزءاً من الشكل: تُطبَّع كي
    // يقارن الاختبار ما يُكتب فعلاً (الحدود والأرصدة والحقول) لا الساعة.
    const isClock = (v: any) =>
      (v && typeof v === "object" && "_seconds" in v) ||
      (typeof v === "number" && v > 1e12);
    const norm = (o: any): any =>
      Object.fromEntries(
        Object.entries(o ?? {}).map(([k, v]) => [k, isClock(v) ? "ts" : v]),
      );

    expect(withHint.success).toBe(withoutHint.success);
    expect(withHint.charged).toEqual(withoutHint.charged);
    expect(Object.keys(state.wallet).sort()).toEqual(
      Object.keys(walletAfterFirst).sort(),
    );
    expect(norm(state.wallet)).toEqual(norm(walletAfterFirst));
    expect(state.txs.map(norm)).toEqual(txAfterFirst.map(norm));
  });

  it("still takes one credit from the monthly balance", async () => {
    await new CreditManager("u1").consumeCredits(
      1,
      "Supervisor",
      "flash",
      0,
      "free",
    );
    expect(state.wallet.monthlyBalance).toBe(99);
    expect(state.wallet.lifetimeConsumed).toBe(1);
  });
});
