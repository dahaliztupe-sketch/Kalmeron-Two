/**
 * تقادم سجل التكلفة: نافذة واحدة معلنة، وما لا نستطيع تأريخه يبقى ويُبلَّغ عنه.
 *
 * التدقيق (البند 6، النصف الثاني): لا عمل تصفير في أي مكان. هذه الاختبارات
 * تثبت القرار (365 يوماً)، والرفض (صفّ بلا تاريخ لا يُحذف)، وأن كل تشغيل
 * يكتب سجله الدائم حتى لو فشل.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  PURGE_BATCH_LIMIT,
  planRetention,
  purgeTurnCosts,
  retentionCutoffIso,
  retentionDays,
  TURN_COST_RETENTION_DAYS,
  type PurgeResult,
  type PurgeStore,
} from '@/src/lib/llm/turn-cost-retention';

const NOW = new Date('2026-12-07T00:00:00.000Z');
const CUTOFF = retentionCutoffIso(NOW, 365);

function store(rows: { id: string; settledAt?: unknown }[], opts: { failRead?: boolean } = {}) {
  const deleted: string[] = [];
  const runs: PurgeResult[] = [];
  const s: PurgeStore = {
    async readOlderThan(_cutoff, limit) {
      if (opts.failRead) throw new Error('firestore down');
      return rows.slice(0, limit);
    },
    async deleteByIds(ids) {
      deleted.push(...ids);
      return ids.length;
    },
    async recordRun(result) {
      runs.push(result);
    },
  };
  return { s, deleted, runs };
}

describe('retentionDays', () => {
  it('defaults to 365 and reads the environment when it says something sane', () => {
    expect(retentionDays({})).toBe(TURN_COST_RETENTION_DAYS);
    expect(TURN_COST_RETENTION_DAYS).toBe(365);
    expect(retentionDays({ TURN_COST_RETENTION_DAYS: '90' })).toBe(90);
    expect(retentionDays({ TURN_COST_RETENTION_DAYS: '0' })).toBe(365);
    expect(retentionDays({ TURN_COST_RETENTION_DAYS: 'abc' })).toBe(365);
  });
});

describe('planRetention', () => {
  it('deletes what is older than the cutoff and keeps what is newer', () => {
    const plan = planRetention(
      [
        { id: 'old', settledAt: '2025-01-01T00:00:00.000Z' },
        { id: 'new', settledAt: '2026-11-01T00:00:00.000Z' },
      ],
      CUTOFF,
    );
    expect(plan.delete).toEqual(['old']);
    expect(plan.refused).toEqual([]);
  });

  it('refuses a row it cannot date instead of deleting it', () => {
    const plan = planRetention([{ id: 'undated' }, { id: 'bad', settledAt: 42 }], CUTOFF);
    expect(plan.delete).toEqual([]);
    expect(plan.refused).toEqual(['undated', 'bad']);
  });
});

describe('purgeTurnCosts', () => {
  it('deletes the old rows, reports counts and records the run durably', async () => {
    const { s, deleted, runs } = store([
      { id: 'a', settledAt: '2025-01-01T00:00:00.000Z' },
      { id: 'b', settledAt: '2024-06-01T00:00:00.000Z' },
      { id: 'c' },
    ]);
    const result = await purgeTurnCosts({ now: NOW, store: s });
    expect(result.deleted).toBe(2);
    expect(result.refused).toBe(1);
    expect(result.days).toBe(365);
    expect(result.truncated).toBe(false);
    expect(deleted.sort()).toEqual(['a', 'b']);
    expect(runs).toHaveLength(1);
    expect(runs[0].deleted).toBe(2);
    expect(runs[0].refused).toBe(1);
  });

  it('marks a full batch as truncated so the next run finishes the job', async () => {
    const rows = Array.from({ length: PURGE_BATCH_LIMIT }, (_, i) => ({
      id: `r${i}`,
      settledAt: '2025-01-01T00:00:00.000Z',
    }));
    const { s } = store(rows);
    const result = await purgeTurnCosts({ now: NOW, store: s });
    expect(result.truncated).toBe(true);
    expect(result.deleted).toBe(PURGE_BATCH_LIMIT);
  });

  it('reports an unreadable store and still records the attempt', async () => {
    const { s, runs } = store([], { failRead: true });
    const result = await purgeTurnCosts({ now: NOW, store: s });
    expect(result.deleted).toBe(0);
    expect(result.cause).toContain('firestore down');
    expect(runs).toHaveLength(1);
    expect(runs[0].cause).toContain('firestore down');
  });
});

describe('wiring', () => {
  it('the cron route is secret-gated like the other cron routes', () => {
    const route = readFileSync('app/api/cron/purge-turn-costs/route.ts', 'utf8');
    expect(route).toContain('CRON_SECRET');
    expect(route).toContain('purgeTurnCosts');
  });

  it('the legal guide states the window the code enforces', () => {
    const doc = readFileSync('docs/dpia/legal-guide.md', 'utf8');
    expect(doc).toContain('365 days');
    expect(doc).toContain('retention_runs');
    expect(doc).not.toContain('There is no automatic purge job yet');
  });
});
