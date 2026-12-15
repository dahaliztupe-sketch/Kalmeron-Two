/**
 * POST /api/billing/fawry/webhook
 *
 * Fawry's server-to-server callback. Re-verifies the signature, then grants
 * the entitlement (sets the user's plan + records the payment).
 *
 * This is the SOLE path that grants paid plans. Never trust the client.
 *
 * Configure the URL in your Fawry Merchant Portal:
 *   https://YOUR_DOMAIN/api/billing/fawry/webhook
 */
import { NextRequest } from 'next/server';
import { adminDb } from '@/src/lib/firebase-admin';
import {
  buildCallbackSignature,
  fawryConfigProblem,
  getFawryConfig,
  signatureMatches,
} from '@/src/lib/billing/fawry/client';
import { applyPlanToUser } from '@/src/lib/billing/apply-plan';
import { getPlan, type PlanId } from '@/src/lib/billing/plans';
import { rewardReferrerOnUpgrade } from '@/src/lib/referrals/manager';
import { rateLimit, rateLimitResponse } from '@/src/lib/security/rate-limit';
import { sendSubscriptionConfirmation } from '@/src/lib/notifications/email';
import { logger } from '@/src/lib/logger';

export const runtime = 'nodejs';

interface FawryCallback {
  requestId?: string;
  fawryRefNumber: string;
  merchantRefNumber: string;
  customerMobile?: string;
  customerMail?: string;
  paymentAmount: number;
  orderAmount: number;
  fawryFees?: number;
  shippingFees?: number;
  orderStatus: string;
  paymentMethod: string;
  paymentTime?: number;
  customerProvider?: string;
  customerName?: string;
  paymentRefrenceNumber?: string;
  messageSignature?: string;
}

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, { limit: 600, windowMs: 60_000 });
  if (!rl.success) return rateLimitResponse();

  const problem = fawryConfigProblem();
  if (problem !== null) {
    // لا نمنح خطة على إعداد ناقص: غياب المفتاح يعني توقيعاً لا يمكن التحقق منه،
    // وعنوان تجريبي في الإنتاج يعني مالاً وهمياً مقابل خطة حقيقية.
    logger.error({ msg: 'fawry_webhook_not_configured', problem });
    return Response.json({ error: 'Fawry not configured', problem }, { status: 503 });
  }
  const cfg = getFawryConfig();

  let payload: FawryCallback;
  try {
    payload = (await req.json()) as FawryCallback;
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  if (!payload.fawryRefNumber || !payload.merchantRefNumber || !payload.messageSignature) {
    return Response.json({ error: 'Missing fields' }, { status: 400 });
  }

  const expected = buildCallbackSignature({
    fawryRefNumber: payload.fawryRefNumber,
    merchantRefNum: payload.merchantRefNumber,
    paymentAmount: payload.paymentAmount,
    orderAmount: payload.orderAmount,
    orderStatus: payload.orderStatus,
    paymentMethod: payload.paymentMethod,
    paymentRefrenceNumber: payload.paymentRefrenceNumber,
    // البوابة أعلاه تضمن وجود المفتاح؛ التأكيد هنا يضيّق النوع فقط.
    secureKey: cfg.secureKey as string,
  });
  if (!signatureMatches(expected, payload.messageSignature)) {
    logger.warn({ msg: 'fawry_webhook_bad_signature', merchantRefNumber: payload.merchantRefNumber });
    return Response.json({ error: 'Invalid signature' }, { status: 401 });
  }

  const orderRef = adminDb.collection('fawry_orders').doc(payload.merchantRefNumber);

  // المطالبة بالطلب داخل معاملة واحدة.
  //
  // كانت القراءة ثم الكتابة منفصلتين: نداءان متزامنان (أو إعادة إرسال أثناء
  // الأول) يقرآن `status !== 'paid'` معاً، فيمرّان معاً، فتُطبَّق الخطة مرتين
  // ويُمنح المُحيل مكافأته مرتين. الآن واحد فقط ينتقل بالطلب إلى `paid`،
  // والآخر يجد الحالة ويخرج.
  type Claim =
    | { kind: 'unknown' }
    | { kind: 'already_paid' }
    | { kind: 'not_paid'; status: string }
    | { kind: 'amount_mismatch' }
    | { kind: 'claimed'; userId: string; planId: PlanId; cycle: 'monthly' | 'annual'; userEmail: string | null };

  const claim = await adminDb.runTransaction(async (tx): Promise<Claim> => {
    const snap = await tx.get(orderRef);
    if (!snap.exists) return { kind: 'unknown' };
    const order = snap.data()!;
    if (order.status === 'paid') return { kind: 'already_paid' };

    if (payload.orderStatus !== 'PAID') {
      tx.update(orderRef, {
        status: payload.orderStatus.toLowerCase(),
        lastCallbackAt: new Date().toISOString(),
        lastCallbackPayload: payload as unknown as Record<string, unknown>,
      });
      return { kind: 'not_paid', status: payload.orderStatus };
    }

    // المقارنة بالمبلغ المدفوع فعلاً (`paymentAmount`)، لا بالمبلغ المعلن في
    // الطلب (`orderAmount`): الأول هو ما وصل، والثاني رقم يرسله الطرف الآخر عن
    // نفسه. طلب يقول 199 ودفع 1 كان يمرّ لأن الرقمين المعلنين متساويان.
    if (Math.abs((order.amountEgp as number) - payload.paymentAmount) > 0.01) {
      tx.update(orderRef, {
        status: 'amount_mismatch',
        mismatchPayload: payload as unknown as Record<string, unknown>,
      });
      return { kind: 'amount_mismatch' };
    }

    tx.update(orderRef, {
      status: 'paid',
      paidAt: new Date().toISOString(),
      callbackPayload: payload as unknown as Record<string, unknown>,
    });
    return {
      kind: 'claimed',
      userId: order.userId as string,
      planId: order.planId as PlanId,
      cycle: order.cycle as 'monthly' | 'annual',
      userEmail: (order.userEmail as string | null) ?? null,
    };
  });

  if (claim.kind === 'unknown') return Response.json({ error: 'Unknown order' }, { status: 404 });
  if (claim.kind === 'already_paid') return Response.json({ ok: true, idempotent: true });
  if (claim.kind === 'not_paid') return Response.json({ ok: true, status: claim.status });
  if (claim.kind === 'amount_mismatch') return Response.json({ error: 'Amount mismatch' }, { status: 400 });

  const { userId, planId, cycle, userEmail } = claim;
  const periodMs = cycle === 'annual' ? 365 * 24 * 60 * 60 * 1000 : 30 * 24 * 60 * 60 * 1000;
  const renewsAt = new Date(Date.now() + periodMs).toISOString();

  // Apply plan to both users and user_credits via shared helper
  await applyPlanToUser(userId, planId);

  // Record payment + update order status + store extra plan metadata
  const paymentBatch = adminDb.batch();
  paymentBatch.set(adminDb.collection('users').doc(userId), {
    planId,
    planCycle: cycle,
    planRenewsAt: renewsAt,
    planUpdatedAt: new Date().toISOString(),
    lastPaymentMethod: 'fawry',
  }, { merge: true });
  paymentBatch.set(adminDb.collection('payments').doc(`fawry_${payload.merchantRefNumber}`), {
    userId,
    provider: 'fawry',
    providerRef: payload.fawryRefNumber,
    merchantRef: payload.merchantRefNumber,
    planId,
    cycle,
    amountEgp: payload.orderAmount,
    paidAt: new Date().toISOString(),
    paymentMethod: payload.paymentMethod,
  });
  await paymentBatch.commit();

  // Reward referrer (idempotent)
  if (planId !== 'free') {
    await rewardReferrerOnUpgrade(userId).catch(() => {});
  }

  // Send subscription confirmation email (best-effort)
  if (userEmail) {
    const plan = getPlan(planId);
    const amountFormatted = `${payload.orderAmount.toFixed(2)} ج.م`;
    await sendSubscriptionConfirmation(userEmail, plan.nameAr, cycle, amountFormatted).catch(() => {});
  }

  return Response.json({ ok: true, granted: true, planId });
}
