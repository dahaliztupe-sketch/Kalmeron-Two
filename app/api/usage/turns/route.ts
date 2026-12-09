/**
 * GET /api/usage/turns — كم رسالة بقي للمستخدم هذا الشهر.
 *
 * سبب وجود المسار: حدّ لا يراه المستخدم هو ما يغضب الناس. الواجهة تقرأ الرقم من
 * هنا وتعرضه، بدل أن تكتشف النفاد عند أول رفض.
 *
 * المصدر محفظة `user_credits` وحدها، لا عدّاد أدوار ثانٍ: العدّاد كان يُصفَّر مع
 * الشهر الميلادي بينما تُصفَّر المحفظة بعد ثلاثين يوماً من إنشاء الحساب، فيعرض
 * هذا المسار رقماً غير الرقم الذي يرفض به المسار نفسه.
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/src/lib/firebase-admin';
import { rateLimit, rateLimitResponse } from '@/src/lib/security/rate-limit';
import { resolvePlanId } from '@/src/lib/billing/authoritative-plan';
import { isBillingServiceUnavailable } from '@/src/lib/billing/credit-manager';
import { planLimit } from '@/src/lib/billing/balance-view';
import type { Timestamp } from 'firebase-admin/firestore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface StoredWallet {
  monthlyBalance?: number;
  rolledOverCredits?: number;
  monthlyResetAt?: Timestamp;
  unlimited?: boolean;
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export async function GET(req: NextRequest) {
  const rl = rateLimit(req, { limit: 60, windowMs: 60_000 });
  if (!rl.success) return rateLimitResponse();

  const header = req.headers.get('Authorization');
  if (!header?.startsWith('Bearer ')) {
    return NextResponse.json({ error: 'auth_required' }, { status: 401 });
  }

  let userId: string;
  try {
    const decoded = await adminAuth.verifyIdToken(header.slice(7).trim());
    userId = decoded.uid;
  } catch {
    return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
  }

  // The plan decides the limit. If it cannot be read, the number printed here
  // would be a guess about an account that may be paid, so say so instead.
  let plan: Awaited<ReturnType<typeof resolvePlanId>>;
  try {
    plan = await resolvePlanId(userId);
  } catch (e) {
    if (isBillingServiceUnavailable(e)) {
      return NextResponse.json(
        {
          error: 'billing_unavailable',
          code: 'billing_unavailable',
          message: 'تعذّر قراءة رصيدك الآن. أعد المحاولة بعد قليل.',
          retryable: true,
        },
        { status: 503, headers: { 'Retry-After': '30' } },
      );
    }
    throw e;
  }
  const limit = planLimit(plan.planId);
  const walletDoc = await adminDb.collection('user_credits').doc(userId).get();
  const wallet = walletDoc.data() as StoredWallet | undefined;
  const headers = { 'cache-control': 'no-store' };

  if (!wallet) {
    // لا محفظة بعد: يُعلن الرقم أنه غير مقروء بدل أن يُدَّعى رصيد كامل.
    return NextResponse.json(
      {
        used: 0,
        limit,
        remaining: limit,
        period: null,
        resetsAt: null,
        available: false,
        unlimited: false,
        plan: plan.planId,
      },
      { headers },
    );
  }

  // نفس حساب العرض في balance-view: الحد من الإعداد، والمتبقي مقصوص عنده.
  const remaining = Math.min(
    limit,
    Math.max(0, num(wallet.monthlyBalance) + num(wallet.rolledOverCredits)),
  );
  const resetsAt =
    wallet.monthlyResetAt && typeof wallet.monthlyResetAt.toDate === 'function'
      ? wallet.monthlyResetAt.toDate().toISOString()
      : null;

  return NextResponse.json(
    {
      used: Math.max(0, limit - remaining),
      limit,
      remaining,
      period: resetsAt ? resetsAt.slice(0, 7) : null,
      resetsAt,
      available: true,
      unlimited: Boolean(wallet.unlimited),
      plan: plan.planId,
    },
    { headers },
  );
}
