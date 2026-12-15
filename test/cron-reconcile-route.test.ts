import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * المهمة اليومية هي المسار الوحيد الذي يشغّل تسوية المحافظ، ولم يكن هناك اختبار
 * يمرّ على المسار نفسه: ما كان مُختبَراً هو رياضيات التسوية، لا أن المهمة
 * تُشغّلها، ولا أن أعشارها تظهر في الردّ الذي نقرأ منه الأرقام.
 *
 * هذا الملف يثبت ثلاثة أشياء: أن المهمة ترفض بلا سرّ وبسرّ خاطئ، أن أرقام
 * التسوية تصل إلى الردّ (scanned / changed / clamped)، وأن فشل التسوية لا
 * يُسقِط تصفير الأرصدة معه.
 */

const state = {
  reconcile: async () => ({ scanned: 12, changed: 3, clamped: 2, written: 3, pages: 1 }),
  daily: async () => ({ usersReset: 4 }),
  monthly: async () => ({ usersReset: 0 }),
  purge: async () => ({ deleted: 7, refused: 0, truncated: false, days: 30 }),
  records: async () => ({ deleted: 3, refused: 1, truncated: false, days: 30 }),
};

vi.mock('@/src/lib/billing/reset-scheduler', () => ({
  resetMonthlyCredits: () => state.monthly(),
}));
vi.mock('@/src/lib/llm/turn-cost-retention', () => ({
  purgeTurnCosts: () => state.purge(),
}));
vi.mock('@/src/lib/llm/turn-record-retention', () => ({
  purgeTurnRecords: () => state.records(),
}));
vi.mock('@/src/lib/billing/reconcile-wallets', () => ({
  reconcileStaleWallets: () => state.reconcile(),
}));
vi.mock('@/src/lib/chat/turn-sweeper', () => ({
  sweepStaleChatTurns: async () => ({
    scanned: 0,
    swept: 0,
    refunded: 0,
    kept: 0,
    failed: 0,
    timeoutMinutes: 15,
    truncated: false,
  }),
  reconcileClosedTurns: async () => ({ checked: 0, reconciled: 0, failed: 0, truncated: false }),
  sweepOrphanLedgerTurns: async () => ({ scanned: 0, closed: 0, failed: 0, truncated: false }),
}));
vi.mock('@/src/lib/whatsapp/inbound-claims', () => ({
  purgeInboundClaims: async () => ({ deleted: 0, cutoffMs: 0, truncated: false }),
}));
vi.mock('@/src/lib/logger', () => ({
  logger: { info: () => {}, warn: () => {}, error: () => {} },
}));

// الملخص اليومي يقرأ Firestore. الاختبار هنا يخصّ أرقام التسوية، فالمستند
// يُستبدل بردّ ثابت: بلا هذا الاستبدال كان الاختبار ينتظر اتصالاً حقيقياً
// وينتهي بمهلة 5 ثوانٍ (رُئي على #728)، والملخص له ملف اختبار خاص به.
vi.mock('@/src/lib/billing/admin-review-digest', () => ({
  buildAdminReviewDigest: async () => ({
    day: '2026-12-15',
    generatedAt: '2026-12-15T00:00:00.000Z',
    openCount: 0,
    byKind: {},
    oldestCreatedAt: null,
    items: [],
    omitted: 0,
  }),
}));

function request(auth?: string) {
  return { headers: new Headers(auth ? { Authorization: auth } : {}) } as never;
}

describe('GET /api/cron/reset-credits', () => {
  const original = process.env.CRON_SECRET;

  beforeEach(() => {
    process.env.CRON_SECRET = 'cron-secret-for-test';
    state.reconcile = async () => ({ scanned: 12, changed: 3, clamped: 2, written: 3, pages: 1 });
    state.monthly = async () => ({ usersReset: 0 });
    state.purge = async () => ({ deleted: 7, refused: 0, truncated: false, days: 30 });
    state.records = async () => ({ deleted: 3, refused: 1, truncated: false, days: 30 });
  });

  afterEach(() => {
    if (original === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original;
  });

  it('fails closed when CRON_SECRET is unset', async () => {
    delete process.env.CRON_SECRET;
    const { GET } = await import('@/app/api/cron/reset-credits/route');
    const res = await GET(request('Bearer anything'));
    expect(res.status).toBe(503);
  });

  it('rejects a wrong bearer token', async () => {
    const { GET } = await import('@/app/api/cron/reset-credits/route');
    const res = await GET(request('Bearer wrong'));
    expect(res.status).toBe(401);
  });

  it('returns the reconcile counts in the response body', async () => {
    const { GET } = await import('@/app/api/cron/reset-credits/route');
    const res = await GET(request('Bearer cron-secret-for-test'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.ok).toBe(true);
    // الدلو اليومي أُزيل: لا نتيجة يومية في استجابة المهمة.
    expect(body.results.daily).toBeUndefined();
    expect(body.results.reconcile).toMatchObject({
      ok: true,
      scanned: 12,
      changed: 3,
      clamped: 2,
    });
  });

  it('keeps the resets working when the reconcile throws', async () => {
    state.reconcile = async () => {
      throw new Error('firestore unavailable');
    };
    const { GET } = await import('@/app/api/cron/reset-credits/route');
    const res = await GET(request('Bearer cron-secret-for-test'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.results.reconcile).toMatchObject({ ok: false, error: 'firestore unavailable' });
    expect(body.results.daily).toBeUndefined();
    expect(body.results.monthly.ok).toBe(true);
    expect(body.results.purge.ok).toBe(true);
  });
});
