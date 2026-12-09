import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  MAX_TIMING_WINDOW_DAYS,
  MIN_SAMPLES_FOR_PERCENTILES,
  percentile,
  timingWindow,
  rankSlowest,
  summariseDay,
  summariseRoute,
  type RouteTimingRow,
} from '@/src/lib/observability/route-timing';

const row = (route: string, ms: number): RouteTimingRow => ({
  route,
  ms,
  status: 200,
  at: '2026-12-09T00:00:00.000Z',
});

describe('route timing rows', () => {
  it('computes nearest-rank percentiles', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(values, 50)).toBe(50);
    expect(percentile(values, 95)).toBe(95);
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([], 95)).toBe(0);
  });

  it('refuses to print a percentile from too few samples', () => {
    const s = summariseRoute('/api/chat', [100, 200]);
    expect(s.p50Ms).toBeUndefined();
    expect(s.p95Ms).toBeUndefined();
    expect(s.note).toContain(`too few samples`);
    expect(s.samples).toBe(2);
  });

  it('reports p50, p95 and the slowest once there are enough samples', () => {
    const values = Array.from({ length: MIN_SAMPLES_FOR_PERCENTILES }, (_, i) => (i + 1) * 10);
    const s = summariseRoute('/api/chat', values);
    expect(s.samples).toBe(MIN_SAMPLES_FOR_PERCENTILES);
    expect(s.p50Ms).toBe(100);
    expect(s.p95Ms).toBe(190);
    expect(s.slowestMs).toBe(200);
  });

  it('names the three slowest routes and leaves the unsayable ones out of the ranking', () => {
    const rows = [
      ...Array.from({ length: 25 }, (_, i) => row('/slow', 500 + i)),
      ...Array.from({ length: 25 }, (_, i) => row('/medium', 200 + i)),
      ...Array.from({ length: 25 }, (_, i) => row('/quick', 50 + i)),
      ...Array.from({ length: 25 }, (_, i) => row('/fourth', 10 + i)),
      row('/lonely', 9999),
    ];
    const { routes, slowest } = summariseDay(rows);
    expect(slowest.map((s) => s.route)).toEqual(['/slow', '/medium', '/quick']);
    const lonely = routes.find((r) => r.route === '/lonely')!;
    expect(lonely.p95Ms).toBeUndefined();
    expect(lonely.note).toBeTruthy();
  });

  it('never lets a timing write fail a request', () => {
    const src = readFileSync(join(process.cwd(), 'src/lib/observability/route-timing.ts'), 'utf8');
    expect(src).toContain('after(async () => {');
    expect(src).toContain('route_timing_write_failed');
    expect(src).toContain('route_timing_deferred_unavailable');
    // no identifiers: the row is route, duration, status and time only
    const rowBlock = src.slice(src.indexOf('export interface RouteTimingRow'), src.indexOf('export interface RouteTimingSummary'));
    expect(rowBlock).not.toMatch(/user|email|ip\b/i);
  });

  it('is wired into the two chat routes', () => {
    for (const p of ['app/api/chat/route.ts', 'app/api/chat/stream/route.ts']) {
      const src = readFileSync(join(process.cwd(), p), 'utf8');
      expect(src).toContain('recordRouteTiming(');
    }
  });
});

describe('cron routes are timed', () => {
  it('wraps every cron route with the same helper', async () => {
    const { readdirSync, existsSync } = await import('fs');
    const dir = 'app/api/cron';
    const routes = readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && existsSync(`${dir}/${e.name}/route.ts`))
      .map((e) => e.name);
    expect(routes.length).toBeGreaterThan(10);
    for (const name of routes) {
      const src = readFileSync(join(process.cwd(), dir, name, 'route.ts'), 'utf8');
      expect(src, name).toContain(`timedRoute('/api/cron/${name}'`);
    }
  });
});

/**
 * 2026-12-09: a route that runs once a night produces one sample a day, so the
 * twenty-sample floor made "too few samples" the permanent answer for every cron
 * route. The window is what makes a real percentile possible without lowering
 * the floor or inventing a distribution out of one run.
 */
describe('timingWindow', () => {
  it('one day means that day', () => {
    expect(timingWindow('2026-12-09', 1)).toEqual({
      sinceIso: '2026-12-09T00:00:00.000Z',
      untilIso: '2026-12-10T00:00:00.000Z',
    });
  });

  it('a week reaches back seven days and stops at the end of the given day', () => {
    expect(timingWindow('2026-12-09', 7)).toEqual({
      sinceIso: '2026-12-03T00:00:00.000Z',
      untilIso: '2026-12-10T00:00:00.000Z',
    });
  });

  it('refuses a window it cannot honour', () => {
    expect(timingWindow('2026-12-09', 0)).toBeNull();
    expect(timingWindow('2026-12-09', MAX_TIMING_WINDOW_DAYS + 1)).toBeNull();
    expect(timingWindow('2026-12-09', 2.5)).toBeNull();
    expect(timingWindow('2026-02-30', 1)).toBeNull();
    expect(timingWindow('9 December', 1)).toBeNull();
  });

  it('a nightly route reaches percentiles only across days', () => {
    const oneDay = Array.from({ length: 1 }, (_, i) => ({
      route: '/api/cron/nightly',
      ms: 900 + i,
      status: 200,
      at: '2026-12-09T01:00:00.000Z',
    }));
    expect(summariseDay(oneDay).routes[0]!.p95Ms).toBeUndefined();

    const acrossDays = Array.from({ length: MIN_SAMPLES_FOR_PERCENTILES }, (_, i) => ({
      route: '/api/cron/nightly',
      ms: 900 + i * 10,
      status: 200,
      at: new Date(Date.parse('2026-11-15T01:00:00.000Z') + i * 86_400_000).toISOString(),
    }));
    const summary = summariseDay(acrossDays).routes[0]!;
    expect(summary.samples).toBe(MIN_SAMPLES_FOR_PERCENTILES);
    expect(summary.p50Ms).toBeGreaterThan(0);
    expect(summary.p95Ms).toBeGreaterThanOrEqual(summary.p50Ms!);
  });
});
