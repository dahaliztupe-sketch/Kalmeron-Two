/**
 * تقادم سجل التكلفة: حذف صفوف `turn_costs` الأقدم من النافذة المعلنة.
 *
 * سبب وجود الملف: `docs/dpia/legal-guide.md` كان يقول صراحة "لا يوجد عمل
 * تصفير تلقائي"، فلا نافذة احتفاظ معلنة ولا مطبَّقة. سجل التكلفة بيانات
 * تشغيلية تُقرأ للوحة الإدارة، ولا حاجة لها بعد سنة.
 *
 * القواعد:
 *  - النافذة رقم واحد، افتراضياً 365 يوماً، ويقرأه المستند من هنا لا من وعد.
 *  - الصفّ الذي لا تاريخ تسوية له لا يُحذف: لا نستطيع تأريخه، فيُعدّ "مرفوضاً"
 *    ويُبلَّغ عنه، بدل أن يختفي بلا سؤال.
 *  - سجلات الموافقة والتدقيق والمالية لا يمسّها هذا الملف إطلاقاً: مجموعته
 *    الوحيدة هي `turn_costs`.
 *  - كل تشغيل يكتب سطراً دائماً في `retention_runs`، لأن تصفيراً صامتاً لا
 *    يُفرَّق عن تصفير توقّف عن العمل.
 */
import { logger } from '@/src/lib/logger';

/** النافذة المعلنة. تُقرأ من البيئة إن وُجدت، وإلا 365. */
export const TURN_COST_RETENTION_DAYS = 365;

/** أقصى عدد وثائق في التشغيل الواحد، حتى لا يصير الحذف انفجار كتابات. */
export const PURGE_BATCH_LIMIT = 500;

export function retentionDays(env: Record<string, string | undefined> = process.env): number {
  const raw = Number(env.TURN_COST_RETENTION_DAYS);
  if (!Number.isFinite(raw) || raw <= 0) return TURN_COST_RETENTION_DAYS;
  return Math.floor(raw);
}

/** الحدّ الزمني: كل ما هو أقدم منه يُحذف. */
export function retentionCutoffIso(now: Date, days: number): string {
  return new Date(now.getTime() - days * 86_400_000).toISOString();
}

export interface RetentionRow {
  id: string;
  settledAt?: unknown;
}

export interface RetentionPlan {
  /** معرّفات تُحذف. */
  delete: string[];
  /** معرّفات لا نستطيع تأريخها، فتبقى ويُبلَّغ عنها. */
  refused: string[];
}

/** دالة نقية: تقرّر ما يُحذف وما يُرفض، بلا Firestore. */
export function planRetention(rows: RetentionRow[], cutoffIso: string): RetentionPlan {
  const del: string[] = [];
  const refused: string[] = [];
  const cutoff = Date.parse(cutoffIso);
  for (const row of rows) {
    const at = typeof row.settledAt === 'string' ? Date.parse(row.settledAt) : NaN;
    if (!Number.isFinite(at)) {
      refused.push(row.id);
      continue;
    }
    if (at < cutoff) del.push(row.id);
  }
  return { delete: del, refused };
}

export interface PurgeResult {
  days: number;
  cutoffIso: string;
  scanned: number;
  deleted: number;
  refused: number;
  /** true حين بلغنا سقف التشغيل، فالباقي في التشغيل القادم. */
  truncated: boolean;
  ranAt: string;
  cause?: string;
}

export interface PurgeStore {
  /** يقرأ حتى `limit` وثيقة أقدم من الحدّ، ويعيد معرّفاتها وتواريخها. */
  readOlderThan(cutoffIso: string, limit: number): Promise<RetentionRow[]>;
  /** يحذف بالمعرّفات ويعيد عدد ما حُذف فعلاً. */
  deleteByIds(ids: string[]): Promise<number>;
  /** يكتب سجل التشغيل الدائم. */
  recordRun(result: PurgeResult): Promise<void>;
}

async function firestoreStore(): Promise<PurgeStore> {
  const { adminDb } = await import('@/src/lib/firebase-admin');
  const { Timestamp } = await import('firebase-admin/firestore');
  return {
    async readOlderThan(cutoffIso, limit) {
      const snap = await adminDb
        .collection('turn_costs')
        .where('settledAt', '<', cutoffIso)
        .orderBy('settledAt', 'asc')
        .limit(limit)
        .get();
      return snap.docs.map((d) => ({ id: d.id, settledAt: d.data()['settledAt'] }));
    },
    async deleteByIds(ids) {
      if (ids.length === 0) return 0;
      const batch = adminDb.batch();
      for (const id of ids) batch.delete(adminDb.collection('turn_costs').doc(id));
      await batch.commit();
      return ids.length;
    },
    async recordRun(result) {
      await adminDb
        .collection('retention_runs')
        .doc(`turn_costs_${result.ranAt.replace(/[:.]/g, '-')}`)
        .set({ ...result, collection: 'turn_costs', serverAt: Timestamp.now() });
    },
  };
}

/**
 * يشغّل التصفير مرة واحدة. لا يرمي: يعيد نتيجة تقول ما حُذف وما رُفض، ويكتبها.
 * تعذّر القراءة أو الحذف يُعلَن في `cause` ويُسجَّل سطراً، لا يُبتلع.
 */
export async function purgeTurnCosts(opts: {
  now?: Date;
  days?: number;
  limit?: number;
  store?: PurgeStore;
} = {}): Promise<PurgeResult> {
  const now = opts.now ?? new Date();
  const days = opts.days ?? retentionDays();
  const limit = opts.limit ?? PURGE_BATCH_LIMIT;
  const cutoffIso = retentionCutoffIso(now, days);
  const base: PurgeResult = {
    days,
    cutoffIso,
    scanned: 0,
    deleted: 0,
    refused: 0,
    truncated: false,
    ranAt: now.toISOString(),
  };

  let store: PurgeStore;
  try {
    store = opts.store ?? (await firestoreStore());
  } catch (e) {
    const cause = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    const result = { ...base, cause };
    logger.error({ msg: 'retention_purge_unavailable', ...result });
    return result;
  }

  try {
    const rows = await store.readOlderThan(cutoffIso, limit);
    const plan = planRetention(rows, cutoffIso);
    const deleted = await store.deleteByIds(plan.delete);
    const result: PurgeResult = {
      ...base,
      scanned: rows.length,
      deleted,
      refused: plan.refused.length,
      truncated: rows.length >= limit,
    };
    await store.recordRun(result);
    // سطر واحد لكل تشغيل: تصفير صامت لا يُفرَّق عن تصفير متوقف.
    logger.info({ msg: 'retention_purge_ran', ...result });
    return result;
  } catch (e) {
    const cause = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    const result = { ...base, cause };
    try {
      await store.recordRun(result);
    } catch {
      // تعذّر تسجيل التشغيل لا يمنع الإبلاغ في السجل العادي أدناه.
    }
    logger.error({ msg: 'retention_purge_failed', ...result });
    return result;
  }
}
