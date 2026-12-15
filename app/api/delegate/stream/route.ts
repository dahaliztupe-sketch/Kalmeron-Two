/**
 * GET /api/delegate/stream?traceId=dlg_xxx&token=...
 * ─────────────────────────────────────────────────────────────────────────────
 * نقطة نهاية SSE (Server-Sent Events) لتتبع حالة التفويض في الوقت الفعلي.
 *
 * الاستخدام:
 *   const es = new EventSource('/api/delegate/stream?traceId=dlg_xxx&token=...');
 *   es.onmessage = (e) => console.log(JSON.parse(e.data));
 *
 * أحداث SSE المُرسَلة:
 *   delegation_started   — بدأت سلسلة التفويض
 *   agent_selected       — تم اختيار الوكيل المُنفِّذ
 *   hop_started          — بدأت قفزة جديدة في السلسلة
 *   hop_completed        — اكتملت قفزة
 *   agent_processing     — الوكيل يعالج المهمة حالياً
 *   delegation_completed — اكتملت السلسلة (يُغلق الاتصال تلقائياً)
 *   delegation_failed    — فشلت السلسلة (يُغلق الاتصال تلقائياً)
 *   heartbeat            — نبضة قلب كل 15 ثانية لإبقاء الاتصال حياً
 *
 * SECURITY:
 *   - المصادقة إلزامية: رمز Firebase صالح في `token` (EventSource لا يدعم
 *     headers). بلا رمز أو برمز غير صالح = 401. لا يوجد وضع "ضيف" هنا، لأن
 *     الأحداث تحمل أسماء وكلاء ومحتوى مهام لمستخدم حقيقي.
 *   - `traceId` مطلوب صراحةً. القناة `all` تبثّ أحداث كل المستخدمين، فلا
 *     تُفتح إلا لمشرف منصة (`PLATFORM_ADMIN_UIDS`)؛ أي مستخدم آخر = 403.
 *   - لا ترويسة CORS مفتوحة: الطلب من نفس المصدر فقط.
 *   - انتهاء المهلة التلقائية = نافذة واحدة (`MAX_STREAM_MS`)، داخل `maxDuration`.
 */

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/src/lib/firebase-admin';
import { isPlatformAdmin } from '@/src/lib/security/rbac';
import { getTraceOwner } from '@/src/lib/delegation/trace-owner';
import { delegationBus, type DelegationEvent } from '@/src/ai/organization/delegation/engine';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * سقف الدالة. كان المسار يعلن مهلة اتصال خمس دقائق ولا يعلن أي `maxDuration`،
 * فيقتل المنصّة الاستدعاء عند سقفه الافتراضي قبل ذلك بكثير: لا يصل حدث
 * `stream_timeout` أبداً، والوعد الخمس دقائق في الرسالة غير صحيح.
 *
 * الرقم يجب أن يُكتب حرفياً: Next يقرأ هذا الحقل ثابتاً وقت البناء.
 */
export const maxDuration = 60;

/**
 * نافذة الاتصال الواحدة، داخل سقف الدالة بهامش يكفي لإغلاق نظيف.
 *
 * التفويض نفسه قد يستمر أطول من نافذة واحدة، فلا تُعلَن نهايته: العميل يعيد
 * الاتصال بنافذة جديدة (src/hooks/useDelegationStream.ts) ويستمر التتبع.
 */
const MAX_STREAM_MS = 55_000;
/** فترة نبضة القلب = 15 ثانية. */
const HEARTBEAT_MS = 15_000;

/** يُنسّق حدثاً كرسالة SSE. */
function formatSSE(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const traceId = (searchParams.get('traceId') ?? '').trim();
  const token = searchParams.get('token');

  // 1) المصادقة أولاً — لا اشتراك مجهول في هذا المسار.
  if (!token) {
    return NextResponse.json(
      { error: 'unauthorized', message: 'Missing token' },
      { status: 401 },
    );
  }

  let userId: string;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    userId = decoded.uid;
  } catch {
    return NextResponse.json({ error: 'invalid_token' }, { status: 401 });
  }

  // 2) اشتراك عام ("all") غير مسموح إلا لمشرف منصة.
  if (!traceId) {
    return NextResponse.json(
      { error: 'trace_required', message: 'traceId is required' },
      { status: 400 },
    );
  }

  if (traceId === 'all' && !isPlatformAdmin(userId)) {
    return NextResponse.json(
      { error: 'forbidden', message: 'traceId=all requires platform admin' },
      { status: 403 },
    );
  }

  // 3) معرّف التتبّع ليس تصريحاً: صاحبه المسجَّل هو من يقرأ بثّه. معرّف غير
  // مسجَّل على هذه النسخة يُترك كما كان (ناقل الأحداث في الذاكرة أصلاً).
  if (traceId !== 'all') {
    const owner = getTraceOwner(traceId);
    if (owner && owner !== userId) {
      return NextResponse.json({ error: 'forbidden', message: 'trace belongs to another user' }, { status: 403 });
    }
  }

  // إنشاء ReadableStream لإرسال SSE
  let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;
  let heartbeatTimer: NodeJS.Timeout | null = null;
  let timeoutTimer: NodeJS.Timeout | null = null;
  let closed = false;

  const encoder = new TextEncoder();

  function send(eventName: string, data: unknown) {
    if (closed || !controllerRef) return;
    try {
      controllerRef.enqueue(encoder.encode(formatSSE(eventName, data)));
    } catch {
      closed = true;
    }
  }

  function close() {
    if (closed) return;
    closed = true;
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (timeoutTimer) clearTimeout(timeoutTimer);
    // إزالة المستمع من الـ bus
    delegationBus.off(busChannel, eventHandler);
    try { controllerRef?.close(); } catch { /* تجاهل */ }
  }

  /** المستمع: يُعيد توجيه أحداث الـ bus إلى SSE stream. */
  const eventHandler = (event: DelegationEvent) => {
    send(event.type, event);
    // إغلاق الاتصال عند اكتمال/فشل التفويض
    if (event.type === 'delegation_completed' || event.type === 'delegation_failed') {
      send('stream_end', { traceId, userId, timestamp: Date.now() });
      setTimeout(close, 100);
    }
  };

  const busChannel = traceId === 'all' ? 'all' : `trace:${traceId}`;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controllerRef = controller;

      // 1. رسالة ترحيب أولية
      send('stream_open', {
        traceId,
        userId,
        subscribedTo: busChannel,
        timestamp: Date.now(),
        message: 'متصل بنظام تتبع التفويض',
      });

      // 2. الاشتراك في أحداث الـ bus
      delegationBus.on(busChannel, eventHandler);

      // 3. نبضة قلب كل 15 ثانية
      heartbeatTimer = setInterval(() => {
        send('heartbeat', { timestamp: Date.now(), traceId });
      }, HEARTBEAT_MS);

      // 4. إغلاق تلقائي بعد MAX_STREAM_MS
      timeoutTimer = setTimeout(() => {
        send('stream_timeout', {
          message: `انتهت نافذة التتبع (${Math.round(MAX_STREAM_MS / 1000)} ثانية) وسيُعاد الاتصال لمتابعة التفويض نفسه`,
          windowMs: MAX_STREAM_MS,
          timestamp: Date.now(),
        });
        close();
      }, MAX_STREAM_MS);
    },
    cancel() {
      close();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
