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
import { refundLogFields } from '@/src/lib/chat/refund-log';
import { logger } from '@/src/lib/logger';
import {
  ABORT_REFUND_MAX_DELIVERED_CHARS,
  CHAT_TURNS_COLLECTION,
  type TurnRecord,
  type TurnStatus,
} from '@/src/lib/chat/turn-registry';
import { mirrorTurnCostOutcome } from '@/src/lib/llm/turn-cost';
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
  /**
   * Turns this run could not age because `createdAt` was missing or unreadable.
   *
   * A turn we cannot age is not a turn we know is stale. Closing it would refund
   * (or keep) a charge on a guess; leaving it open keeps it visible to the next
   * run. Counted and logged so the state is visible rather than silent.
   */
  unageable: number;
  timeoutMinutes: number;
  truncated: boolean;
}

interface SweepOptions {
  nowMs?: number;
  limit?: number;
  /**
   * Close only this user's turns.
   *
   * The per-request sweep (src/lib/chat/turn-sweep-trigger.ts) reads the same
   * single-field `status == 'open'` query the daily job reads, because a
   * `userId` + `status` query would need a composite index the project does not
   * have. So it sees other users' documents and must skip them before it touches
   * anything. The daily job passes nothing and keeps sweeping everyone.
   */
  userId?: string;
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
    unageable: 0,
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
    // سجل لا نعرف عمره ليس سجلاً نعرف أنه مهجور. كان يُغلق هنا لأن الشرط
    // التالي كان يُقرأ على أنه «ليس أحدث من المهلة» عند غياب التاريخ، فيُردّ
    // خصم دور أُنشئ للتوّ لو غاب حقله. يُترك مفتوحاً ويُبلَّغ عنه بدلاً من ذلك،
    // ويبقى مرئياً للجولة التالية.
    if (!Number.isFinite(createdMs)) {
      result.unageable += 1;
      logger.warn({
        msg: 'chat_turn_sweep_unageable',
        requestId: doc.id,
        createdAt: typeof createdAtRaw === 'string' ? createdAtRaw : null,
      });
      continue;
    }
    // ليس مهجوراً بعد: قد يكون دوراً يعمل الآن.
    if (createdMs > Date.parse(cutoffIso)) continue;
    const record = doc.data() as Partial<TurnRecord>;
    // A per-user sweep must not close a stranger's turn.
    if (opts.userId && record.userId !== opts.userId) continue;
    const delivered = deliveredOf(record);
    // نفس مقارنة `claimAbort`: الرد حتى 200 محرف.
    const branch = sweepBranch(delivered);
    // سجل قديم بلا تفصيل خصم: نفترض أنه لم يُخصم شيء، فلا نطلب ردّاً على محفظة.
    // سجل بلا تفصيل خصم، أو خصمه لم يُسجَّل بعد: الغياب ليس دليل «لا شيء»،
    // فيُعامل كجهل لا كصفر.
    const chargeKnown = record.charged !== undefined && record.chargePending !== true;
    const charged: ChargedBreakdown =
      record.charged ?? { daily: 0, monthly: 0, rollover: 0, unlimited: false };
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

    let refundAnomaly: string | undefined;
    if (branch === 'refunded') {
      try {
        if (!chargeKnown) {
          refundAnomaly = 'charge_unknown';
          logger.error({ msg: 'chat_turn_sweep_charge_unknown', userId, requestId: doc.id });
        } else if (userId && !charged.unlimited) {
          const refundResult = await new CreditManager(userId).refundCredits(charged, 'sweeper_timeout', doc.id);
          const refund = refundLogFields(charged, refundResult);
          if (refund.anomaly) {
            // محفظة غائبة على دور خُصم فعلاً: خلل يُسجَّل ويُكتب على الوثيقة.
            refundAnomaly = refund.anomaly;
            logger.error({ msg: 'credits_refund_wallet_missing', reason: 'sweeper_timeout', userId, requestId: doc.id, ...refund });
          } else {
            logger.info({ msg: 'credits_refunded', reason: 'sweeper_timeout', userId, requestId: doc.id, ...refund });
          }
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
      await mirrorTurnCostOutcome(doc.id, branch, {
        nowMs,
        swept: true,
        ...(refundAnomaly ? { refundAnomaly } : {}),
      });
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

/**
 * تسوية السجل لمن أُغلق خارج الاستدعاء الذي فتحه.
 *
 * زر الإيقاف يُغلق `chat_turns` ويردّ المحفظة من طلب منفصل، فلا يعود إلى
 * الاستدعاء الميت ليسوّي `turn_costs`. فبقي السجل `open` إلى الأبد: تدقيق اليوم
 * يعدّه دوراً مهجوراً، وينسب تكلفته إلى صفّ `open` لا إلى صفّه. هذا ما ظهر في
 * الإنتاج 2026-12-08 بعد إثبات القطع.
 *
 * الاستعلامان بحقل واحد (`status`) كما في المغسلة، فلا يحتاجان فهرساً مركّباً.
 * والكتابة تُتمّ على الوثائق القائمة فقط: وثيقة سجل غير موجودة لا تُنشأ هنا،
 * وإلا صار للتدقيق دور بلا تكلفة ولا سطور.
 */
export function needsLedgerReconcile(
  chatTurnStatus: TurnStatus,
  ledgerOutcome: unknown,
): boolean {
  if (chatTurnStatus !== 'refunded' && chatTurnStatus !== 'kept') return false;
  return ledgerOutcome !== chatTurnStatus;
}

export interface ReconcileResult {
  checked: number;
  reconciled: number;
  failed: number;
  truncated: boolean;
}

/**
 * صفّ سجل بلا وثيقة دور: لا يعرف زر الإيقاف عنه شيئاً ولا المغسلة، فيبقى مفتوحاً
 * إلى الأبد ويُعدّ في تدقيق اليوم دوراً مهجوراً. القاعدة التي طلبها صاحب المنتج
 * (2026-12-08): لا يبقى صفّ مفتوحاً بعد المهلة. الإغلاق هنا `kept` لأن الخصم
 * وقع وبقي؛ لا يُردّ شيء ولا يُخصم شيء.
 *
 * هذا استثناء حقيقي حين لا يكون اختباراً: وثيقة تكلفة بلا وثيقة دور تعني مساراً
 * خصم ولم يسجّل دوره. لذلك يُسجَّل الإغلاق بسطر خاص به يقول ذلك صراحة.
 */
export function shouldCloseOrphanTurn(args: {
  hasChatTurn: boolean;
  outcome: unknown;
  startedAtMs: number;
  nowMs: number;
  timeoutMinutes: number;
}): boolean {
  if (args.hasChatTurn) return false;
  if (args.outcome !== 'open') return false;
  if (!Number.isFinite(args.startedAtMs)) return false;
  return args.nowMs - args.startedAtMs >= args.timeoutMinutes * 60_000;
}

export interface OrphanResult {
  scanned: number;
  closed: number;
  failed: number;
  truncated: boolean;
}

export async function sweepOrphanLedgerTurns(
  opts: { limit?: number; nowMs?: number } = {},
): Promise<OrphanResult> {
  const limit = opts.limit ?? 200;
  const nowMs = opts.nowMs ?? Date.now();
  const result: OrphanResult = { scanned: 0, closed: 0, failed: 0, truncated: false };

  const snap = await adminDb
    .collection('turn_costs')
    .where('outcome', '==', 'open')
    .limit(limit)
    .get();
  result.scanned = snap.size;
  result.truncated = snap.size >= limit;
  if (snap.size === 0) return result;

  const refs = snap.docs.map((d) => adminDb.collection(CHAT_TURNS_COLLECTION).doc(d.id));
  const turns = await adminDb.getAll(...refs);

  for (let i = 0; i < snap.docs.length; i += 1) {
    const doc = snap.docs[i];
    const data = doc.data() as {
      outcome?: unknown;
      startedAt?: unknown;
      settledAt?: unknown;
      costUsd?: unknown;
    };
    const startedAtMs = Date.parse(
      typeof data.startedAt === 'string'
        ? data.startedAt
        : typeof data.settledAt === 'string'
          ? data.settledAt
          : '',
    );
    const close = shouldCloseOrphanTurn({
      hasChatTurn: Boolean(turns[i]?.exists),
      outcome: data.outcome ?? 'open',
      startedAtMs,
      nowMs,
      timeoutMinutes: STALE_TURN_TIMEOUT_MINUTES,
    });
    if (!close) continue;

    try {
      await mirrorTurnCostOutcome(doc.id, 'kept', { nowMs, swept: true });
      result.closed += 1;
      logger.warn({
        msg: 'chat_turn_orphan_closed',
        requestId: doc.id,
        reason: 'no_chat_turns_record',
        ageMs: nowMs - startedAtMs,
        costUsd: typeof data.costUsd === 'number' ? data.costUsd : null,
        timeoutMinutes: STALE_TURN_TIMEOUT_MINUTES,
      });
    } catch (e) {
      result.failed += 1;
      logger.warn({
        msg: 'chat_turn_orphan_close_failed',
        requestId: doc.id,
        error: e instanceof Error ? e.message : 'unknown',
      });
    }
  }

  return result;
}

export async function reconcileClosedTurns(
  opts: { limit?: number; nowMs?: number } = {},
): Promise<ReconcileResult> {
  const limit = opts.limit ?? 200;
  const nowMs = opts.nowMs ?? Date.now();
  const result: ReconcileResult = { checked: 0, reconciled: 0, failed: 0, truncated: false };

  for (const status of ['refunded', 'kept'] as const) {
    const snap = await adminDb
      .collection(CHAT_TURNS_COLLECTION)
      .where('status', '==', status)
      .limit(limit)
      .get();
    if (snap.size >= limit) result.truncated = true;
    if (snap.size === 0) continue;
    result.checked += snap.size;

    const refs = snap.docs.map((d) => adminDb.collection('turn_costs').doc(d.id));
    const ledgers = await adminDb.getAll(...refs);
    for (let i = 0; i < snap.docs.length; i += 1) {
      const ledger = ledgers[i];
      // لا سجل تكلفة لهذا الدور: لا شيء يُسوّى، ولا نُنشئ واحداً.
      if (!ledger || !ledger.exists) continue;
      const current = ledger.get('outcome');
      if (!needsLedgerReconcile(status, current)) continue;
      try {
        await mirrorTurnCostOutcome(snap.docs[i].id, status, {
          nowMs,
          refundReason: status === 'refunded' ? 'client_abort' : undefined,
        });
        result.reconciled += 1;
      } catch (e) {
        result.failed += 1;
        logger.warn({
          msg: 'chat_turn_reconcile_failed',
          requestId: snap.docs[i].id,
          status,
          error: e instanceof Error ? e.message : 'unknown',
        });
      }
    }
  }

  return result;
}
