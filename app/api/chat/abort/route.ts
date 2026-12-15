/**
 * The stop button, declared by the client in its own request.
 *
 * Why a separate request: a stop cannot be observed from inside the chat
 * request. Measured on production (2026-12-08), the invocation is torn down
 * when the client disconnects, so the refund in the stream's cancel callback
 * never ran and neither did anything wired to `req.signal`. A new request does
 * reach a live instance, and it reads the record the chat request wrote when it
 * charged (see `turn-registry.ts`).
 *
 * The rule is the one already decided: refund a stop that landed before 200
 * characters of answer were delivered, keep the charge after that, and never
 * refund twice.
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/src/lib/firebase-admin';
import { CreditManager } from '@/src/lib/billing/credit-manager';
import { createRequestLogger } from '@/src/lib/logger';
import { releaseAbortClaim } from '@/src/lib/chat/turn-registry';
import { claimAbortWithWait } from '@/src/lib/chat/abort-wait';
import { refundLogFields } from '@/src/lib/chat/refund-log';
import {
  abortChargeUnknownBody,
  abortErrorBody,
  abortNoRefundBody,
  abortRefundBody,
} from '@/src/lib/chat/abort-response';
import { mirrorTurnCostOutcome } from '@/src/lib/llm/turn-cost';
import { rateLimitAgent, rateLimitResponse } from '@/src/lib/security/rate-limit';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const requestId = req.headers.get('X-Request-ID') || crypto.randomUUID();
  const log = createRequestLogger(requestId);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  let userId: string;
  try {
    const decoded = await adminAuth.verifyIdToken(authHeader.slice('Bearer '.length));
    userId = decoded.uid;
  } catch {
    return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 });
  }

  const rl = rateLimitAgent(userId, 'chat_abort', { limit: 20, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse();

  const body = (await req.json().catch(() => null)) as { requestId?: unknown } | null;
  const turnId = typeof body?.requestId === 'string' ? body.requestId : '';
  if (!turnId) {
    return NextResponse.json({ error: 'requestId required' }, { status: 400 });
  }

  // الإيقاف يصل أحياناً قبل أن يكتب طلب المحادثة وثيقته: قياس 2026-12-08 على
  // الإنتاج، إيقاف في 1.2 ثانية أجاب not_found وبقي الرصيد مخصوماً. نُعيد
  // القراءة داخل حدّ صارم (ثانية واحدة في أسوأ الحالات) ثم نقول ما وجدناه.
  const claim = await claimAbortWithWait(turnId, userId);
  const verdict = claim.verdict;
  if (claim.attempts > 1) {
    log.info({
      msg: 'chat_abort_waited_for_record',
      turnId,
      attempts: claim.attempts,
      waitedMs: claim.waitedMs,
      verdict,
    });
  }

  if (verdict === 'charge_unknown') {
    // لا نُردّ على تفصيل لم يُسجَّل، ولا نقول «لا شيء خُصم»: نقول إننا لا نعرف.
    // الخلل يُكتب على وثيقة الدور، فيراه فحص الاتساق بدل أن يبقى في سطر سجل.
    log.error({ msg: 'credits_refund_charge_unknown', reason: 'client_abort', userId, turnId });
    try {
      await mirrorTurnCostOutcome(turnId, 'refunded', {
        refundReason: 'client_abort',
        refundAnomaly: 'charge_unknown',
      });
    } catch (e) {
      log.warn({
        msg: 'turn_cost_mirror_failed',
        reason: 'client_abort',
        turnId,
        error: e instanceof Error ? e.message : 'unknown',
      });
    }
    return NextResponse.json(abortChargeUnknownBody());
  }

  if (verdict !== 'refund') {
    // Nothing moves. `too_late` and `already_settled` are the normal answers for
    // a stop after the answer arrived or a second press of the same button.
    log.info({ msg: 'chat_abort_no_refund', verdict, turnId, userId });
    return NextResponse.json(abortNoRefundBody(verdict));
  }

  try {
    // الافتراضي «لا شيء» لا «رسالة شهرية»: سجل قديم بلا تفصيل خصم لا يجوز أن
    // يفتح ردّاً على محفظة. `refundCredits` يتجاهل صفراً، فالاتجاه الآمن هو هذا.
    const charged = claim.charged ?? { daily: 0, monthly: 0, rollover: 0, unlimited: false };
    const refundResult = await new CreditManager(userId).refundCredits(charged, 'client_abort', turnId);
    // السطر يوصف الحركة لا الطلب: `refundCredits` تُرجع ما تحرّك فعلاً.
    const refund = refundLogFields(charged, refundResult);
    if (refund.anomaly) {
      // محفظة يجب أن توجد ولم توجد: ليست «رُدّ صفراً»، بل خلل له سطره واسمه،
      // ويُكتب على وثيقة الدور ليقرأه فحص الاتساق.
      log.error({ msg: 'credits_refund_wallet_missing', reason: 'client_abort', userId, turnId, ...refund });
    } else if (refund.nothingToRefund) {
      log.info({ msg: 'credits_refund_skipped', reason: 'client_abort', userId, turnId, ...refund });
    } else {
      log.info({ msg: 'credits_refunded', reason: 'client_abort', userId, turnId, ...refund });
    }
    // سجل التكلفة يُسوّى هنا أيضاً: هذا الطلب هو آخر من يعرف أن الدور انتهى،
    // والاستدعاء الذي فتحه ميت. بلا هذا السطر يبقى الناتج `open` في `turn_costs`
    // فيُعدّ في تدقيق اليوم دوراً مهجوراً إلى الأبد (ظاهرة 2026-12-08).
    try {
      await mirrorTurnCostOutcome(turnId, 'refunded', {
        refundReason: 'client_abort',
        ...(refund.anomaly ? { refundAnomaly: refund.anomaly } : {}),
      });
    } catch (e) {
      log.warn({
        msg: 'turn_cost_mirror_failed',
        reason: 'client_abort',
        turnId,
        error: e instanceof Error ? e.message : 'unknown',
      });
    }
    // `refunded: true` alone used to cover both "a credit came back" and "nothing
    // stood to be refunded". The body now carries what moved and which case it was.
    return NextResponse.json(abortRefundBody(refund));
  } catch (e) {
    // The claim said "refunded" and the wallet did not move. Put the record back
    // so the state on disk does not claim a refund that never happened.
    await releaseAbortClaim(turnId);
    log.error({
      msg: 'credits_refund_failed',
      reason: 'client_abort',
      userId,
      turnId,
      error: e instanceof Error ? e.message : 'unknown',
    });
    return NextResponse.json(abortErrorBody(), { status: 503 });
  }
}
