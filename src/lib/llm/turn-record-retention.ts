/**
 * تقادم سجل الدور: حذف وثائق `chat_turns` المنتهية الأقدم من النافذة.
 *
 * سبب وجود الملف: `chat_turns` أُضيف 2026-12-08 ليقرأ منه الإيقاف، وثيقة لكل
 * دور. تصفير `turn_costs` لا يمسّه، فبلا هذا الملف تنمو المجموعة وثيقةً لكل
 * رسالة إلى الأبد — تكلفة، وبيانات مستخدم لا نافذة معلنة لها.
 *
 * القواعد:
 *  - النافذة 30 يوماً: الوثيقة تخدم قرار الإيقاف ثم مصالحة الخصم، ولا حاجة
 *    لها بعد شهر. تُقرأ من البيئة إن وُجدت.
 *  - الدور المفتوح لا يُحذف أبداً، مهما بلغ عمره: قد يُسوّى بعد قليل، وحذفه
 *    يجعل إيقافاً حقيقياً يُقرأ `not_found` بينما الخصم قائم.
 *  - الدور الذي لا تاريخ تسوية له يُرفض ويُبلَّغ عنه، لا يُحذف بلا سؤال.
 *  - كل تشغيل يكتب سطراً في `retention_runs`، لأن تصفيراً صامتاً لا يُفرَّق عن
 *    تصفير توقّف عن العمل.
 */
import { logger } from '@/src/lib/logger';

/** النافذة المعلنة لسجل الدور. */
export const TURN_RECORD_RETENTION_DAYS = 30;

/** أقصى عدد وثائق في التشغيل الواحد. */
export const TURN_RECORD_PURGE_LIMIT = 500;

export function turnRecordRetentionDays(
  env: Record<string, string | undefined> = process.env,
): number {
  const raw = Number(env.TURN_RECORD_RETENTION_DAYS);
  if (!Number.isFinite(raw) || raw <= 0) return TURN_RECORD_RETENTION_DAYS;
  return Math.floor(raw);
}

export function turnRecordCutoffIso(now: Date, days: number): string {
  return new Date(now.getTime() - days * 86_400_000).toISOString();
}

export interface TurnRecordRow {
  id: string;
  status?: unknown;
  settledAt?: unknown;
}

export interface TurnRecordPlan {
  delete: string[];
  /** لا تاريخ تسوية له، أو حالة غير معروفة: يبقى ويُبلَّغ عنه. */
  refused: string[];
}

const TERMINAL = new Set(['kept', 'refunded']);

/** دالة نقية: تقرّر ما يُحذف وما يُرفض، بلا Firestore. */
export function planTurnRecordRetention(
  rows: TurnRecordRow[],
  cutoffIso: string,
): TurnRecordPlan {
  const del: string[] = [];
  const refused: string[] = [];
  const cutoff = Date.parse(cutoffIso);
  for (const row of rows) {
    const status = typeof row.status === 'string' ? row.status : '';
    // الدور المفتوح لا يُحذف: الإيقاف قد يقرأه بعد قليل.
    if (status === 'open') continue;
    const at = typeof row.settledAt === 'string' ? Date.parse(row.settledAt) : NaN;
    if (!TERMINAL.has(status) || !Number.isFinite(at)) {
      refused.push(row.id);
      continue;
    }
    if (at < cutoff) del.push(row.id);
  }
  return { delete: del, refused };
}

export interface TurnRecordPurgeResult {
  days: number;
  cutoffIso: string;
  scanned: number;
  deleted: number;
  refused: number;
  truncated: boolean;
  ranAt: string;
  cause?: string;
}

export interface TurnRecordStore {
  readOlderThan(cutoffIso: string, limit: number): Promise<TurnRecordRow[]>;
  deleteByIds(ids: string[]): Promise<number>;
  recordRun(result: TurnRecordPurgeResult): Promise<void>;
}

async function firestoreStore(): Promise<TurnRecordStore> {
  const { adminDb } = await import('@/src/lib/firebase-admin');
  const { Timestamp } = await import('firebase-admin/firestore');
  return {
    async readOlderThan(cutoffIso, limit) {
      const snap = await adminDb
        .collection('chat_turns')
        .where('settledAt', '<', cutoffIso)
        .orderBy('settledAt', 'asc')
        .limit(limit)
        .get();
      return snap.docs.map((d) => ({
        id: d.id,
        status: d.data()['status'],
        settledAt: d.data()['settledAt'],
      }));
    },
    async deleteByIds(ids) {
      if (ids.length === 0) return 0;
      const batch = adminDb.batch();
      for (const id of ids) batch.delete(adminDb.collection('chat_turns').doc(id));
      await batch.commit();
      return ids.length;
    },
    async recordRun(result) {
      await adminDb
        .collection('retention_runs')
        .doc(`chat_turns_${result.ranAt.replace(/[:.]/g, '-')}`)
        .set({ ...result, collection: 'chat_turns', serverAt: Timestamp.now() });
    },
  };
}

/**
 * يشغّل التصفير مرة واحدة. لا يرمي: يعيد نتيجة تقول ما حُذف وما رُفض، ويكتبها.
 */
export async function purgeTurnRecords(opts: {
  now?: Date;
  days?: number;
  limit?: number;
  store?: TurnRecordStore;
} = {}): Promise<TurnRecordPurgeResult> {
  const now = opts.now ?? new Date();
  const days = opts.days ?? turnRecordRetentionDays();
  const limit = opts.limit ?? TURN_RECORD_PURGE_LIMIT;
  const cutoffIso = turnRecordCutoffIso(now, days);
  const base: TurnRecordPurgeResult = {
    days,
    cutoffIso,
    scanned: 0,
    deleted: 0,
    refused: 0,
    truncated: false,
    ranAt: now.toISOString(),
  };

  let store: TurnRecordStore;
  try {
    store = opts.store ?? (await firestoreStore());
  } catch (e) {
    const result = { ...base, cause: e instanceof Error ? e.message : 'store unavailable' };
    logger.error({ msg: 'turn_record_retention_unavailable', ...result });
    return result;
  }

  try {
    const rows = await store.readOlderThan(cutoffIso, limit);
    const plan = planTurnRecordRetention(rows, cutoffIso);
    const deleted = await store.deleteByIds(plan.delete);
    const result: TurnRecordPurgeResult = {
      ...base,
      scanned: rows.length,
      deleted,
      refused: plan.refused.length,
      truncated: rows.length >= limit,
    };
    try {
      await store.recordRun(result);
    } catch (e) {
      logger.error({
        msg: 'turn_record_retention_record_failed',
        error: e instanceof Error ? e.message : 'unknown',
      });
    }
    logger.info({ msg: 'turn_record_purge_ran', ...result });
    return result;
  } catch (e) {
    const cause = e instanceof Error ? e.message : 'unknown';
    const result = { ...base, cause };
    logger.error({ msg: 'turn_record_purge_failed', ...result });
    return result;
  }
}
