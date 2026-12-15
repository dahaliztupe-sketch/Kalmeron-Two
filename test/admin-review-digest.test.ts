import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * ملخص المراجعة البشرية: يقرأ المفتوح، يكتب ملخصاً، ولا يغيّر شيئاً.
 *
 * الاسترداد والاعتراض لا يخفّضان خطة أحد تلقائياً، فالبنود تقعد في
 * `admin_review`. هذا الملخص هو ما يجعلها مرئية: عدد، أنواع، وأقدم بند.
 */
const db = vi.hoisted(() => ({
  docs: [] as Array<Record<string, unknown>>,
  written: null as Record<string, unknown> | null,
  readFails: false,
}));

vi.mock('@/src/lib/firebase-admin', () => ({
  adminDb: {
    collection: (name: string) => ({
      where: () => ({
        get: async () => {
          if (db.readFails) throw new Error('firestore unavailable');
          return { docs: db.docs.map((d) => ({ data: () => d })) };
        },
      }),
      doc: (id: string) => ({
        id,
        set: async (v: Record<string, unknown>) => {
          db.written = v;
        },
      }),
    }),
  },
}));

vi.mock('@/src/lib/logger', () => {
  const stub: any = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
  stub.child = () => stub;
  return { logger: stub };
});

beforeEach(() => {
  db.docs = [];
  db.written = null;
  db.readFails = false;
});

describe('buildAdminReviewDigest', () => {
  it('summarises the open items by kind and keeps the oldest', async () => {
    db.docs = [
      { kind: 'charge.refunded', eventId: 'e1', uid: 'u1', amount: 1900, currency: 'usd', createdAt: '2026-12-10T10:00:00.000Z' },
      { kind: 'charge.dispute.created', eventId: 'e2', uid: 'u2', amount: 500, currency: 'usd', createdAt: '2026-12-14T10:00:00.000Z' },
      { kind: 'charge.refunded', eventId: 'e3', uid: null, amount: null, currency: null, createdAt: '2026-12-15T09:00:00.000Z' },
    ];
    const { buildAdminReviewDigest } = await import('@/src/lib/billing/admin-review-digest');
    const digest = await buildAdminReviewDigest(new Date('2026-12-15T20:00:00.000Z'));
    expect(digest.openCount).toBe(3);
    expect(digest.byKind).toEqual({ 'charge.refunded': 2, 'charge.dispute.created': 1 });
    expect(digest.oldestCreatedAt).toBe('2026-12-10T10:00:00.000Z');
    expect(digest.items).toHaveLength(3);
    expect(db.written).toMatchObject({ day: '2026-12-15', openCount: 3 });
  });

  it('caps the item list and says how many it left out', async () => {
    db.docs = Array.from({ length: 30 }, (_, i) => ({
      kind: 'charge.refunded',
      eventId: `e${i}`,
      createdAt: '2026-12-15T00:00:00.000Z',
    }));
    const { buildAdminReviewDigest } = await import('@/src/lib/billing/admin-review-digest');
    const digest = await buildAdminReviewDigest(new Date('2026-12-15T20:00:00.000Z'));
    expect(digest.openCount).toBe(30);
    expect(digest.items).toHaveLength(25);
    expect(digest.omitted).toBe(5);
  });

  it('a failed read reports zero and does not throw into the daily job', async () => {
    db.readFails = true;
    const { buildAdminReviewDigest } = await import('@/src/lib/billing/admin-review-digest');
    const digest = await buildAdminReviewDigest(new Date('2026-12-15T20:00:00.000Z'));
    expect(digest.openCount).toBe(0);
    expect(db.written).toBeNull();
  });
});
