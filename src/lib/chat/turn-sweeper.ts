/**
 * إغلاق الأدوار المهجورة: كل `chat_turns` بقي `open` بعد مهلة معروفة.
 *
 * لماذا: القطع من العميل لا يُشاهَد داخل الطلب. القياس على الإنتاج (2026-12-08)
 * أن الاستدعاء يُهدم عند انقطاع العميل، فلا يعمل لا `cancel` ولا `req.signal`،
 * و`turn_costs` تبقى `open` وتكلفتها خارج مجموع اليوم. أثبت ذلك بجلسة حقيقية:
 * طلب دفق قُطع بعد حدث `start` واحد، فارتفع عدّاد المفتوح من 1 إلى 2 وبقي
 * `costUsd` كما هو.
 *
 * القاعدة هنا هي قاعدة زر الإيقاف نفسها، لا قاعدة ثانية: ما دون أو يساوي
 * `ABORT_REFUND_MAX_DELIVERED_CHARS` يُرد، وما فوقه يبقى محسوباً لأن القارئ
 * وصل إليه شيء. وهذا الملف لا يزيد أي خصم: إما يُرد المبلغ المخزَّن كما هو، أو
 * يبقى كما هو.
 */
import { adminDb } from '@/src/lib/firebase-admin';
import { CreditManager } from '@/src/lib/billing/credit-manager';
import { logger } from '@/src/lib/logger';
import {
  ABORT_REFUND_MAX_DELIVERED_CHARS,
  CHAT_TURNS_COLLECTION,
  type TurnRecord,
} from '@/src/lib/chat/turn-registry';
import type { ChargedBreakdown } from '@/src/lib/billing/credit-manager';

/**
 * مهلة الإغلاق، وسبب الرقم مكتوب هنا حتى لا يُغيَّر بالذوق:
 *  - السقف الذي تفرضه المنصة: `app/api/chat/route.ts` و`stream/route.ts` كلاهما
 *    `maxDuration = 60`، فلا يمكن لدور سليم أن يعيش أطول من دقيقة داخل الاستدعاء.
 *  - أبطأ دور شوهد فعلاً في سجلات 2026-12-08: 8,383 مللي ثانية (وكيل مالي).
 * 15 دقيقة = 15 ضعف سقف المنصة و~107 أضعاف أبطأ دور مُشاهَد، فالهامش يحمي
 * الدور الحيّ، ويظل الإغلاق داخل الساعة نفسها فلا يتراكم يوم كامل.
 */
export const STALE_TURN_TIMEOUT_MINUTES = 15;

/**
 * الفرع الذي تُغلَق به الوثيقة. دالة نقية، والقاعدة هي قاعدة زر الإيقاف
 * حرفياً (`claimAbort` يرد عندما `delivered <= ABORT_REFUND_MAX_DELIVERED_CHARS`).
 */
export function sweepBranch(deliveredChars: number): 'refunded' | 'kept' {
  return deliveredChars <= ABORT_REFUND_MAX_DELIVERED_CHARS ? 'refunded' : 'kept';
}

export interface SweepResult {
  scanned: number;
  swept: number;
  refunded: number;
  kept: number;
  failed: number;
  timeoutMinutes: number;
  truncated: boolean;
}

interface SweepOptions {
  nowMs?: number;
  limit?: number;
}

/** يقرأ الحقلين اللذين تقرّرهما القاعدة فقط. */
function deliveredOf(data: Partial<TurnRecord> | undefined): number {
  const n = data?.deliveredChars;
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
}

export async function sweepStaleChatTurns(opts: SweepOptions = {}): Promise<SweepResult> {
  const nowMs = opts.nowMs ?? Date.now();
  const limit = opts.limit ?? 200;
  const cutoffIso = new Date(nowMs - STALE_TURN_TIMEOUT_MINUTES * 60_000).toISOString();

  const result: SweepResult = {
    scanned: 0,
    swept: 0,
    refunded: 0,
    kept: 0,
    failed: 0,
    timeoutMinutes: STALE_TURN_TIMEOUT_MINUTES,
    truncated: false,
  };

  // استعلام بحقل واحد فقط: `status == 'open'` يستخدم الفهرس التلقائي، ولا
  // يحتاج فهرساً مركّباً لا نملكه (الشرط على `createdAt` مع ترتيب عليه كان
  // سيُرجع FAILED_PRECONDITION على الإنتاج). الترشيح بالعمر يحدث هنا.
  const snap = await adminDb
    .collection(CHAT_TURNS_COLLECTION)
    .where('status', '==', 'open')
    .limit(limit)
    .get();

  result.scanned = snap.size;
  result.truncated = snap.size >= limit;

  for (const doc of snap.docs) {
    const createdAtRaw = (doc.data() as Partial<TurnRecord>).createdAt;
    const createdMs = Date.parse(typeof createdAtRaw === 'string' ? createdAtRaw : '');
    // ليس مهجوراً بعد: قد يكون دوراً يعمل الآن.
    if (Number.isFinite(createdMs) && createdMs > Date.parse(cutoffIso)) continue;
    const record = doc.data() as Partial<TurnRecord>;
    const delivered = deliveredOf(record);
    // نفس مقارنة `claimAbort`: الرد حتى 200 محرف.
    const branch = sweepBranch(delivered);
    const charged: ChargedBreakdown =
      record.charged ?? { daily: 0, monthly: 1, rollover: 0, unlimited: false };
    const userId = typeof record.userId === 'string' ? record.userId : '';
    const createdAtMs = Date.parse(typeof record.createdAt === 'string' ? record.createdAt : '');
    const ageMs = Number.isFinite(createdAtMs) ? nowMs - createdAtMs : null;

    // الحجز في معاملة واحدة: إغلاقان متزامنان لا يُغلقان الدور مرتين.
    let claimed = false;
    try {
      claimed = await adminDb.runTransaction(async (tx) => {
        const fresh = await tx.get(doc.ref);
        const data = fresh.data() as Partial<TurnRecord> | undefined;
        if (!data || data.status !== 'open') return false;
        tx.set(
          doc.ref,
          {
            status: branch,
            refundReason: branch === 'refunded' ? 'sweeper_timeout' : null,
            settledAt: new Date(nowMs).toISOString(),
          },
          { merge: true },
        );
        return true;
      });
    } catch (e) {
      result.failed += 1;
      logger.warn({
        msg: 'chat_turn_sweep_claim_failed',
        requestId: doc.id,
        error: e instanceof Error ? e.message : 'unknown',
      });
      continue;
    }
    if (!claimed) continue;

    if (branch === 'refunded') {
      try {
        if (userId && !charged.unlimited) {
          await new CreditManager(userId).refundCredits(charged, 'sweeper_timeout');
        }
        result.refunded += 1;
      } catch (e) {
        // الحجز قال «رُدّ» والمحفظة لم تتحرك: أرجِع السجل إلى `open` حتى لا
        // يدّعي القرص ردّاً لم يحدث.
        result.failed += 1;
        await doc.ref.set({ status: 'open', refundReason: null, settledAt: null }, { merge: true });
        logger.error({
          msg: 'chat_turn_sweep_refund_failed',
          requestId: doc.id,
          error: e instanceof Error ? e.message : 'unknown',
        });
        continue;
      }
    } else {
      result.kept += 1;
    }

    // مرآة على سجل التكلفة، فالتدقيق اليومي يقرأ `turn_costs` لا `chat_turns`.
    // لا يُمسّ `costUsd`: الإغلاق لا يزيد خصماً.
    try {
      await adminDb
        .collection('turn_costs')
        .doc(doc.id)
        .set(
          { outcome: branch, settledAt: new Date(nowMs).toISOString(), swept: true },
          { merge: true },
        );
    } catch (e) {
      logger.warn({
        msg: 'chat_turn_sweep_mirror_failed',
        requestId: doc.id,
        error: e instanceof Error ? e.message : 'unknown',
      });
    }

    result.swept += 1;
    logger.info({
      msg: 'chat_turn_swept',
      requestId: doc.id,
      userId,
      branch,
      deliveredChars: delivered,
      ageMs,
      timeoutMinutes: STALE_TURN_TIMEOUT_MINUTES,
    });
  }

  return result;
}
