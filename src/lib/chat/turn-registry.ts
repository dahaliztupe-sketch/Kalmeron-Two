/**
 * A record of a turn that is still running, so a stop can be acted on.
 *
 * Why this exists: a stop never reaches the request that is running. On
 * production the chat invocation is torn down when the client disconnects
 * (measured 2026-12-08: an abort at 1.96s left the wallet charged, with no
 * `chat_aborted` and no `chat_timing` line), so neither the stream's cancel nor
 * `req.signal` can settle the charge. Nothing about a turn was written down
 * while it ran either: `turn_costs/{id}` is only written at settlement.
 *
 * So the turn is written down when it starts, and the client declares its own
 * stop in a separate request, which does land on a live instance. The rule is
 * the one already decided (NEEDS_HUMAN 28): a stop that lands before anything
 * readable is refunded, a stop after it keeps the charge. The number of
 * delivered characters is recorded on the way, because that is the only way the
 * second request can know which side of the line the turn was on.
 *
 * Failure of any of this must never break a turn: every write here is
 * best-effort, and a missing record makes a stop `not_found` rather than
 * refunding something we cannot see.
 */
import { logger } from '@/src/lib/logger';
import type { ChargedBreakdown } from '@/src/lib/billing/credit-manager';

export const CHAT_TURNS_COLLECTION = 'chat_turns';
/** A stop at or below this many delivered characters is refunded. */
export const ABORT_REFUND_MAX_DELIVERED_CHARS = 200;

export type TurnStatus = 'open' | 'kept' | 'refunded';

export interface TurnRecord {
  requestId: string;
  userId: string;
  charged: ChargedBreakdown;
  status: TurnStatus;
  deliveredChars: number;
  /**
   * الدور مفتوح ولم يُسجَّل خصمه بعد.
   *
   * السبب (2026-12-08): الوثيقة كانت تُكتب بعد الخصم، فإيقاف في الثانية الأولى
   * كان يجيب `not_found` لأن لا وثيقة بعد. صارت تُكتب قبله، وهذه العلامة تقول
   * إن الخصم لم يُعرف بعد، فلا يُقرأ الغياب «لا شيء خُصم».
   */
  chargePending?: boolean;
  /** لماذا لم يُخصم شيء: فشل الدفع أو رصيد غير كافٍ. */
  chargeFailed?: string;
  /**
   * الدور مفتوح على حساب الاختبار المعلن (`QA_TEST_UID`)، لا على مستخدم حقيقي.
   * تُكتب عند الإنشاء حتى يكون استثناء الفحص حقيقة في البيانات لا تخميناً من
   * التوقيتات. حساب غير هذا لا يُعلَّم أبداً.
   */
  probe?: boolean;
  /** متى وصل الخصم إلى الوثيقة: الطرف الثاني من الفجوة بين الكتابتين. */
  chargedAt?: string;
  /**
   * علامات توقيت الدور: اسم المرحلة ومتى انتهت بالمللي ثانية من بدء الطلب.
   * تُكتب عند نهاية الدور، فلا يُحتاج سجل التشغيل لقراءة أين ذهب الوقت.
   */
  stages?: Record<string, number>;
  createdAt: string;
  settledAt?: string;
  refundReason?: string;
}

/** What a claimed abort should do. `refund` is the only one that moves credits. */
export type AbortVerdict =
  | 'refund'
  | 'too_late'
  | 'already_settled'
  | 'not_found'
  | 'foreign'
  | 'error'
  /**
   * الدور مسجَّل بلا تفصيل خصم، فلا نعرف إن كان عليه خصم.
   *
   * «لا شيء خُصم» ادّعاء يحتاج دليلاً، والغياب ليس دليلاً. فلا يُردّ شيء ولا
   * يُقال إن شيئاً لم يُخصم: يُعلن الجهل ويُكتب على الوثيقة ليقرأه فحص الاتساق.
   */
  | 'charge_unknown';

async function db() {
  const { adminDb } = await import('@/src/lib/firebase-admin');
  return adminDb;
}

/** Written once, before the model is called, so a later stop has something to read. */
export async function openTurn(
  requestId: string,
  userId: string,
  // الافتراضي «لم يُخصم شيء»، لا "رسالة شهرية واحدة".
  //
  // كان الافتراضي `monthly: 1`، وهو كذب محتمل يتحرك به مال: الزائر لا محفظة له
  // ولا خصم عليه (مسار المحادثة يتخطى الخصم كله عندما `userId === 'guest-system'`)،
  // فكان سجل الزائر يقول إنه خُصم منه، ثم يقرأ زر الإيقاف أو المغسلة هذا الرقم
  // فيطلب ردّ رسالة لم تُخصم. `refundCredits` يقصّ الردّ عند حدّ الخطة، فلا
  // يُنشئ رصيداً من الهواء، لكنه يحرّك محفظة الزائر إن وُجدت. والاتجاه الآمن
  // دائماً أن نقول «لا شيء» حين لا نعرف: ردّ لا يقع خير من ردّ على خصم لم يحدث.
  charged: ChargedBreakdown = { daily: 0, monthly: 0, rollover: 0, unlimited: false },
  opts: { chargePending?: boolean; probe?: boolean } = {},
): Promise<boolean> {
  try {
    const adminDb = await db();
    await adminDb
      .collection(CHAT_TURNS_COLLECTION)
      .doc(requestId)
      .set(
        {
          requestId,
          userId,
          charged,
          status: 'open' satisfies TurnStatus,
          deliveredChars: 0,
          createdAt: new Date().toISOString(),
          ...(opts.chargePending ? { chargePending: true } : {}),
          ...(opts.probe ? { probe: true } : {}),
        },
        { merge: true },
      );
    return true;
  } catch (e) {
    logger.warn({
      msg: 'chat_turn_open_failed',
      requestId,
      error: e instanceof Error ? e.message : 'unknown',
    });
    return false;
  }
}

/**
 * الخصم وصل بعد أن كُتبت الوثيقة: يُثبَّت عليها ويُرفع العلم.
 *
 * `charged` غائب يعني أن الخصم رجع بلا تفصيل (خطة `unlimited` مثلاً): الوثيقة
 * تقول «لا شيء» صريحاً، لأن الطلب عاد ولم يخصم شيئاً.
 */
export async function noteTurnCharge(
  requestId: string,
  charged?: ChargedBreakdown,
): Promise<boolean> {
  try {
    const adminDb = await db();
    await adminDb
      .collection(CHAT_TURNS_COLLECTION)
      .doc(requestId)
      .set(
        {
          chargePending: false,
          chargedAt: new Date().toISOString(),
          ...(charged
            ? { charged }
            : { charged: { daily: 0, monthly: 0, rollover: 0, unlimited: false } }),
        },
        { merge: true },
      );
    return true;
  } catch (e) {
    logger.warn({
      msg: 'chat_turn_charge_note_failed',
      requestId,
      error: e instanceof Error ? e.message : 'unknown',
    });
    return false;
  }
}

/**
 * الخصم لم يقع: الوثيقة تقول ذلك وتُغلق، فلا تُقرأ دوراً مفتوحاً ولا دوراً
 * مسروقاً منه شيء.
 */
export async function noteChargeFailed(requestId: string, cause: string): Promise<void> {
  try {
    const adminDb = await db();
    await adminDb
      .collection(CHAT_TURNS_COLLECTION)
      .doc(requestId)
      .set(
        {
          chargePending: false,
          chargeFailed: cause,
          status: 'kept' satisfies TurnStatus,
          settledAt: new Date().toISOString(),
          refundReason: null,
        },
        { merge: true },
      );
  } catch (e) {
    logger.warn({
      msg: 'chat_turn_charge_failed_note_failed',
      requestId,
      error: e instanceof Error ? e.message : 'unknown',
    });
  }
}

/**
 * How much of the answer reached the screen. Written when the first delta goes
 * out, which is the only moment the answer starts existing for the reader.
 */
/**
 * يكتب علامات التوقيت على وثيقة الدور. لا يفشل الطلب إن فشلت: القياس مساعد،
 * وليس سبباً لإسقاط دور اكتمل.
 */
export async function noteTurnStages(
  requestId: string,
  stages: Record<string, number>,
): Promise<void> {
  if (!requestId || Object.keys(stages).length === 0) return;
  try {
    const adminDb = await db();
    await adminDb
      .collection(CHAT_TURNS_COLLECTION)
      .doc(requestId)
      .set({ stages }, { merge: true });
  } catch (e) {
    logger.warn({
      msg: 'chat_turn_stages_failed',
      requestId,
      error: e instanceof Error ? e.message : 'unknown',
    });
  }
}

export async function noteDeliveredChars(requestId: string, deliveredChars: number): Promise<void> {
  try {
    const adminDb = await db();
    await adminDb
      .collection(CHAT_TURNS_COLLECTION)
      .doc(requestId)
      .set({ deliveredChars }, { merge: true });
  } catch (e) {
    logger.warn({
      msg: 'chat_turn_delivery_note_failed',
      requestId,
      error: e instanceof Error ? e.message : 'unknown',
    });
  }
}

/**
 * The turn ended: the charge stands, or it was already refunded.
 *
 * The first terminal state wins. A stop that refunded the turn owns the record
 * from then on: the request itself keeps generating after the client leaves
 * (measured 2026-12-08: `done` at 7,499ms while the stop landed at 2.9s), and a
 * blind write here would stamp `kept` over a wallet that was given back. Returns
 * the status the record holds afterwards, or null if the write failed.
 */
export async function settleTurnRecord(
  requestId: string,
  status: Exclude<TurnStatus, 'open'>,
): Promise<TurnStatus | null> {
  try {
    const adminDb = await db();
    const ref = adminDb.collection(CHAT_TURNS_COLLECTION).doc(requestId);
    return await adminDb.runTransaction(async (tx): Promise<TurnStatus> => {
      const snap = await tx.get(ref);
      const current = snap.exists
        ? ((snap.data() as Partial<TurnRecord> | undefined)?.status ?? null)
        : null;
      if (current && current !== 'open') return current;
      tx.set(ref, { status, settledAt: new Date().toISOString() }, { merge: true });
      return status;
    });
  } catch (e) {
    logger.warn({
      msg: 'chat_turn_settle_failed',
      requestId,
      error: e instanceof Error ? e.message : 'unknown',
    });
    return null;
  }
}

/**
 * What the record says right now, or null when there is no record or it could
 * not be read. Used before a refund so the two paths that can give a credit back
 * - the stop's own claim and the request's settlement - do not both do it.
 */
export async function readTurnStatus(requestId: string): Promise<TurnStatus | null> {
  try {
    const adminDb = await db();
    const snap = await adminDb.collection(CHAT_TURNS_COLLECTION).doc(requestId).get();
    if (!snap.exists) return null;
    const status = (snap.data() as Partial<TurnRecord> | undefined)?.status;
    return typeof status === 'string' ? (status as TurnStatus) : null;
  } catch (e) {
    logger.warn({
      msg: 'chat_turn_read_failed',
      requestId,
      error: e instanceof Error ? e.message : 'unknown',
    });
    return null;
  }
}

/**
 * Undo a claim when the refund write itself failed, so the record never says
 * `refunded` while the wallet never moved.
 */
export async function releaseAbortClaim(requestId: string): Promise<void> {
  try {
    const adminDb = await db();
    await adminDb
      .collection(CHAT_TURNS_COLLECTION)
      .doc(requestId)
      .set({ status: 'open' satisfies TurnStatus, refundReason: null, settledAt: null }, { merge: true });
  } catch (e) {
    logger.warn({
      msg: 'chat_turn_abort_release_failed',
      requestId,
      error: e instanceof Error ? e.message : 'unknown',
    });
  }
}

/**
 * Decide what a stop should do, and claim it in the same transaction so two
 * stops, or a stop racing the normal settlement, cannot refund twice.
 */
export interface AbortClaim {
  verdict: AbortVerdict;
  /** What to give back, read from the record so the refund matches the charge. */
  charged?: ChargedBreakdown;
  /**
   * The charge has not been noted yet but is on its way, so this answer is
   * temporary: a stop should read again rather than give up and keep the credit.
   */
  pending?: boolean;
}

export async function claimAbort(requestId: string, userId: string): Promise<AbortClaim> {
  try {
    const adminDb = await db();
    const ref = adminDb.collection(CHAT_TURNS_COLLECTION).doc(requestId);
    return await adminDb.runTransaction(async (tx): Promise<AbortClaim> => {
      const snap = await tx.get(ref);
      if (!snap.exists) return { verdict: 'not_found' };
      const data = snap.data() as Partial<TurnRecord> | undefined;
      if (!data || data.userId !== userId) return { verdict: 'foreign' };
      if (data.status !== 'open') return { verdict: 'already_settled' };
      const delivered = typeof data.deliveredChars === 'number' ? data.deliveredChars : 0;
      if (delivered > ABORT_REFUND_MAX_DELIVERED_CHARS) return { verdict: 'too_late' };
      // الخصم لم يُسجَّل بعد: هذا يزول خلال أجزاء من الثانية، فيُعلَم بأنه مؤقت
      // كي ينتظره زر الإيقاف بدل أن يخسر الرصيد. سجل قديم بلا تفصيل لا يزول،
      // فلا يُنتظر.
      if (data.chargePending === true) return { verdict: 'charge_unknown', pending: true };
      if (!data.charged) return { verdict: 'charge_unknown' };
      tx.set(
        ref,
        {
          status: 'refunded' satisfies TurnStatus,
          refundReason: 'client_abort',
          settledAt: new Date().toISOString(),
        },
        { merge: true },
      );
      return { verdict: 'refund', charged: data.charged };
    });
  } catch (e) {
    logger.warn({
      msg: 'chat_turn_abort_claim_failed',
      requestId,
      error: e instanceof Error ? e.message : 'unknown',
    });
    return { verdict: 'error' };
  }
}
