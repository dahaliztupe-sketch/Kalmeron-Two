/**
 * ملخص يومي لبنود المراجعة البشرية.
 *
 * الاسترداد والاعتراض لا يخفّضان خطة أحد تلقائياً (قرار المالك 2026-12-15)،
 * فالحادثة تُكتب في `admin_review` وتنتظر إنساناً. بلا قراءة دورية تبقى
 * البنود هناك بلا أن يعلم أحد. هذه الدالة تقرأ المفتوح، تكتب ملخصاً في
 * `admin_review_digest/{YYYY-MM-DD}`، وتُعيد الملخص نفسه ليظهر في ردّ المهمة
 * اليومية وسطر السجل.
 *
 * لا تفعل شيئاً بالبنود: لا إغلاق، ولا تخفيض، ولا إجراء. قراءة وكتابة ملخص.
 */
import { adminDb } from '@/src/lib/firebase-admin';
import { logger } from '@/src/lib/logger';

export interface AdminReviewItem {
  kind: string;
  eventId: string | null;
  uid: string | null;
  amount: number | null;
  currency: string | null;
  createdAt: string | null;
}

export interface AdminReviewDigest {
  day: string;
  generatedAt: string;
  openCount: number;
  byKind: Record<string, number>;
  oldestCreatedAt: string | null;
  items: AdminReviewItem[];
  /** كم بنداً لم يُدرج في الملخص لأن القائمة مقصوصة. */
  omitted: number;
}

const MAX_ITEMS = 25;

export async function buildAdminReviewDigest(now = new Date()): Promise<AdminReviewDigest> {
  const day = now.toISOString().slice(0, 10);
  const empty: AdminReviewDigest = {
    day,
    generatedAt: now.toISOString(),
    openCount: 0,
    byKind: {},
    oldestCreatedAt: null,
    items: [],
    omitted: 0,
  };

  if (!adminDb?.collection) return empty;

  let docs: Array<{ data: () => Record<string, unknown> | undefined }> = [];
  try {
    const snap = await adminDb.collection('admin_review').where('status', '==', 'open').get();
    docs = snap.docs;
  } catch (e) {
    // ملخص لا يُقرأ لا يُفشل المهمة اليومية: يُسجَّل ويُعاد صفر معلن.
    logger.error({
      event: 'admin_review_digest_read_failed',
      error: e instanceof Error ? e.message : 'unknown',
    });
    return empty;
  }

  const byKind: Record<string, number> = {};
  const items: AdminReviewItem[] = [];
  let oldest: string | null = null;

  for (const doc of docs) {
    const data = doc.data() ?? {};
    const kind = typeof data.kind === 'string' ? data.kind : 'unknown';
    byKind[kind] = (byKind[kind] ?? 0) + 1;
    const createdAt = typeof data.createdAt === 'string' ? data.createdAt : null;
    if (createdAt && (!oldest || createdAt < oldest)) oldest = createdAt;
    if (items.length < MAX_ITEMS) {
      items.push({
        kind,
        eventId: typeof data.eventId === 'string' ? data.eventId : null,
        uid: typeof data.uid === 'string' ? data.uid : null,
        amount: typeof data.amount === 'number' ? data.amount : null,
        currency: typeof data.currency === 'string' ? data.currency : null,
        createdAt,
      });
    }
  }

  const digest: AdminReviewDigest = {
    day,
    generatedAt: now.toISOString(),
    openCount: docs.length,
    byKind,
    oldestCreatedAt: oldest,
    items,
    omitted: Math.max(0, docs.length - items.length),
  };

  try {
    await adminDb.collection('admin_review_digest').doc(day).set(digest, { merge: true });
  } catch (e) {
    logger.error({
      event: 'admin_review_digest_write_failed',
      error: e instanceof Error ? e.message : 'unknown',
    });
  }

  logger.info({
    event: 'admin_review_digest',
    day,
    openCount: digest.openCount,
    byKind: digest.byKind,
    oldestCreatedAt: digest.oldestCreatedAt,
  });

  return digest;
}
