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
