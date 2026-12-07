/**
 * التجفيف يقرأ ويُبلّغ ولا يكتب، ويقول الرقم الذي كان سيكتبه.
 *
 * الشكوى 2026-12-07: محفظة على سلم قديم تحمل 2,872 بحدّ 3,000، والسطح يعرض
 * 100 ثابتة. المهمة الليلية كانت ستكتب 100 مكان 2,872 في نفس الليلة بلا قرار
 * من أحد. هذا الملف يثبّت أن التجفيف لا يلمس شيئاً، وأن الرقم الذي كان
 * سيكتبه مذكور، وأن إعادة التحجيم النسبية تحفظ النسبة (2,872 من 3,000 = 95
 * من 100) لا العدد.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const state: any = { docs: [] as any[], setCalls: 0, commitCalls: 0, patches: [] as any[] };

vi.mock('@/src/lib/firebase-admin', () => {
  const query = {
    orderBy: () => query,
    limit: () => query,
    startAfter: () => query,
    get: async () => ({ empty: state.docs.length === 0, size: state.docs.length, docs: state.docs }),
  };
  return {
    adminDb: {
      collection: () => query,
      batch: () => ({
        set: (_ref: any, patch: any) => {
          state.setCalls += 1;
          state.patches.push(patch);
        },
        commit: async () => {
          state.commitCalls += 1;
        },
      }),
    },
  };
});

vi.mock('@/src/lib/logger', () => {
  const stub: any = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
  stub.child = () => stub;
  return { logger: stub };
});

function legacyDoc(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    ref: { id },
    data: () => ({
      plan: 'free',
      monthlyLimit: 3000,
      monthlyBalance: 2872,
      dailyLimit: 3000,
      dailyBalance: 0,
      rolledOverCredits: 0,
      lifetimeConsumed: 42,
      unlimited: false,
      ...overrides,
    }),
  };
}

describe('wallet reconcile dry run', () => {
  beforeEach(() => {
    state.docs = [legacyDoc('u1')];
    state.setCalls = 0;
    state.commitCalls = 0;
    state.patches = [];
  });

  it('writes nothing, and says what it would have written', async () => {
    const { reconcileStaleWallets } = await import('@/src/lib/billing/reconcile-wallets');
    const summary = await reconcileStaleWallets({ dryRun: true });
    expect(state.setCalls).toBe(0);
    expect(state.commitCalls).toBe(0);
    expect(summary.written).toBe(0);
    expect(summary.dryRun).toBe(true);
    expect(summary.wouldWrite).toBe(1);
    expect(summary.clamped).toBe(1);
    expect(summary.legacy.wallets).toBe(1);
    expect(summary.legacy.credits).toBe(2872);
    expect(summary.legacy.activeWallets).toBe(1);
    expect(summary.legacy.sample[0]).toMatchObject({
      storedLimit: 3000,
      storedMonthly: 2872,
      shownMonthly: 100,
      rescaledMonthly: 96,
    });
  });

  it('still writes when dryRun is not asked for, so the flag is what gates it', async () => {
    const { reconcileStaleWallets } = await import('@/src/lib/billing/reconcile-wallets');
    const summary = await reconcileStaleWallets();
    expect(state.setCalls).toBe(1);
    expect(summary.written).toBe(1);
    expect(summary.dryRun).toBe(false);
  });

  it('the nightly cron calls it dry, and the report path runs no resets', async () => {
    const { readFileSync } = await import('node:fs');
    const route = readFileSync('app/api/cron/reset-credits/route.ts', 'utf8');
    expect(route).toContain('reconcileStaleWallets({ dryRun: true })');
    expect(route).not.toContain('reconcileStaleWallets()');
    // فرع التقرير يخرج قبل أي تصفير.
    const reportAt = route.indexOf("dryRun') === 'legacy'");
    const resetAt = route.indexOf('resetMonthlyCredits()');
    expect(reportAt).toBeGreaterThan(-1);
    expect(reportAt).toBeLessThan(resetAt);
  });

  it('the migration path is written, and gated on both migrate and not dryRun', async () => {
    const { reconcileStaleWallets } = await import('@/src/lib/billing/reconcile-wallets');
    const dry = await reconcileStaleWallets({ dryRun: true, migrate: true });
    expect(state.setCalls).toBe(0);
    expect(dry.wouldWrite).toBe(1);
    expect(dry.migrated).toBe(0);

    const wet = await reconcileStaleWallets({ migrate: true });
    expect(state.setCalls).toBe(1);
    expect(wet.migrated).toBe(1);
    // النسبة محفوظة: 2,872 من 3,000 تصبح 96 من 100، لا 100 ولا صفراً.
    expect(state.patches[0].monthlyBalance).toBe(96);
    expect(state.patches[0].monthlyLimit).toBe(100);
  });
});
