/**
 * GET /api/cron/ledger-consistency
 *
 * فحص اتساق يوم واحد من سجل `turn_costs`: أجزاء اليوم تساوي كلّه، ولكل دور ناتج
 * واحد، ولا دور يبقى مفتوحاً بعد مهلة المغسلة. اليوم الذي تتحقّق فيه الشروط
 * الثلاثة يُعلَن موثوقاً؛ والذي يسقط فيه شرط يُعلَن باسمه وبأرقامه.
 *
 * القيود:
 *  - مجاميع وأسماء شروط فقط. لا معرّف دور ولا مستخدم ولا بريد، لا في الرد ولا
 *    في سطر السجل، لأن الفحص يحتاج الأعداد لا أصحابها.
 *  - خلف `CRON_SECRET` فقط، مثل بقية مسارات cron.
 *  - لا يُضاف إلى `vercel.json`: عدد مهام cron محدود في الخطة، والمسار يُنادى
 *    من نفس المُشغّل.
 */
import { NextRequest, NextResponse } from 'next/server';
import { readDayConsistency } from '@/src/lib/llm/ledger-consistency';
import { dayWindowUtc, todayUtc } from '@/src/lib/llm/turn-cost-audit';
import { logger } from '@/src/lib/logger';
import { timedRoute } from '@/src/lib/observability/route-timing';
import { cronAuthorized } from '@/src/lib/security/cron-auth';

export const runtime = 'nodejs';

async function handleGET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    logger.warn({ msg: 'cron_ledger_consistency_no_secret' });
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 503 });
  }
  if (!cronAuthorized(req, cronSecret)) {
    logger.warn({ msg: 'cron_ledger_consistency_unauthorized' });
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const asked = req.nextUrl.searchParams.get('day');
  const day = asked ?? todayUtc();
  if (!dayWindowUtc(day)) {
    return NextResponse.json({ error: 'invalid day, expected YYYY-MM-DD' }, { status: 400 });
  }

  const result = await readDayConsistency({ day });
  // سطر السجل أرقام وأسماء شروط فقط.
  logger.info({
    msg: 'cron_ledger_consistency',
    day: result.day,
    source: result.source,
    trustworthy: result.trustworthy,
    failed: result.failed.join(',') || 'none',
    checks: result.checks.map((c) => `${c.name}:${c.ok ? 'ok' : 'failed'}`).join(' '),
  });
  return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
}

export const GET = timedRoute('/api/cron/ledger-consistency', handleGET);
