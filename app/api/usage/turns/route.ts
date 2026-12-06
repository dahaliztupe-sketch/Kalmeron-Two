/**
 * GET /api/usage/turns — كم سؤالاً بقي للمستخدم هذا الشهر.
 *
 * سبب وجود المسار: حدّ لا يراه المستخدم هو ما يغضب الناس. الواجهة تقرأ الرقم من
 * هنا وتعرضه، بدل أن تكتشف النفاد عند أول رفض.
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/src/lib/firebase-admin';
import { rateLimit, rateLimitResponse } from '@/src/lib/security/rate-limit';
import { resolvePlanId } from '@/src/lib/billing/authoritative-plan';
import { readTurnBalance } from '@/src/lib/llm/turn-budget';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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

  const plan = await resolvePlanId(userId);
  const balance = await readTurnBalance({ userId, planId: plan.planId });

  return NextResponse.json(
    { ...balance, plan: plan.planId },
    { headers: { 'cache-control': 'no-store' } },
  );
}
