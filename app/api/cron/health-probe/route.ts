/**
 * Vercel Cron health probe — runs once a day (01:00 UTC, see vercel.json).
 *
 * - Calls the internal /api/health endpoint.
 * - Writes the result to `_health/probe-summary`, which is the only thing the
 *   public /status page reads. Before this write existed the page could never
 *   leave "no measurement yet", however many times the probe ran.
 * - If status !== 'healthy', also logs loudly so Sentry / Vercel Logs alert.
 * - Auth is enforced via CRON_SECRET (same convention as other crons).
 */
import { NextRequest, NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/src/lib/firebase-admin';
import { logger } from '@/src/lib/logger';
import {
  logWorkerAvailability,
  summariseWorkers,
  type WorkerState,
} from '@/src/lib/workers/availability-log';
import { timedRoute } from '@/src/lib/observability/route-timing';
import { SITE_URL } from '@/src/lib/site';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function authorized(req: NextRequest, secret: string): boolean {
  if (req.headers.get('Authorization') === `Bearer ${secret}`) return true;
  if (req.headers.get('x-cron-secret') === secret) return true;
  return false;
}

async function handle(req: NextRequest): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: 'cron_disabled' }, { status: 503 });
  }
  if (!authorized(req, secret)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  // The resolved site address. A local run against a dev server still works
  // because resolveBaseUrl prefers the Replit dev host and NEXT_PUBLIC_APP_URL
  // before the live host.
  const baseUrl = SITE_URL;

  const start = Date.now();
  let status: 'healthy' | 'degraded' | 'down';
  let payload: unknown;
  try {
    // baseUrl comes from NEXT_PUBLIC_APP_URL / VERCEL_URL / PORT — all
    // operator-controlled env vars, never user input. Path is fixed "/api/health".
    // codeql[js/server-side-request-forgery]
    const res = await fetch(`${baseUrl}/api/health`, { cache: 'no-store' });
    payload = await res.json();
    const obj = payload as { status?: string };
    status = obj.status === 'healthy' ? 'healthy' : obj.status === 'degraded' ? 'degraded' : 'down';
  } catch (e) {
    payload = { error: e instanceof Error ? e.message : String(e) };
    status = 'down';
  }
  const durationMs = Date.now() - start;

  // Log degradations loudly so Sentry / Vercel Logs alert on them.
  if (status !== 'healthy') {
    logger.error({ event: 'health_probe_degraded', status, durationMs, payload });
  } else {
    logger.info({ event: 'health_probe_ok', durationMs });
  }

  await writeSummary(status, payload, durationMs);

  return NextResponse.json({ probe: status, durationMs, payload });
}

/** How many probe results the summary keeps for the uptime figure. */
const HISTORY_LIMIT = 30;

type SummaryStatus = 'ok' | 'degraded' | 'down';

function toSummaryStatus(probe: 'healthy' | 'degraded' | 'down'): SummaryStatus {
  return probe === 'healthy' ? 'ok' : probe;
}

interface HistoryPoint {
  t: number;
  s: SummaryStatus;
}

/**
 * Persist the probe result for the public /status page.
 *
 * Never throws: a failed write must not turn a working probe into a 500, and
 * the probe's own response is still useful to whoever called it.
 */
async function writeSummary(
  probe: 'healthy' | 'degraded' | 'down',
  payload: unknown,
  durationMs: number,
): Promise<void> {
  try {
    const ref = adminDb.collection('_health').doc('probe-summary');
    const now = Timestamp.now();
    const prev = await ref.get();
    const prevHistory = prev.exists
      ? ((prev.data() as { history?: HistoryPoint[] }).history ?? [])
      : [];
    const history: HistoryPoint[] = [
      ...prevHistory,
      { t: now.toMillis(), s: toSummaryStatus(probe) },
    ].slice(-HISTORY_LIMIT);

    const checks = (payload as { checks?: Record<string, string> } | null)?.checks ?? {};

    // إشارة العمال: ما يقيسه /api/health يُصبح سطراً قابلاً للعدّ ووثيقة تحمل
    // أول وقت رصد لكل حالة. الحالة العامة لا تتغيّر؛ هذا سطر إضافي، لأن
    // pdfWorker: not_deployed لم يكن يظهر في أي مكان إلا لمن فتح /status.
    const prevWorkers = prev.exists
      ? ((prev.data() as { workers?: Record<string, WorkerState> }).workers ?? null)
      : null;
    const workerSummary = summariseWorkers(checks, prevWorkers, now.toMillis());
    logWorkerAvailability(workerSummary.down);
    const spanMinutes = history.length > 1
      ? Math.round((history[history.length - 1].t - history[0].t) / 60_000)
      : 0;
    const okCount = history.filter((h) => h.s === 'ok').length;

    await ref.set({
      updatedAt: now,
      status: toSummaryStatus(probe),
      checks,
      durationMs,
      // A single measurement is not an uptime percentage. Only report one once
      // there is more than one probe to compare.
      uptimePct: history.length > 1 ? (okCount / history.length) * 100 : null,
      workers: workerSummary.next,
      downWorkers: workerSummary.down.map((w) => w.name),
      windowMinutes: spanMinutes > 0 ? spanMinutes : null,
      // العدد نفسه، لأن النسبة وحدها تُقرأ كأنها مراقبة مستمرة على مدى النافذة.
      samples: history.length,
      okSamples: okCount,
      history,
    });
  } catch (e) {
    logger.error({
      event: 'health_probe_summary_write_failed',
      error: e instanceof Error ? e.message : String(e),
    });
  }
}

export const GET = timedRoute('/api/cron/health-probe', handle);
export const POST = timedRoute('/api/cron/health-probe', handle);
