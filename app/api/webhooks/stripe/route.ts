/**
 * /api/webhooks/stripe — verified Stripe webhook handler.
 *
 * P0-1 from Virtual Boardroom 201 (Andreessen + Schneier seats).
 *
 * Single source of truth for entitlements. No client path is allowed
 * to grant a paid plan; only this endpoint can write `users/{uid}.plan`
 * and `user_credits/{uid}` for non-free tiers.
 *
 * Verifies the `Stripe-Signature` header using STRIPE_WEBHOOK_SECRET.
 */
import { NextRequest } from 'next/server';
import Stripe from 'stripe';
import { adminDb } from '@/src/lib/firebase-admin';
import { getPlan, hasStripePriceMap, planFromStripePriceId, type PlanId } from '@/src/lib/billing/plans';
import { applyPlanToUser } from '@/src/lib/billing/apply-plan';
import { rewardReferrerOnUpgrade } from '@/src/lib/referrals/manager';
import { toErrorMessage } from '@/src/lib/errors/to-message';
import { rateLimit, rateLimitResponse } from '@/src/lib/security/rate-limit';
import { logger } from '@/src/lib/logger';
import {
  sendSubscriptionConfirmation,
  sendAnnualRenewalConfirmation,
} from '@/src/lib/notifications/email';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const stripeSecret = process.env.STRIPE_SECRET_KEY;
const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
const stripe = stripeSecret ? new Stripe(stripeSecret, { apiVersion: '2026-11-18.endive' }) : null;

/**
 * حجز أقدم من هذا يُعدّ مهجوراً: العملية التي أخذته ماتت قبل أن تُتمّ الحدث،
 * فتُترك المحاولة التالية تعالجه بدل أن يُجاب `dedup` إلى الأبد.
 */
const STALE_CLAIM_MS = 10 * 60_000;

/** Resolve user email for notification sending */
async function getUserEmail(userId: string): Promise<string | null> {
  try {
    const { adminAuth } = await import('@/src/lib/firebase-admin');
    const userRecord = await adminAuth.getUser(userId);
    return userRecord.email ?? null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, { limit: 600, windowMs: 60_000 });
  if (!rl.success) return rateLimitResponse();

  const sig = req.headers.get('stripe-signature');
  if (!sig) return new Response('Missing signature', { status: 400 });

  if (!stripe || !webhookSecret) {
    return new Response('Stripe webhook not configured', { status: 503 });
  }

  const rawBody = await req.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret);
  } catch (err: unknown) {
    const msg = toErrorMessage(err);
    logger.error({ event: 'stripe_webhook_sig_failed', error: msg });
    return new Response(`Webhook Error: ${msg}`, { status: 400 });
  }

  // Idempotency guard: dedupe by event.id in `stripe_events` collection.
  //
  // الوثيقة إعلان حجز لا إيصال: تُكتب قبل العمل حتى لا يعالج تسليم متزامن
  // الحدث مرتين، وتُحذف إن فشل العمل بعده. Stripe يعيد المحاولة ثلاثة أيام،
  // ومحاولة تجد الحجز قائماً كانت تُجاب `dedup` بينما خطة العميل لم تُطبَّق
  // أصلاً: مالٌ دُفع والتزام لم يصل.
  const eventRef = adminDb.collection('stripe_events').doc(event.id);
  // الحجز داخل معاملة: قراءة ثم كتابة منفصلتان تتركان نافذة، وتسليم متزامن
  // لنفس الحدث (Stripe يعيد الإرسال أثناء مهلة، وأكثر من نسخة تعمل) يقرأ
  // الاثنان «لا حجز» فيمرّان معاً: خطة مرتين ومكافأة مرتين.
  const claimed = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(eventRef);
    if (snap.exists) {
      const claim = snap.data() as { status?: string; createdAt?: number } | undefined;
      // وثائق كُتبت قبل هذا التغيير بلا `status`: وجودها كان يعني «تمّت».
      const status = claim?.status ?? 'done';
      const staleClaim =
        status === 'processing' && Date.now() - (claim?.createdAt ?? 0) > STALE_CLAIM_MS;
      if (!staleClaim) return false;
      // حجز بهذا العمر يعني أن العملية ماتت في منتصف الحدث: المحاولة تأخذه.
      logger.warn({ event: 'stripe_webhook_stale_claim', id: event.id, type: event.type });
    }
    tx.set(
      eventRef,
      { type: event.type, status: 'processing', createdAt: Date.now() },
      { merge: true },
    );
    return true;
  });
  if (!claimed) return Response.json({ ok: true, dedup: true });

  try {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        const s = event.data.object as Stripe.Checkout.Session;
        const uid = s.metadata?.firebaseUid as string | undefined;

        // الخطة من سعر Stripe نفسه لا من المتاديتا: المتاديتا يكتبها من ينشئ
        // الجلسة، فلا تصلح مرجعاً لسعر. السعر يُقرأ من عناصر الجلسة، وإن لم
        // تكن في الحدث تُقرأ من Stripe مباشرة.
        const lineItemPrice = (s.line_items?.data?.[0] as { price?: { id?: string } } | undefined)?.price?.id;
        let resolved = lineItemPrice ? planFromStripePriceId(lineItemPrice) : null;
        if (!resolved && stripe) {
          try {
            const full = await stripe.checkout.sessions.retrieve(s.id, {
              expand: ['line_items.data.price'],
            });
            const priceId = (full.line_items?.data?.[0] as { price?: { id?: string } } | undefined)?.price?.id;
            resolved = priceId ? planFromStripePriceId(priceId) : null;
          } catch (e) {
            logger.error({ event: 'stripe_session_retrieve_failed', id: event.id, error: toErrorMessage(e) });
          }
        }

        let planId: PlanId;
        let cycle: 'monthly' | 'annual';
        if (resolved) {
          planId = resolved.planId;
          cycle = resolved.cycle;
        } else if (!hasStripePriceMap()) {
          // نشر بلا خريطة أسعار: لا مرجع على الخادم أصلاً، فالمتاديتا آخر إشارة
          // متاحة - ويُسجَّل التحذير حتى لا يمرّ صامتاً.
          planId = (s.metadata?.planId as PlanId) || 'pro';
          cycle = (s.metadata?.cycle as 'monthly' | 'annual') || 'monthly';
          logger.warn({ event: 'stripe_price_map_missing', id: event.id, planId });
        } else {
          // خريطة موجودة والسعر غير معروف: لا منح. خطأ إعداد لا يُترجم إلى خطة.
          logger.error({
            event: 'stripe_plan_unresolved',
            id: event.id,
            uid: uid ?? null,
            priceId: lineItemPrice ?? null,
          });
          break;
        }
        // `completed` يعني أن الجلسة انتهت، لا أن المال وصل: بطاقات وطرق دفع
        // مؤجّلة (تحويل بنكي، محافظ) تُكمل الجلسة و`payment_status` ما زال
        // `unpaid`، والمال يوصل بعدها أو لا يوصل. المنح ينتظر الدفع، والحدث
        // `async_payment_succeeded` هو الذي يحمله.
        const settled = s.payment_status === 'paid' || s.payment_status === 'no_payment_required';
        if (uid && !settled) {
          logger.warn({ event: 'stripe_checkout_not_settled', id: event.id, payment_status: s.payment_status });
        }
        if (uid && settled) {
          await applyPlanToUser(uid, planId);
          if (planId !== 'free') {
            await rewardReferrerOnUpgrade(uid).catch(() => {});
          }
          // Send subscription confirmation email (best-effort)
          const email = await getUserEmail(uid).catch(() => null);
          if (email) {
            const plan = getPlan(planId);
            const amountTotal = s.amount_total ?? 0;
            const currency = s.currency?.toUpperCase() ?? 'USD';
            const amountFormatted = `${(amountTotal / 100).toFixed(2)} ${currency}`;
            await sendSubscriptionConfirmation(email, plan.nameAr, cycle, amountFormatted).catch(() => {});
          }
        }
        break;
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const sub = event.data.object as Stripe.Subscription;
        const uid = (sub.metadata?.firebaseUid as string)
          || await uidFromCustomer(sub.customer as string);
        if (!uid) break;
        const item = sub.items?.data?.[0];
        const priceId = item?.price?.id;
        const lookup = priceId ? planFromStripePriceId(priceId) : null;
        const planId: PlanId = lookup?.planId
          ?? ((sub.metadata?.planId as PlanId) || 'pro');
        const cycle = lookup?.cycle ?? (sub.metadata?.cycle as 'monthly' | 'annual') ?? 'monthly';
        const isActive = sub.status === 'active' || sub.status === 'trialing';
        await applyPlanToUser(uid, isActive ? planId : 'free');
        if (isActive && planId !== 'free') {
          await rewardReferrerOnUpgrade(uid).catch(() => {});

          // Send annual renewal confirmation only on true renewal events —
          // i.e. when current_period_end has advanced relative to the previous value.
          // This avoids sending the email on metadata/quantity-only updates.
          if (event.type === 'customer.subscription.updated' && cycle === 'annual') {
            const prevAttr = (event.data.previous_attributes as Record<string, unknown> | undefined);
            const prevPeriodEnd = prevAttr?.['current_period_end'] as number | undefined;
            const sub2 = sub as unknown as { current_period_end?: number };
            const newPeriodEnd = sub2.current_period_end;
            const isRenewal = typeof prevPeriodEnd === 'number'
              && typeof newPeriodEnd === 'number'
              && newPeriodEnd > prevPeriodEnd;
            if (isRenewal) {
              const email = await getUserEmail(uid).catch(() => null);
              if (email) {
                const plan = getPlan(planId);
                const renewalDate = new Date(newPeriodEnd * 1000).toLocaleDateString('ar-EG', {
                  year: 'numeric', month: 'long', day: 'numeric',
                });
                await sendAnnualRenewalConfirmation(email, plan.nameAr, renewalDate).catch(() => {});
              }
            }
          }
        }
        break;
      }
      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription;
        const uid = (sub.metadata?.firebaseUid as string)
          || await uidFromCustomer(sub.customer as string);
        if (uid) await applyPlanToUser(uid, 'free');
        break;
      }
      case 'checkout.session.async_payment_failed': {
        // الدفع المؤجّل فشل: الجلسة اكتملت سابقاً ولم يُمنح شيء، ويُسجَّل الحدث
        // حتى يظهر في التدقيق بدل أن يمرّ صامتاً.
        const s = event.data.object as Stripe.Checkout.Session;
        logger.warn({
          event: 'stripe_async_payment_failed',
          id: event.id,
          uid: (s.metadata?.firebaseUid as string | undefined) ?? null,
        });
        break;
      }
      case 'invoice.payment_failed': {
        const inv = event.data.object as Stripe.Invoice;
        const uid = await uidFromCustomer(inv.customer as string);
        if (uid) {
          await adminDb.collection('users').doc(uid).set(
            { paymentFailedAt: Date.now() },
            { merge: true },
          );
        }
        break;
      }
      case 'charge.refunded':
      case 'charge.dispute.created':
      case 'charge.dispute.funds_withdrawn': {
        // سياسة مبدئية: لا تخفيض تلقائي على استرداد أو اعتراض.
        //
        // إزالة صلاحية عميل تلقائياً بسبب اعتراض قد تضر عميلاً حقيقياً (اعتراض
        // بنكي على بطاقة مسروقة يصل قبل أن يكلّم العميل أحداً). فالحادثة
        // تُسجَّل، والدفعة تُعلَّم معكوسة، وتُحوَّل لمراجعة بشرية - ولا يتغيّر
        // شيء في خطة المستخدم هنا.
        const obj = event.data.object as { id?: string; payment_intent?: string; amount?: number; currency?: string; customer?: string };
        const uid = obj.customer ? await uidFromCustomer(obj.customer as string) : null;
        const reviewRef = adminDb.collection('admin_review').doc(`${event.type.replace(/\./g, '_')}_${event.id}`);
        await reviewRef.set(
          {
            kind: event.type,
            eventId: event.id,
            uid,
            providerObjectId: obj.id ?? null,
            paymentIntent: obj.payment_intent ?? null,
            amount: obj.amount ?? null,
            currency: obj.currency ?? null,
            status: 'open',
            policy: 'no_automatic_downgrade',
            createdAt: new Date().toISOString(),
          },
          { merge: true },
        );
        if (uid) {
          await adminDb.collection('users').doc(uid).set(
            { paymentReversedAt: Date.now(), paymentReversedReason: event.type },
            { merge: true },
          );
        }
        logger.warn({ event: 'stripe_payment_reversed_for_review', id: event.id, type: event.type, uid });
        break;
      }
      default:
        break;
    }
  } catch (err: unknown) {
    logger.error({ event: 'stripe_webhook_handler_failed', type: event.type, error: toErrorMessage(err) });
    // يُطلق الحجز حتى تعالج المحاولة القادمة الحدث فعلاً. بقاؤه يعني أن خطأً
    // عابراً واحداً يحوّل حدثاً مدفوعاً إلى حدث ضائع إلى الأبد.
    await eventRef.delete().catch(() => {});
    return new Response('Handler failed', { status: 500 });
  }

  await eventRef.set({ status: 'done', completedAt: Date.now() }, { merge: true });
  return Response.json({ ok: true });
}

async function uidFromCustomer(customerId: string): Promise<string | null> {
  if (!customerId) return null;
  const snap = await adminDb
    .collection('users')
    .where('stripeCustomerId', '==', customerId)
    .limit(1)
    .get();
  return snap.empty ? null : snap.docs[0]!.id;
}
