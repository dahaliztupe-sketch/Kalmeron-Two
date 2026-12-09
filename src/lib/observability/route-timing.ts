/**
 * Per-route request timing, kept as data rather than read from logs.
 *
 * Why this exists (2026-12-09): a p95 per route could not be computed from
 * anything the project stores. `turn_costs` measures a whole chat turn, which
 * the model dominates, and the runtime logs are not something the owner wants
 * counted. So each instrumented route writes one tiny row and a rollup reads
 * them.
 *
 * The rules, all of them deliberate:
 *  - a timing row is route, duration, status and timestamp. No user id, no
 *    email, no ip, nothing that names a person.
 *  - the write can never fail a request. It runs after the response (`after`)
 *    and every path is wrapped: a failed write is a log line, never an error
 *    a caller sees.
 *  - a route with too few samples says so instead of printing a percentile
 *    that means nothing.
 */
import { after } from 'next/server';
import { logger } from '@/src/lib/logger';

export const ROUTE_TIMINGS_COLLECTION = 'route_timings';

/** Below this, a p95 is noise dressed as a number. */
export const MIN_SAMPLES_FOR_PERCENTILES = 20;

export interface RouteTimingRow {
  route: string;
  ms: number;
  status: number;
  at: string;
}

export interface RouteTimingSummary {
  route: string;
  samples: number;
  p50Ms?: number;
  p95Ms?: number;
  slowestMs?: number;
  note?: string;
}

/**
 * Record one request. Never throws, never awaited by the caller: the work is
 * handed to `after`, which runs once the response is on its way.
 */
export function recordRouteTiming(route: string, ms: number, status: number): void {
  const row: RouteTimingRow = {
    route,
    ms: Math.max(0, Math.round(ms)),
    status,
    at: new Date().toISOString(),
  };
  try {
    after(async () => {
      try {
        const { adminDb } = await import('@/src/lib/firebase-admin');
        await adminDb.collection(ROUTE_TIMINGS_COLLECTION).add(row);
      } catch (e) {
        logger.warn({
          msg: 'route_timing_write_failed',
          route: row.route,
          error: e instanceof Error ? e.message : 'unknown',
        });
      }
    });
  } catch (e) {
    // Outside a request scope (a unit test, a script) `after` refuses. That is
    // not an error worth failing anything over.
    logger.warn({
      msg: 'route_timing_deferred_unavailable',
      route: row.route,
      error: e instanceof Error ? e.message : 'unknown',
    });
  }
}

/**
 * Wrap a route handler so it times itself. Same rules as `recordRouteTiming`:
 * the row is written after the response and nothing here can fail the request.
 */
export function timedRoute<T extends (req: never) => Promise<Response>>(route: string, handler: T): T {
  const wrapped = async (req: never): Promise<Response> => {
    const startedMs = Date.now();
    let status = 500;
    try {
      const res = await handler(req);
      status = res.status;
      return res;
    } finally {
      recordRouteTiming(route, Date.now() - startedMs, status);
    }
  };
  return wrapped as T;
}

/** Nearest-rank percentile on an ascending array. */
export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank))];
}

/** How many days a rollup may span. A quarter is enough to reach twenty samples on a daily job. */
export const MAX_TIMING_WINDOW_DAYS = 90;

/**
 * The window a rollup reads: the given UTC day and the `days - 1` days before it.
 *
 * Why a window at all (2026-12-09): a route that runs once a night produces one
 * sample a day, so "twenty samples in one day" is a rule no daily cron route can
 * ever satisfy - the honest answer would be "too few samples" forever. Spanning
 * days is the smallest change that lets a real percentile exist without
 * pretending a single run is a distribution. The refusal below twenty samples
 * stays exactly where it is.
 */
export function timingWindow(
  day: string,
  days: number,
): { sinceIso: string; untilIso: string } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const startOfDayMs = Date.parse(`${day}T00:00:00.000Z`);
  if (!Number.isFinite(startOfDayMs)) return null;
  // An impossible date (2026-02-30) is refused: a day that did not exist has no rows.
  if (new Date(startOfDayMs).toISOString().slice(0, 10) !== day) return null;
  if (!Number.isInteger(days) || days < 1 || days > MAX_TIMING_WINDOW_DAYS) return null;
  const untilMs = startOfDayMs + 86_400_000;
  return {
    sinceIso: new Date(untilMs - days * 86_400_000).toISOString(),
    untilIso: new Date(untilMs).toISOString(),
  };
}

export function summariseRoute(route: string, values: number[]): RouteTimingSummary {
  const sorted = [...values].sort((a, b) => a - b);
  const samples = sorted.length;
  if (samples < MIN_SAMPLES_FOR_PERCENTILES) {
    return {
      route,
      samples,
      note: `too few samples to say anything (${samples} of ${MIN_SAMPLES_FOR_PERCENTILES})`,
    };
  }
  return {
    route,
    samples,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    slowestMs: sorted[sorted.length - 1],
  };
}

/** Slowest three by p95, and routes with no percentile last. */
export function rankSlowest(summaries: RouteTimingSummary[], take = 3): RouteTimingSummary[] {
  return [...summaries]
    .sort((a, b) => {
      const av = a.p95Ms ?? -1;
      const bv = b.p95Ms ?? -1;
      if (av !== bv) return bv - av;
      return a.route.localeCompare(b.route);
    })
    .slice(0, take);
}

export function summariseDay(rows: RouteTimingRow[]): {
  routes: RouteTimingSummary[];
  slowest: RouteTimingSummary[];
} {
  const byRoute = new Map<string, number[]>();
  for (const row of rows) {
    const ms = Number(row.ms);
    if (!Number.isFinite(ms) || ms < 0) continue;
    const list = byRoute.get(row.route) ?? [];
    list.push(ms);
    byRoute.set(row.route, list);
  }
  const routes = [...byRoute.entries()]
    .map(([route, values]) => summariseRoute(route, values))
    .sort((a, b) => (b.p95Ms ?? -1) - (a.p95Ms ?? -1) || a.route.localeCompare(b.route));
  return { routes, slowest: rankSlowest(routes) };
}
