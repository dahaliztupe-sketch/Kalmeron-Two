import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { runCouncilSafe } from '@/src/ai/panel';
import { rateLimit, rateLimitResponse } from '@/src/lib/security/rate-limit';
import { adminAuth } from '@/src/lib/firebase-admin';
import { logger } from '@/src/lib/logger';
import { resolvePlanId } from '@/src/lib/billing/authoritative-plan';
import { councilEnabled } from '@/src/lib/llm/turn-budget';
import { FIXED_COUNCIL_CREDITS } from '@/src/lib/billing/council-cost';
import { consumeGuestQuota, guestIdentity, GUEST_CAP_MESSAGES } from '@/src/lib/plan/guest-cap';
import { CreditManager, type ChargedBreakdown } from '@/src/lib/billing/credit-manager';
import { creditRefusalBody } from '@/src/lib/billing/refusal';
import { refundLogFields } from '@/src/lib/chat/refund-log';
import { geminiModel } from '@/src/lib/model-ids';
import { emptyUsage, flushUsage, GUEST_USAGE_BUCKET } from '@/src/lib/billing/route-usage';
import {
  noteChargeFailed,
  noteTurnCharge,
  openTurn,
  settleTurnRecord,
} from '@/src/lib/chat/turn-registry';

export const runtime = 'nodejs';

/**
 * The panel grants itself 45 seconds of model time (one 25-second attempt and a
 * second on the lighter model), so the function needs a ceiling above it. Without
 * this line the route runs on the platform default, which is shorter than the
 * budget it hands itself: the invocation is killed mid-request, no refund runs,
 * and the charge stays on a wallet that received nothing. Both chat routes and
 * `/api/council/stream` declare the same ceiling.
 *
 * The number has to be a literal here: Next reads this field statically.
 */
export const maxDuration = 60;

/**
 * Soft auth: derive userId from Bearer token if present so abuse is
 * traceable; fall back to "guest" with a stricter per-IP rate limit.
 * This endpoint runs the full multi-agent council, which is expensive,
 * so anonymous traffic is rate-limited more aggressively than authed.
 */
async function softAuth(req: NextRequest): Promise<{ userId: string; isGuest: boolean }> {
  const auth = req.headers.get('Authorization');
  if (auth?.startsWith('Bearer ')) {
    try {
      const dec = await adminAuth.verifyIdToken(auth.slice(7).trim());
      return { userId: dec.uid, isGuest: false };
    } catch {
      /* fall through */
    }
  }
  return { userId: 'guest', isGuest: true };
}

const bodySchema = z.object({
  agentName: z.string().min(1).max(64).default('general-chat'),
  agentDisplayNameAr: z.string().max(64).optional(),
  agentRoleAr: z
    .string()
    .min(1)
    .max(500)
    .default('المستشار الاستراتيجي العام لرواد الأعمال المصريين'),
  message: z.string().min(2).max(4000),
  uiContext: z.record(z.string(), z.unknown()).optional(),
  draft: z.string().max(8000).optional(),
  /** UX-driven mode: 'fast' skips the router for sub-3s replies. */
  mode: z.enum(['fast', 'deep']).optional(),
});

/**
 * POST /api/council
 * نقطة اختبار وتجربة "مجلس الإدارة الافتراضي" مباشرةً.
 * تُرجع المخرج المنظّم + Markdown + معلومات التداول الداخلي.
 */
export async function POST(req: NextRequest) {
  const { userId, isGuest } = await softAuth(req);
  const rl = rateLimit(req, {
    limit: isGuest ? 3 : 10,
    windowMs: 60_000,
    userId: isGuest ? undefined : userId,
    scope: isGuest ? 'guest' : 'user',
  });
  if (!rl.success) return rateLimitResponse();
  if (isGuest) {
    logger.warn({ event: 'council_guest_call', path: '/api/council' }, 'council_guest_call');
  }

  // A guest has no wallet, so the only bound used to be the in-memory per-IP
  // limiter. This route now draws on the same Firestore daily council counter as
  // `/api/council/stream`, and it fails closed like the other anonymous surfaces.
  if (isGuest && !(await consumeGuestQuota(new Date(), 'councils', guestIdentity(req)))) {
    return NextResponse.json(
      { error: 'guest_cap', message: GUEST_CAP_MESSAGES.councils },
      { status: 429 },
    );
  }

  // اللجنة مغلقة افتراضياً: مسار مغلق برسالة صريحة، لا خطأ خادم.
  if (!councilEnabled()) {
    return NextResponse.json(
      {
        error: 'council_disabled',
        message: 'المجلس غير مُفعَّل حالياً. يمكنك متابعة العمل مع المساعد العادي كما هو.',
      },
      { status: 503 },
    );
  }

  // The body is read and validated BEFORE the charge. It used to be read after,
  // so a malformed body - a wrong field, a missing message - was answered with a
  // 400 after three credits had already left the wallet, and nothing gave them
  // back: a request that produced no council at all still cost the panel price.
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid body', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const body = parsed.data;

  // This route runs the fixed multi-expert panel for one request, so it charges
  // the flat panel price from `council-cost.ts` - not the per-agent price the
  // dynamic `/api/council/stream` charges, and not the old env-tunable
  // per-turn knob that used to price a whole council off one number.
  //
  // The charge is also written down before it is taken, so an invocation killed
  // by the platform deadline leaves a record the stale-turn sweeper can close.
  // Without it the credits were gone and nothing knew about them.
  const turnId = `council-panel-${randomUUID()}`;
  let councilCharge: { manager: CreditManager; charged: ChargedBreakdown } | null = null;
  let chargedCredits = FIXED_COUNCIL_CREDITS;
  if (!isGuest) {
    await openTurn(turnId, userId, undefined, { chargePending: true });
    // The plan is read for the log line only; a failure here must not stop the
    // request, because the charge below reads the wallet itself and throws the
    // same typed error if it cannot.
    const plan = await resolvePlanId(userId).catch(() => null);
    const credits = FIXED_COUNCIL_CREDITS;
    chargedCredits = credits;
    const creditManager = new CreditManager(userId);
    // The wallet may be unreadable rather than empty: `getUserPlanId` now throws
    // instead of answering "free", and so does this charge. That is a 503, not a
    // 402 - the balance was never checked, so claiming it is exhausted would be
    // wrong, and serving the answer anyway would be a free one.
    let creditResult: Awaited<ReturnType<CreditManager['consumeCredits']>>;
    try {
      creditResult = await creditManager.consumeCredits(credits, 'Council', geminiModel('flash'), 0, undefined, turnId);
    } catch (e) {
      logger.error({
        msg: 'council_charge_failed',
        userId,
        err: e instanceof Error ? e.message : 'unknown',
      });
      await noteChargeFailed(turnId, 'billing_unavailable');
      return NextResponse.json(
        {
          error: 'billing_unavailable',
          code: 'billing_unavailable',
          message: 'تعذّر التحقق من رصيدك الآن، فلم يبدأ المجلس. أعد المحاولة بعد قليل، ولن يُخصم منك شيء.',
          retryable: true,
        },
        { status: 503, headers: { 'Retry-After': '30' } },
      );
    }
    logger.info({
      msg: 'council_credits',
      userId,
      plan: plan?.planId ?? null,
      credits,
      allowed: creditResult.success,
      resetsAt: creditResult.resetsAt,
    });
    if (!creditResult.success) {
      await noteChargeFailed(turnId, 'credits_exhausted');
      // جسم واحد للرفض في كل المسارات. انظر src/lib/billing/refusal.ts.
      return NextResponse.json(creditRefusalBody(creditResult), { status: 402 });
    }
    if (creditResult.charged) councilCharge = { manager: creditManager, charged: creditResult.charged };
    // The charge reaches the record before any model call, so a turn that dies
    // later is closed with the amount that actually left the wallet.
    await noteTurnCharge(turnId, creditResult.charged ?? undefined);
  }

  // استهلاك المجلس يُكتب في `usage_daily` بعد الردّ: مسار المحادثة وحده كان
  // يكتب، فكان كل ما يستهلكه المجلس غائباً عن المجموع اليومي.
  const usage = emptyUsage();
  const { markdown, result, error } = await runCouncilSafe(
    {
      agentName: body.agentName,
      agentDisplayNameAr: body.agentDisplayNameAr,
      agentRoleAr: body.agentRoleAr,
      userMessage: body.message,
      uiContext: body.uiContext,
      draft: body.draft,
      mode: body.mode,
    },
    usage,
  );
  await flushUsage(isGuest ? GUEST_USAGE_BUCKET : userId, usage);

  if (error && !result) {
    // مجلس فشل بلا جواب: يُرجع ما خُصم، فلا يُحسب على المستخدم مجلس لم يجبه.
    if (councilCharge) {
      try {
        const refundResult = await councilCharge.manager.refundCredits(councilCharge.charged, 'council_failed', turnId);
        const refund = refundLogFields(councilCharge.charged, refundResult);
        if (refund.anomaly) {
          logger.error({ msg: 'council_credits_refund_wallet_missing', userId, ...refund });
        } else {
          logger.info({ msg: 'council_credits_refunded', userId, credits: chargedCredits, ...refund });
        }
        // The refund moved, so the record says so. A refund that threw leaves the
        // record open for the sweeper instead of claiming a refund that did not
        // happen.
        if (!isGuest) await settleTurnRecord(turnId, 'refunded');
      } catch (refundError) {
        logger.error({
          msg: 'council_credits_refund_failed',
          userId,
          credits: chargedCredits,
          cause: refundError instanceof Error ? refundError.message : String(refundError),
        });
      }
    } else if (!isGuest) {
      // No breakdown came back, so nothing was deducted (an unlimited plan). The
      // record closes without claiming a refund that never happened.
      await settleTurnRecord(turnId, 'kept');
    }
    return NextResponse.json({ markdown, error }, { status: 502 });
  }

  if (!isGuest) await settleTurnRecord(turnId, 'kept');

  return NextResponse.json({
    markdown,
    output: result?.output,
    meta: result?.meta,
  });
}
