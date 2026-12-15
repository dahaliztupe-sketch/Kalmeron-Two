/**
 * Streaming chat endpoint — Anthropic/OpenAI-style token streaming.
 *
 * Uses the Vercel AI SDK `streamText` helper so the client `useChat` hook
 * can render tokens as they arrive (parity with claude.ai / chatgpt.com).
 *
 * The non-streaming orchestrator at `app/api/chat/route.ts` still handles
 * the rich multi-agent supervisor flow; this endpoint is the lightweight
 * "talk to a single model" path used for follow-ups, regenerations, and
 * the Quick Ask box.
 *
 * Provider selection uses the multi-provider fallback chain (Gemini →
 * OpenRouter → Groq → Anthropic → OpenAI) so the best available model
 * is always used. A log line is emitted when a non-primary provider is used.
 */
import { geminiModel } from '@/src/lib/model-ids';
import { NextRequest, NextResponse } from 'next/server';
import { convertToModelMessages, type UIMessage } from 'ai';
import { safeStreamText } from '@/src/lib/llm/gateway';
import { adminAuth } from '@/src/lib/firebase-admin';
import { pickProvider } from '@/src/lib/llm/providers';
import { getModelInstance } from '@/src/lib/llm/adapters';
import { logger } from '@/src/lib/logger';
import { CreditManager } from '@/src/lib/billing/credit-manager';
import { creditRefusalBody } from '@/src/lib/billing/refusal';
import { refundLogFields } from '@/src/lib/chat/refund-log';
import { resolvePlanId } from '@/src/lib/billing/authoritative-plan';
import { readUsage } from '@/src/lib/llm/pricing';
import { costFieldsFor } from '@/src/lib/llm/cost-line';
import { peekTurnCost, recordTurnCostLine, settleTurnCost, snapshotTurnCost, startTurnCost } from '@/src/lib/llm/turn-cost';
import {
  ABORT_REFUND_MAX_DELIVERED_CHARS,
  noteDeliveredChars,
  openTurn,
  settleTurnRecord,
} from '@/src/lib/chat/turn-registry';
import { scheduleOwnStaleSweep } from '@/src/lib/chat/turn-sweep-trigger';
import { rateLimitAgent, rateLimitResponse } from '@/src/lib/security/rate-limit';
import { recordRouteTiming } from '@/src/lib/observability/route-timing';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * مسار محادثة للمستخدم، لا للإدارة.
 *
 * كان يستعمل حارس المدير (`requireAuth` من require-admin) فصار أي مستخدم
 * مسجّل يُرفض بـ403 ويظن أن المنتج معطّل. المطلوب هنا شيء واحد: رمز Firebase
 * صالح. لا دور ولا قائمة سماح.
 */
async function verifyUser(req: NextRequest): Promise<{ uid: string } | Response> {
  const header = req.headers.get('Authorization');
  if (!header?.startsWith('Bearer ')) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  try {
    const decoded = await adminAuth.verifyIdToken(header.slice(7).trim());
    return { uid: decoded.uid };
  } catch {
    return NextResponse.json({ error: 'invalid_token' }, { status: 401 });
  }
}

async function handleStream(req: NextRequest) {
  const auth = await verifyUser(req);
  if (auth instanceof Response) return auth;

  // Same per-user limiter the other chat surfaces use. This endpoint had none,
  // so a signed-in account could stream as fast as the provider allowed.
  const rl = rateLimitAgent(auth.uid, 'chat_stream', { limit: 20, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse();

  let body: { messages?: UIMessage[]; system?: string; requestId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (messages.length === 0) {
    return NextResponse.json({ error: 'no_messages' }, { status: 400 });
  }

  // Resolve model via multi-provider fallback chain (Gemini first, then others).
  const chosen = pickProvider('medium');
  if (chosen.provider !== 'gemini') {
    logger.info({ event: 'stream_fallback_provider', provider: chosen.provider, model: chosen.id });
  }

  let model;
  try {
    model = await getModelInstance(chosen.provider, chosen.id);
  } catch {
    // Last resort: fall back to Gemini directly
    const { google } = await import('@ai-sdk/google');
    model = google(geminiModel('flash'));
  }

  // الخصم قبل أول ندى من النموذج، وبنفس المحفظة التي يقرؤها مسار المحادثة.
  //
  // هذا المسار كان يُرجع نصاً من النموذج بلا خصم وبلا سطر تكلفة وبلا حدّ: أي
  // حساب مسجّل يملك نموذجاً مجانياً بلا سقف، والمنتج يدفع. قيس على الإنتاج
  // 2026-12-08: طلب واحد أعاد «مرحباً.» و`storedMonthly` بقي 2863 كما كان.
  // الرصيد لا يتحرك هنا إلا بعد نجاح الخصم، والرفض هو رفض المحفظة نفسه (402)
  // بنفس الشكل الذي يرفض به /api/chat.
  // معرّف الدور قبل الخصم: الخصم نفسه يُكتب تحته، فإعادة الطلب نفسه لا تخصم
  // مرتين. (كانت السطور هنا أسفل الخصم، فنُقلت.)
  const bodyRequestId = typeof body.requestId === 'string' ? body.requestId : '';
  const turnId = bodyRequestId || req.headers.get('X-Request-ID') || crypto.randomUUID();
  const creditManager = new CreditManager(auth.uid);
  let charge: Awaited<ReturnType<CreditManager['consumeCredits']>>;
  try {
    charge = await creditManager.consumeCredits(1, 'Stream', chosen.id, 0, undefined, turnId);
  } catch (e) {
    logger.error({ event: 'stream_charge_failed', userId: auth.uid, error: e instanceof Error ? e.message : 'unknown' });
    return NextResponse.json(
      { error: 'billing_unavailable', message: 'تعذّر التحقق من رصيدك الآن، فلم نبدأ الجواب.', retryable: true },
      { status: 503, headers: { 'Retry-After': '30' } },
    );
  }
  logger.info({
    msg: 'stream_charge',
    userId: auth.uid,
    success: charge.success,
    charged: charge.charged ?? null,
    wallet: charge.wallet ?? null,
  });
  if (!charge.success) {
    // كان هذا المسار ينقصه سطر التجدّد والاقتراح والرقم، فالمستخدم يرى رفضاً
    // مختلفاً للسبب نفسه حسب أي مسار ناداه. انظر src/lib/billing/refusal.ts.
    return NextResponse.json(creditRefusalBody(charge), { status: 402 });
  }

  // سجل تكلفة الدور، مثل مسار المحادثة: وثيقة واحدة في turn_costs تحمل ما
  // كلّفه هذا الطلب فعلاً، لا ما يفترض أن يكلّفه. الرقم من المزوّد نفسه
  // (`costFieldsFor` على رموزه)؛ وحين لا يبلّغ عن رموز يُعدّ السطر `unpriced`
  // ولا يُخمَّن من طول النص.
  //
  // الوثيقة تُكتب مرة عند الفتح بناتج `open` وتكلفة صفر: دفق يقطعه العميل قبل
  // أي تسوية يترك أثراً "حدث دور ولم نعرف تكلفته" بدل أن يختفي. ثم تُكتب مرة
  // أخرى في onFinish بالمجموع الحقيقي والناتج kept.
  // المعرّف من الجسم أولاً، كما في `app/api/chat/route.ts`: الترويسة تُسقَط قبل
  // أن تصل إلى الدالة (مقيس على الإنتاج 2026-12-08: زر الإيقاف أرسل معرّفاً لم
  // تُكتب الوثيقة تحته، فردّ `not_found` ولم يُرَدّ شيء). الجسم يحمل المعرّف نفسه
  // ولا يُسقَط.
  const plan = await resolvePlanId(auth.uid).catch(() => null);
  // الدور يُكتب في `chat_turns` كما في مسار المحادثة. بلا هذا السطر لا يعرف
  // زر الإيقاف هذا الدور (يردّ `not_found` فلا يردّ شيئاً)، ولا تراه المغسلة،
  // فيبقى سطره في `turn_costs` مفتوحاً إلى الأبد. المسار المدفوع هو مسار الواجهة
  // الأساسي، فالفجوة كانت في المسار الأكثر استخداماً لا في حافة (2026-12-08).
  await openTurn(turnId, auth.uid, charge.charged ?? undefined);
  startTurnCost({ turnId, userId: auth.uid, planId: plan?.planId, mode: 'stream' });
  await snapshotTurnCost(turnId);
  // دور هُجر قبل الآن يُغلق هنا، لا عند 00:05 في المهمة اليومية: انظر
  // src/lib/chat/turn-sweep-trigger.ts. يعمل بعد الرد فلا يؤخر الجواب.
  scheduleOwnStaleSweep(auth.uid);

  // ما وصل الشاشة فعلاً: زر الإيقاف يقرأ هذا الرقم ليقرّر الردّ، فلو بقي صفراً
  // لاستُرجع دور سُلّم جوابه كاملاً. نكتب عند أول مقطع، ثم مرة أخرى حين يتجاوز
  // الحدّ، كما يفعل مسار المحادثة حرفياً.
  let deliveredChars = 0;
  let deliveryNoted = false;
  let deliveryPastLimit = false;
  const noteDelivery = (length: number) => {
    if (length <= 0) return;
    deliveredChars += length;
    if (!deliveryNoted) {
      deliveryNoted = true;
      void noteDeliveredChars(turnId, deliveredChars);
      return;
    }
    if (!deliveryPastLimit && deliveredChars > ABORT_REFUND_MAX_DELIVERED_CHARS) {
      deliveryPastLimit = true;
      void noteDeliveredChars(turnId, deliveredChars);
    }
  };

  // الدفق المقطوع: العميل أغلق الاتصال قبل أن يصل `onFinish`، فلا يبلّغ المزوّد
  // عن رموز، وتبقى الوثيقة مفتوحة بتكلفة صفر. الخصم يبقى (حكم هذا المسار
  // المعلن)، لكن السجل يجب أن يفرّق دوراً لم يكتمل عن دور مكتمل كلّف صفراً.
  // نسجّل ما تجمّع فعلاً في اللحظة نفسها، ولا نخمّن ما لم يُقَس.
  if (req.signal) {
    req.signal.addEventListener(
      'abort',
      () => {
        const snapshot = peekTurnCost(turnId);
        if (!snapshot || snapshot.outcome !== 'open') return;
        logger.warn({
          msg: 'stream_abandoned',
          turnId,
          userId: auth.uid,
          charged: charge.charged ?? null,
          lines: snapshot.lines,
          inputTokens: snapshot.inputTokens,
          outputTokens: snapshot.outputTokens,
          costUsd: snapshot.costUsd,
          costKnown: snapshot.lines > 0,
        });
        void settleTurnCost(turnId, { outcome: 'abandoned' });
        // الخصم يبقى في هذا الحكم، فالسجل يقول `kept`. ولو سبق الإيقاف نفسه
        // وسجّل `refunded`، فالكتابة الأولى هي التي تبقى ولا تُقلَب هنا.
        void settleTurnRecord(turnId, 'kept');
      },
      { once: true },
    );
  }

  // خلل الردّ (محفظة غائبة) يُثبَّت على وثيقة الدور بعد الالتقاط.
  let refundAnomaly: string | undefined;
  let result;
  try {
    // نفس مسار /api/chat: كل نداء نموذج يمرّ عبر البوابة، فتُكتب تكلفته من
    // أرقام المزوّد في turn_costs بدل أن يُقدَّر من عدد الحروف.
    result = await safeStreamText({
      model,
      system:
        body.system ??
        'أنت مساعد كلميرون الذكي. أجب بالعربية الفصحى الواضحة بشكل موجز ومفيد.',
      messages: await convertToModelMessages(messages),
      onChunk: ({ chunk }: { chunk: { type: string; text: string } }) => {
        if (chunk.type === 'text-delta') noteDelivery(chunk.text.length);
      },
      onFinish: async (event: { response?: { modelId?: string }; text?: string; usage?: unknown }) => {
        // معرّف النموذج من المزوّد نفسه حين يذكره، وإلا فالنموذج الذي اخترناه.
        const modelId = event.response?.modelId || chosen.id;
        const cost = costFieldsFor(modelId, readUsage(event));
        logger.info({
          msg: 'llm_call',
          kind: 'stream',
          agent: 'stream',
          model: modelId,
          turnId,
          userId: auth.uid,
          ...cost,
        });
        recordTurnCostLine({ agent: 'stream', userId: auth.uid, model: modelId, ...cost });
        // السجل أولاً: إيقاف سبق هذه اللحظة ردّ المحفظة، فلا يجوز أن يقول سطر
        // التكلفة إن الخصم وقع. نفس حكم `settleKeep` في مسار المحادثة.
        const recordStatus = await settleTurnRecord(turnId, 'kept');
        await settleTurnCost(
          turnId,
          recordStatus === 'refunded'
            ? { outcome: 'refunded', refundReason: 'client_abort' }
            : { outcome: 'kept' },
        );
        // يُقرأ ما كُتب لا ما حُسب: نفس الوثيقة التي وصلت Firestore.
        const written = peekTurnCost(turnId);
        logger.info({ msg: 'turn_cost_settled', turnId, userId: auth.uid, doc: written });
      },
      onError: async (error: unknown) => {
        logger.error({
          msg: 'stream_midstream_error',
          turnId,
          userId: auth.uid,
          error: error instanceof Error ? error.message : String(error),
        });
        // الخصم يبقى (الحكم المعلن لهذا المسار)، والوثيقة تقول ذلك صراحة.
        void settleTurnRecord(turnId, 'kept');
        await settleTurnCost(turnId, { outcome: 'kept' });
      },
    }, { agent: 'ChatStream', userId: auth.uid, suppressCostLine: true });
  } catch (e) {
    // فشل قبل أن يصل حرف واحد: يُرجع ما خُصم، فلا يُحسب جواب لم يوجد.
    if (charge.charged) {
      try {
        const refundResult = await creditManager.refundCredits(charge.charged, 'stream_failed', turnId);
        const refund = refundLogFields(charge.charged, refundResult);
        if (refund.anomaly) {
          refundAnomaly = refund.anomaly;
          logger.error({ msg: 'stream_credits_refund_wallet_missing', userId: auth.uid, turnId, ...refund });
        } else {
          logger.info({ msg: 'stream_credits_refunded', userId: auth.uid, reason: 'stream_failed', turnId, ...refund });
        }
      } catch (refundError) {
        logger.error({
          msg: 'stream_credits_refund_failed',
          userId: auth.uid,
          error: refundError instanceof Error ? refundError.message : 'unknown',
        });
      }
    }
    await settleTurnRecord(turnId, 'refunded');
    await settleTurnCost(turnId, {
      outcome: 'refunded',
      refundReason: 'stream_failed',
      ...(refundAnomaly ? { refundAnomaly } : {}),
    });
    logger.error({ event: 'stream_start_failed', userId: auth.uid, error: e instanceof Error ? e.message : 'unknown' });
    return NextResponse.json({ error: 'stream_failed' }, { status: 502 });
  }

  // الخصم يبقى بعد أن يبدأ النموذج: من قرأ جواباً استهلك رسالة، وهذا هو نفس
  // حكم مسار المحادثة بعد تجاوز حدّ الإرجاع.
  return result.toUIMessageStreamResponse();
}

/**
 * Timing wrapper: the route measures itself and hands the row to `after`, so
 * the number is written once the response is already on its way and a failed
 * write can never fail the request.
 */
export async function POST(req: NextRequest) {
  const startedMs = Date.now();
  let status = 500;
  try {
    const res = await handleStream(req);
    status = res.status;
    return res;
  } finally {
    recordRouteTiming('/api/chat/stream', Date.now() - startedMs, status);
  }
}
