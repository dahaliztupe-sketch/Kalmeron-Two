/**
 * GET /api/cron/turn-timing?requestId=...
 *
 * يقرأ علامات توقيت دور واحد من وثيقة `chat_turns`، فتُقرأ الثواني من داخل
 * الطلب بدل حسابها من الفرق بين تحميل بارد ودافئ.
 *
 * القيود (نفس قيود تدقيق التكلفة): خلف `CRON_SECRET` فقط، ولا يُضاف إلى
 * `vercel.json`، ولا يُعيد معرّف مستخدم ولا محتوى رسالة — اسم الدور وحالته
 * وأزمنة مراحله فقط، وهي كل ما تحمله الوثيقة أصلاً.
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/src/lib/firebase-admin';
import { logger } from '@/src/lib/logger';
import { CHAT_TURNS_COLLECTION, type TurnRecord } from '@/src/lib/chat/turn-registry';
import { stagesTotalMs } from '@/src/lib/chat/turn-stages';
import { timedRoute } from '@/src/lib/observability/route-timing';
import { cronAuthorized } from '@/src/lib/security/cron-auth';

export const runtime = 'nodejs';

async function handleGET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    logger.warn({ msg: 'cron_turn_timing_no_secret' });
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 503 });
  }
  if (!cronAuthorized(req, cronSecret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const requestId = req.nextUrl.searchParams.get('requestId');
  if (!requestId || requestId.length > 128) {
    return NextResponse.json({ error: 'requestId required' }, { status: 400 });
  }

  const snap = await adminDb.collection(CHAT_TURNS_COLLECTION).doc(requestId).get();
  if (!snap.exists) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const record = snap.data() as Partial<TurnRecord> | undefined;
  const stages = record?.stages ?? {};
  return NextResponse.json({
    requestId,
    status: record?.status ?? null,
    createdAt: record?.createdAt ?? null,
    chargedAt: record?.chargedAt ?? null,
    settledAt: record?.settledAt ?? null,
    deliveredChars: record?.deliveredChars ?? 0,
    probe: record?.probe ?? false,
    stages,
    totalMs: stagesTotalMs(stages),
  });
}

export const GET = timedRoute('/api/cron/turn-timing', handleGET);
