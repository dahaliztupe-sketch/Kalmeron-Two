import { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { runCouncilSafe } from '@/src/ai/panel';
import { rateLimit, rateLimitResponse } from '@/src/lib/security/rate-limit';
import { adminAuth } from '@/src/lib/firebase-admin';
import { logger } from '@/src/lib/logger';
import { geminiModel } from '@/src/lib/model-ids';
import { CreditManager } from '@/src/lib/billing/credit-manager';
import { creditRefusalBody } from '@/src/lib/billing/refusal';
import { createSettlement, type Settlement } from '@/src/lib/billing/settlement';
import { consumeGuestQuota, guestIdentity, GUEST_CAP_MESSAGES } from '@/src/lib/plan/guest-cap';
import { councilCredits, MAX_COUNCIL_AGENTS } from '@/src/lib/billing/council-cost';
import {
  ABORT_REFUND_MAX_DELIVERED_CHARS,
  noteChargeFailed,
  noteDeliveredChars,
  noteTurnCharge,
  openTurn,
  settleTurnRecord,
} from '@/src/lib/chat/turn-registry';
import { emptyUsage, flushUsage, GUEST_USAGE_BUCKET } from '@/src/lib/billing/route-usage';

export const runtime = 'nodejs';

/**
 * البثّ يحمل رمزاً ومرجعاً، لا رسالة المزوّد.
 *
 * المستخدم الذي يفتح البثّ هو صاحب الطلب، لكن رسالة الخطأ الخام ليست عنه: خطأ
 * Firestore يحمل تدرّج المجموعات وأسماء الفهارس ومعرّف المشروع، وخطأ المزوّد
 * يحمل أسماء داخلية وأحياناً نص طلب. المرجع يربط ما رآه المستخدم بما في السجل.
 */
function failureRef(event: string, err: unknown, context: Record<string, unknown>): string {
  const ref = globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 8);
  logger.error({
    event,
    ref,
    error: err instanceof Error ? err.message : typeof err === 'string' ? err : 'unknown',
    ...context,
  });
  return ref;
}


/**
 * The council grants itself 45 seconds of model time (one 25-second attempt and
 * a second on the lighter model), so the function needs a ceiling above that.
 * Without this line the route ran on the platform default, which is shorter
 * than the budget it hands itself: the invocation is killed mid-stream, no
 * settlement runs, and the charge stays on a wallet that received nothing. The
 * chat routes have declared this ceiling since they were built.
 *
 * The number has to be written here as a literal: Next reads this field
 * statically at build time and refuses an imported constant. It must equal
 * `COUNCIL_ROUTE_MAX_DURATION_S` in src/lib/council/deadline.ts, and the test
 * that holds the four ceilings together fails if the two drift apart.
 */
export const maxDuration = 60;

/** The Firestore guest counter this surface draws on. */
const GUEST_KIND = 'councils' as const;

/**
 * Server-side whitelist of allowed council agents.
 * `agentName` must match a key in AgentRegistry (src/ai/agents/registry.ts).
 * `agentRoleAr` is derived here — never trusted from the client.
 */
const COUNCIL_AGENT_REGISTRY: Record<
  string,
  { labelAr: string; agentRoleAr: string }
> = {
  'ceo-agent': {
    labelAr: 'المدير التنفيذي',
    agentRoleAr: 'المدير التنفيذي الاستراتيجي المتخصص في قيادة الشركات الناشئة المصرية',
  },
  'cfo-agent': {
    labelAr: 'المالية',
    agentRoleAr: 'المدير المالي المتخصص في النمذجة المالية والتدفق النقدي للسوق المصري',
  },
  'marketing-strategist': {
    labelAr: 'التسويق',
    agentRoleAr: 'استراتيجي التسويق الرقمي المتخصص في الأسواق العربية وبناء العلامة التجارية',
  },
  'legal-guide': {
    labelAr: 'القانوني',
    agentRoleAr: 'المستشار القانوني المتخصص في قانون الشركات والملكية الفكرية في مصر',
  },
  'operations-manager': {
    labelAr: 'العمليات',
    agentRoleAr: 'مدير العمليات المتخصص في بناء الأنظمة والعمليات القابلة للتوسع',
  },
  'idea-validator': {
    labelAr: 'محلّل الأفكار',
    agentRoleAr: 'محلل الأفكار الريادية المتخصص في تقييم الجدوى وتحليل SWOT للسوق المصري',
  },
  'plan-builder': {
    labelAr: 'بنّاء خطة العمل',
    agentRoleAr: 'خبير بناء خطط الأعمال الاحترافية مع التوقعات المالية للسوق المصري',
  },
  'general-chat': {
    labelAr: 'المستشار العام',
    agentRoleAr: 'المستشار الاستراتيجي العام لرواد الأعمال المصريين',
  },
};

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
  question: z.string().min(2).max(4000),
  /** Client sends agent IDs (must be whitelisted keys in COUNCIL_AGENT_REGISTRY). */
  agentIds: z
    .array(z.string().min(1).max(64))
    .min(1)
    .max(MAX_COUNCIL_AGENTS)
    .default(['ceo-agent', 'cfo-agent', 'marketing-strategist', 'legal-guide', 'operations-manager']),
  mode: z.enum(['fast', 'deep']).default('fast'),
});

function sseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** No charge was taken, so there is nothing to settle. */
const NOTHING_CHARGED: Settlement = {
  isSettled: () => true,
  outcome: () => 'kept',
  keep: () => {},
  refund: async () => false,
};

/**
 * POST /api/council/stream
 * Streams per-agent council responses as Server-Sent Events.
 * Each agent fires in parallel; as each completes, an `agent_done` event
 * is emitted immediately — the client renders agents as they arrive.
 *
 * SSE event types:
 *   agent_start  { agentId, labelAr }
 *   agent_done   { agentId, labelAr, markdown, error? }
 *   done         {}
 *
 * Security: agentName and agentRoleAr are derived server-side from the
 * whitelist above — client input is only the agentId key, which is
 * validated against the whitelist before use.
 *
 * Cost: up to MAX_COUNCIL_AGENTS model calls per request, so a signed-in
 * request is charged one credit per requested agent before the first call and
 * refunded when no agent answers. Guests draw on the same Firestore daily cap
 * as the other anonymous surfaces.
 */
export async function POST(req: NextRequest) {
  const { userId, isGuest } = await softAuth(req);
  const rl = rateLimit(req, {
    limit: isGuest ? 2 : 8,
    windowMs: 60_000,
    userId: isGuest ? undefined : userId,
    scope: isGuest ? 'guest' : 'user',
  });
  if (!rl.success) return rateLimitResponse();
  if (isGuest) {
    logger.warn({ event: 'council_stream_guest', path: '/api/council/stream' }, 'council_stream_guest');
  }

  // A guest has no wallet, so the only bound on this surface used to be the
  // in-memory per-IP limiter: a restart forgets it and a new address resets it,
  // while those turns are paid for out of the shared project budget every
  // signed-in user draws on. Guests now hit the same Firestore daily cap the
  // other anonymous surfaces use, and it fails closed.
  if (isGuest && !(await consumeGuestQuota(new Date(), GUEST_KIND, guestIdentity(req)))) {
    return new Response(
      JSON.stringify({ error: 'guest_cap', message: GUEST_CAP_MESSAGES[GUEST_KIND] }),
      { status: 429, headers: { 'Content-Type': 'application/json' } },
    );
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return new Response(
      JSON.stringify({ error: 'Invalid body', details: parsed.error.flatten() }),
      { status: 400 },
    );
  }

  const { question, agentIds, mode } = parsed.data;

  // Validate every agentId against the server-side whitelist, and never run
  // more than the cap even if the body carries more keys than the schema allows.
  const resolvedAgents = agentIds
    .filter((id) => id in COUNCIL_AGENT_REGISTRY)
    .slice(0, MAX_COUNCIL_AGENTS)
    .map((id) => ({ id, ...COUNCIL_AGENT_REGISTRY[id] }));

  if (resolvedAgents.length === 0) {
    return new Response(JSON.stringify({ error: 'No valid agent IDs provided' }), { status: 400 });
  }

  // One credit per requested agent, charged before the first model call. The
  // charge is provisional: it is kept only when at least one agent answered.
  //
  // The charge is also written down before it is taken. A council turn was
  // charged and recorded nowhere: the invocation is torn down when the client
  // disconnects or the platform deadline lands (measured for chat on
  // 2026-12-08), so neither `cancel` nor `req.signal` settles it, and the stale
  // turn sweeper had no record to close. With the record in place an abandoned
  // council is refunded by the same sweeper rule as an abandoned chat turn.
  const turnId = `council-${randomUUID()}`;
  let settlement: Settlement = NOTHING_CHARGED;
  if (!isGuest) {
    await openTurn(turnId, userId, undefined, { chargePending: true });
    const creditManager = new CreditManager(userId);
    // One credit per agent, the same price `/api/council` charges.
    const cost = councilCredits(resolvedAgents.length);
    let charge: Awaited<ReturnType<CreditManager['consumeCredits']>>;
    try {
      charge = await creditManager.consumeCredits(cost, 'Council', geminiModel('flash'), 0, undefined, turnId);
    } catch (e) {
      // The wallet could not be read: no answer rather than a free one, the same
      // refusal /api/chat gives when the charge itself throws.
      logger.error({
        msg: 'council_stream_charge_failed',
        userId,
        err: e instanceof Error ? e.message : 'unknown',
      });
      // Nothing was charged, so the record is closed rather than left open for
      // the sweeper to read as an abandoned turn.
      await noteChargeFailed(turnId, 'billing_unavailable');
      return new Response(
        JSON.stringify({
          error: 'billing_unavailable',
          code: 'billing_unavailable',
          message: 'تعذّر التحقق من رصيدك الآن، فلم يبدأ المجلس. أعد المحاولة بعد قليل، ولن يُخصم منك شيء.',
          retryable: true,
        }),
        {
          status: 503,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '30' },
        },
      );
    }
    logger.info({
      msg: 'council_stream_charge',
      userId,
      agents: cost,
      success: charge.success,
      charged: charge.charged ?? null,
    });
    if (!charge.success) {
      await noteChargeFailed(turnId, 'credits_exhausted');
      // جسم واحد للرفض في كل المسارات. انظر src/lib/billing/refusal.ts.
      return new Response(JSON.stringify(creditRefusalBody(charge)), {
        status: 402,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const charged = charge.charged;
    // The charge reaches the record before any model call, so a turn that dies
    // later is closed with the amount that actually left the wallet.
    await noteTurnCharge(turnId, charged ?? undefined);
    if (charged) {
      settlement = createSettlement(
        async (reason: string) => {
          const refunded = await creditManager.refundCredits(charged, reason, turnId);
          logger.info({
            msg: 'council_stream_refunded',
            userId,
            reason,
            outcome: refunded.outcome,
            moved: refunded.moved.amount,
          });
        },
        {
          onFailure: (reason, error) =>
            logger.error({
              msg: 'council_stream_refund_failed',
              userId,
              reason,
              err: error.message,
            }),
        },
      );
    }
  }

  // Track client disconnect so we don't continue after the connection closes
  const abort = new AbortController();
  req.signal.addEventListener('abort', () => abort.abort());

  // Set once an agent answers. Nothing was delivered before that, so a request
  // that ends earlier gives the credits back.
  let deliveredMeaningful = false;
  /** Readable characters sent so far, the number the stop rule is written in. */
  let deliveredChars = 0;
  /** Whether the running total has already been written past the stop rule's line. */
  let deliveryNoted = false;

  // استهلاك المجلس كله (كل وكلاء الطلب) يُجمع هنا ويُكتب في `usage_daily`.
  // المجلس المرفوض أو المقطوع قد يكون قد استهلك رموزاً عند المزوّد، فلا يُسقط
  // العدّاد مع إسقاط الخصم.
  const usage = emptyUsage();
  const usageBucket = isGuest || !userId ? GUEST_USAGE_BUCKET : userId;

  const settleOnEnd = async (reason: string): Promise<void> => {
    await flushUsage(usageBucket, usage);
    if (deliveredMeaningful) {
      settlement.keep();
    } else {
      await settlement.refund(reason);
    }
    // The record is closed with what actually happened to the charge, and with
    // the final count, so a sweep reading it later sees the number the reader
    // actually received rather than a partial one. A refund that could not be
    // written leaves the record `open`, so the sweeper - not a lost write - is
    // what decides its fate later.
    if (!isGuest) {
      await noteDeliveredChars(turnId, deliveredChars);
      const outcome = settlement.outcome();
      if (outcome !== 'open') await settleTurnRecord(turnId, outcome);
    }
  };

  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();
      const cancelled = () => abort.signal.aborted;

      const send = (event: string, data: unknown): boolean => {
        if (cancelled()) return false;
        try {
          controller.enqueue(enc.encode(sseEvent(event, data)));
          return true;
        } catch {
          return false;
        }
      };

      // Announce all agents as starting
      for (const agent of resolvedAgents) {
        if (!send('agent_start', { agentId: agent.id, labelAr: agent.labelAr })) {
          // The reader left before the first byte. Nothing was delivered, so the
          // charge is settled here instead of waiting for the sweeper.
          await settleOnEnd('client_abort');
          return;
        }
      }

      // Fire all agents in parallel; emit each result the moment it resolves
      try {
        await Promise.all(
          resolvedAgents.map(async (agent) => {
            if (cancelled()) return;
            try {
              const { markdown, error } = await runCouncilSafe(
                {
                  agentName: agent.id,
                  agentDisplayNameAr: agent.labelAr,
                  agentRoleAr: agent.agentRoleAr,
                  userMessage: question,
                  mode,
                },
                usage,
              );
              // The charge is kept only for an answer the reader actually got, so
              // the flag comes from what `send` reports, not from what the model
              // returned. A reader who left before this event gets the credits
              // back instead of paying for text nobody saw.
              const errorRef = error
                ? failureRef('council_agent_failed', error, { agentId: agent.id, userId })
                : undefined;
              const delivered = send('agent_done', {
                agentId: agent.id,
                labelAr: agent.labelAr,
                markdown,
                ...(error ? { error: 'agent_failed', errorRef } : {}),
              });
              if (delivered && !error && markdown.trim().length > 0) {
                deliveredMeaningful = true;
                deliveredChars += markdown.trim().length;
                // Written when the running total first crosses the stop rule's
                // 200-character line, so a stream that dies afterwards is not
                // refunded on the strength of a short first answer.
                if (!isGuest && !deliveryNoted && deliveredChars > ABORT_REFUND_MAX_DELIVERED_CHARS) {
                  deliveryNoted = true;
                  void noteDeliveredChars(turnId, deliveredChars);
                }
              }
            } catch (err) {
              const errorRef = failureRef('council_agent_threw', err, { agentId: agent.id, userId });
              send('agent_done', {
                agentId: agent.id,
                labelAr: agent.labelAr,
                markdown: `تعذّر الحصول على رأي هذا الوكيل.`,
                error: 'agent_failed',
                errorRef,
              });
            }
          }),
        );
      } catch (err) {
        logger.error({
          msg: 'council_stream_failed',
          userId,
          err: err instanceof Error ? err.message : 'unknown',
        });
        await settleOnEnd('stream_error');
        if (!cancelled()) {
          send('done', {});
          controller.close();
        }
        return;
      }

      await settleOnEnd('no_agent_output');

      if (!cancelled()) {
        send('done', {});
        controller.close();
      }
    },
    cancel() {
      abort.abort();
      void settleOnEnd('client_abort');
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
