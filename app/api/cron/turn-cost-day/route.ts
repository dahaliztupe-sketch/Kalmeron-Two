/**
 * GET /api/cron/turn-cost-day
 *
 * تدقيق يوم واحد من سجل `turn_costs`: عدد الأدوار والتكلفة، موزّعة على الوضع
 * (mode) والناتج (outcome)، مع عدد الأدوار المفتوحة وسطور بلا سعر وعلامة
 * الاقتطاع. الغرض أن يُقارن رقم السجل بسطور `llm_call` في السجل التشغيلي، بدل
 * الوثوق بالحساب وحده.
 *
 * القيود التي بُني عليها (شرط صاحب المنتج، 2026-12-08):
 *  - مجاميع فقط. لا معرّف مستخدم ولا بريد ولا صفّ لكل مستخدم، لا في الرد ولا
 *    في سطر السجل. الوثيقة تُقرأ وتُطرح منها كل ما يعرّف صاحبها.
 *  - خلف `CRON_SECRET` فقط، مثل بقية مسارات cron، وبلا نسخة تُنادى من متصفّح.
 *  - لا يُضاف إلى `vercel.json`: عدد مهام cron محدود في الخطة، والمسار يُنادى
 *    من نفس المُشغّل.
 */
import { NextRequest, NextResponse } from 'next/server';
import { readDayAudit, dayWindowUtc, todayUtc } from '@/src/lib/llm/turn-cost-audit';
import { logger } from '@/src/lib/logger';
import { timedRoute } from '@/src/lib/observability/route-timing';
import { cronAuthorized } from '@/src/lib/security/cron-auth';

export const runtime = 'nodejs';

async function handleGET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    logger.warn({ msg: 'cron_turn_cost_day_no_secret' });
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 503 });
  }
  if (!cronAuthorized(req, cronSecret)) {
    logger.warn({ msg: 'cron_turn_cost_day_unauthorized' });
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const asked = req.nextUrl.searchParams.get('day');
  const day = asked ?? todayUtc();
  if (!dayWindowUtc(day)) {
    // خطأ في الطلب لا في القراءة: يوم غير موجود لا يُدوَّر إلى يوم آخر.
    return NextResponse.json({ error: 'invalid day, expected YYYY-MM-DD' }, { status: 400 });
  }

  const audit = await readDayAudit({ day });
  // سطر السجل أرقام فقط: لا معرّف ولا بريد، ولو جاء في الطلب.
  logger.info({
    msg: 'cron_turn_cost_day',
    day: audit.day,
    source: audit.source,
    turns: audit.turns,
    costUsd: audit.costUsd,
    openTurns: audit.openTurns,
    unpricedLines: audit.unpricedLines,
    truncated: audit.truncated,
    ...(audit.cause ? { cause: audit.cause } : {}),
  });
  return NextResponse.json(audit, {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export const GET = timedRoute('/api/cron/turn-cost-day', handleGET);
