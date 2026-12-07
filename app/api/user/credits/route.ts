import { NextRequest } from 'next/server';
import { adminAuth, adminDb } from '@/src/lib/firebase-admin';
import { getPlan, type PlanId } from '@/src/lib/billing/plans';
import { pickPlanId } from '@/src/lib/billing/plan-source';
import { balanceView } from '@/src/lib/billing/balance-view';
import { toErrorMessage } from '@/src/lib/errors/to-message';
import { rateLimit, rateLimitResponse } from '@/src/lib/security/rate-limit';
import type { Timestamp } from 'firebase-admin/firestore';

export const runtime = 'nodejs';

function toIso(ts: Timestamp | undefined | null): string | null {
  if (!ts || typeof ts.toDate !== 'function') return null;
  return ts.toDate().toISOString();
}

export async function GET(req: NextRequest) {
  const rl = rateLimit(req, { limit: 60, windowMs: 60_000 });
  if (!rl.success) return rateLimitResponse();

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const token = authHeader.split(' ')[1];
  let userId: string;
  try {
    const decoded = await adminAuth.verifyIdToken(token!);
    userId = decoded.uid;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid token' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const [walletDoc, userDoc] = await Promise.all([
      adminDb.collection('user_credits').doc(userId).get(),
      adminDb.collection('users').doc(userId).get(),
    ]);
    // `users/{uid}.plan` is client-writable, so it is only trusted when the
    // server-written `planUpdatedAt` marker is present. See plan-source.ts and authoritative-plan.ts.
    const walletData = walletDoc.data() as { plan?: unknown } | undefined;
    const userData = (userDoc.data() ?? {}) as Record<string, unknown>;
    const planDecision = pickPlanId({
      walletPlan: walletData?.plan,
      userPlan: userData['plan'],
      hasServerMarker: Boolean(userData['planUpdatedAt']),
    });
    if (planDecision.mismatch) {
      const { logger } = await import('@/src/lib/logger');
      logger.warn({
        msg: 'plan_mismatch',
        userId,
        walletPlan: walletData?.plan,
        userPlan: userData['plan'],
        chosen: planDecision.planId,
      });
    }
    const userPlanId = planDecision.planId;
    const userPlan = getPlan(userPlanId);

    if (!walletDoc.exists) {
      const now = Date.now();
      return new Response(
        JSON.stringify({
          plan: userPlan.id,
          planName: userPlan.nameAr,
          dailyBalance: userPlan.dailyCredits,
          monthlyBalance: userPlan.monthlyCredits,
          rolledOverCredits: 0,
          dailyLimit: userPlan.dailyCredits,
          monthlyLimit: userPlan.monthlyCredits,
          unlimited: userPlan.unlimited,
          total: userPlan.unlimited ? -1 : userPlan.dailyCredits + userPlan.monthlyCredits,
          dailyResetAt: new Date(now + 86400_000).toISOString(),
          monthlyResetAt: new Date(now + 2592000_000).toISOString(),
          initialized: false,
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    }
    const w = walletDoc.data() as
      | {
          plan?: PlanId;
          dailyBalance?: number;
          monthlyBalance?: number;
          rolledOverCredits?: number;
          dailyLimit?: number;
          monthlyLimit?: number;
          unlimited?: boolean;
          dailyResetAt?: Timestamp;
          monthlyResetAt?: Timestamp;
        }
      | undefined;
    const planFromWallet = getPlan(userPlanId);
    // الحد من الإعداد وحده، والمتبقي من المحفظة وحدها — نفس الرقم الذي يرفض
    // به المسار، لا من عدّاد ثانٍ له تقويم شهر مختلف.
    // راجع src/lib/billing/balance-view.ts.
    const view = balanceView(userPlanId, null, w);
    const total = planFromWallet.unlimited ? -1 : view.total;
    // ماذا قرأ المسار في الوثيقة فعلاً، لا ماذا عرض. الخصم يكتب 99 ويقرأ
    // المستخدم 100، ولا شيء في السجل اليوم يفرّق بين «الكتابة لم تقع»
    // و«وقعت ثم أعاد شيء ملأ الوثيقة».
    {
      const { logger } = await import('@/src/lib/logger');
      logger.info({
        msg: 'credits_read',
        userId,
        storedMonthly: w?.monthlyBalance ?? null,
        storedLimit: w?.monthlyLimit ?? null,
        storedRollover: w?.rolledOverCredits ?? null,
        storedResetAt: toIso(w?.monthlyResetAt),
        viewMonthly: view.monthlyBalance,
        viewLimit: view.monthlyLimit,
        source: view.source,
      });
    }
    return new Response(
      JSON.stringify({
        plan: planFromWallet.id,
        planName: planFromWallet.nameAr,
        // اليومي والشهري رصيد واحد الآن؛ نعيدهما معاً حتى لا ينكسر سطح قديم.
        dailyBalance: view.monthlyBalance,
        monthlyBalance: view.monthlyBalance,
        rolledOverCredits: view.rolledOverCredits,
        dailyLimit: view.monthlyLimit,
        monthlyLimit: view.monthlyLimit,
        unlimited: !!w?.unlimited || planFromWallet.unlimited,
        total,
        dailyResetAt: toIso(w?.dailyResetAt),
        monthlyResetAt: toIso(w?.monthlyResetAt),
        balanceSource: view.source,
        // الرقم المخزَّن حين يختلف عن المعروض: السطح يقول ذلك بدل أن يخفي القصّ.
        legacy: view.clamped,
        storedMonthly: view.storedMonthly,
        storedLimit: view.storedLimit,
        initialized: true,
      }),
      { headers: { 'Content-Type': 'application/json' } }
    );
  } catch (e: unknown) {
    const { logger } = await import('@/src/lib/logger');
    logger.error({ event: 'credits_fetch_failed', error: toErrorMessage(e, 'unknown') });
    return new Response(JSON.stringify({ error: 'internal_error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
