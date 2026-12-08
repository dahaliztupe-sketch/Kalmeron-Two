/**
 * GET /api/cron/route-timings?day=YYYY-MM-DD
 *
 * p50 and p95 per instrumented route for one UTC day, from `route_timings`,
 * and the slowest three named. A route with too few samples says so instead of
 * printing a percentile that means nothing.
 *
 * القيود:
 *  - أرقام وأسماء مسارات فقط. لا معرّف مستخدم ولا بريد ولا عنوان، لأن القياس
 *    يحتاج المسار والزمن لا صاحب الطلب.
 *  - خلف `CRON_SECRET` فقط، مثل بقية مسارات cron.
 *  - لا يُضاف إلى `vercel.json`: عدد مهام cron محدود في الخطة، والمسار يُنادى
 *    من نفس المُشغّل بعد أي نشر.
 */
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/src/lib/firebase-admin';
import { logger } from '@/src/lib/logger';
import {
  ROUTE_TIMINGS_COLLECTION,
  summariseDay,
  type RouteTimingRow,
} from '@/src/lib/observability/route-timing';
import { dayWindowUtc, todayUtc } from '@/src/lib/llm/turn-cost-audit';
import { timedRoute } from '@/src/lib/observability/route-timing';

export const runtime = 'nodejs';

const MAX_ROWS = 5000;

async function handleGET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    logger.warn({ msg: 'cron_route_timings_no_secret' });
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 503 });
  }
  if (req.headers.get('Authorization') !== `Bearer ${cronSecret}`) {
    logger.warn({ msg: 'cron_route_timings_unauthorized' });
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const day = req.nextUrl.searchParams.get('day') ?? todayUtc();
  const window = dayWindowUtc(day);
  if (!window) {
    return NextResponse.json({ error: 'invalid day, expected YYYY-MM-DD' }, { status: 400 });
  }
  const sinceIso = new Date(window.sinceMs).toISOString();
  const untilIso = new Date(window.untilMs).toISOString();

  let rows: RouteTimingRow[] = [];
  let truncated = false;
  try {
    const snap = await adminDb
      .collection(ROUTE_TIMINGS_COLLECTION)
      .where('at', '>=', sinceIso)
      .where('at', '<', untilIso)
      .orderBy('at', 'desc')
      .limit(MAX_ROWS)
      .get();
    rows = snap.docs.map((d) => d.data() as RouteTimingRow);
    truncated = snap.size >= MAX_ROWS;
  } catch (e) {
    const cause = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    logger.warn({ msg: 'cron_route_timings_read_failed', day, cause });
    return NextResponse.json(
      { day, source: 'unavailable', cause, routes: [], slowest: [] },
      { status: 200 },
    );
  }

  const { routes, slowest } = summariseDay(rows);
  logger.info({
    msg: 'cron_route_timings',
    day,
    rows: rows.length,
    routes: routes.length,
    truncated,
  });
  return NextResponse.json({
    day,
    source: 'route_timings',
    rows: rows.length,
    truncated,
    routes,
    slowest,
  });
}

export const GET = timedRoute('/api/cron/route-timings', handleGET);
