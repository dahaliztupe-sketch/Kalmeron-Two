import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runCouncilSafe } from '@/src/ai/panel';
import { rateLimit, rateLimitResponse } from '@/src/lib/security/rate-limit';
import { adminAuth } from '@/src/lib/firebase-admin';
import { logger } from '@/src/lib/logger';
import { resolvePlanId } from '@/src/lib/billing/authoritative-plan';
import {
  councilEnabled,
  councilTurnCost,
  releaseTurns,
  reserveTurns,
  turnBudgetMessage,
} from '@/src/lib/llm/turn-budget';

export const runtime = 'nodejs';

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

  // دور اللجنة يُحجز بعدد أدواره من الإعدادات، لا دوراً واحداً.
  if (!isGuest) {
    const plan = await resolvePlanId(userId);
    const turns = councilTurnCost();
    const reservation = await reserveTurns({ userId, turns, planId: plan.planId });
    logger.info({
      msg: 'council_turn_budget',
      userId,
      plan: plan.planId,
      turns,
      allowed: reservation.allowed,
      used: reservation.used,
      limit: reservation.limit,
      period: reservation.period,
      store: reservation.store,
    });
    if (reservation.degraded) {
      logger.error({
        msg: 'turn_budget_degraded',
        userId,
        plan: plan.planId,
        turns,
        limit: reservation.limit,
        period: reservation.period,
        reason: 'store_unavailable_after_retry',
        cause: reservation.degradedCause,
      });
    }
    if (!reservation.allowed) {
      return NextResponse.json(
        {
          code: 'turn_budget_exhausted',
          message: turnBudgetMessage(reservation),
          limit: reservation.limit,
          remaining: 0,
          resetsAt: reservation.resetsAt,
        },
        { status: 200 },
      );
    }
  }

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
  const { markdown, result, error } = await runCouncilSafe({
    agentName: body.agentName,
    agentDisplayNameAr: body.agentDisplayNameAr,
    agentRoleAr: body.agentRoleAr,
    userMessage: body.message,
    uiContext: body.uiContext,
    draft: body.draft,
    mode: body.mode,
  });

  if (error && !result) {
    // مجلس فشل بلا جواب: تُرجع أدواره المحجوزة، فلا يُحسب على المستخدم شيء.
    if (!isGuest) {
      const released = await releaseTurns({ userId, turns: councilTurnCost() });
      logger.info({
        msg: released.released ? 'council_turn_budget_released' : 'council_turn_budget_release_failed',
        userId,
        turns: councilTurnCost(),
        cause: released.cause,
      });
    }
    return NextResponse.json({ markdown, error }, { status: 502 });
  }

  return NextResponse.json({
    markdown,
    output: result?.output,
    meta: result?.meta,
  });
}
