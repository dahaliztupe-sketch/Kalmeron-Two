import { describe, it, expect } from 'vitest';
import {
  planTurnRecordRetention,
  purgeTurnRecords,
  turnRecordCutoffIso,
  turnRecordRetentionDays,
  type TurnRecordRow,
  type TurnRecordStore,
} from '../src/lib/llm/turn-record-retention';

const NOW = new Date('2026-12-08T12:00:00.000Z');
const CUTOFF = turnRecordCutoffIso(NOW, 30);

function row(id: string, status: string, settledAt?: string): TurnRecordRow {
  return { id, status, settledAt };
}

describe('which turn records are old enough to delete', () => {
  it('deletes a settled record past the window', () => {
    const plan = planTurnRecordRetention([row('a', 'kept', '2026-10-01T00:00:00.000Z')], CUTOFF);
    expect(plan.delete).toEqual(['a']);
    expect(plan.refused).toEqual([]);
  });

  it('keeps a settled record inside the window', () => {
    const plan = planTurnRecordRetention([row('b', 'refunded', '2026-12-01T00:00:00.000Z')], CUTOFF);
    expect(plan.delete).toEqual([]);
  });

  // الحالة التي تكلّف مالاً: حذف وثيقة دور مفتوح يجعل إيقافاً حقيقياً يُقرأ
  // `not_found` بينما الخصم قائم، فيخسر المستخدم رصيداً على إيقاف مشروع.
  it('never deletes an open turn, however old', () => {
    const plan = planTurnRecordRetention([row('c', 'open', '2025-01-01T00:00:00.000Z')], CUTOFF);
    expect(plan.delete).toEqual([]);
    expect(plan.refused).toEqual([]);
  });

  it('refuses a record it cannot date, and reports it', () => {
    const plan = planTurnRecordRetention([row('d', 'kept')], CUTOFF);
    expect(plan.delete).toEqual([]);
    expect(plan.refused).toEqual(['d']);
  });

  it('refuses a status it does not recognise instead of guessing', () => {
    const plan = planTurnRecordRetention([row('e', 'weird', '2026-01-01T00:00:00.000Z')], CUTOFF);
    expect(plan.delete).toEqual([]);
    expect(plan.refused).toEqual(['e']);
  });
});

function memoryStore(rows: TurnRecordRow[], opts: { limitHit?: boolean } = {}) {
  const deleted: string[] = [];
  const runs: unknown[] = [];
  const store: TurnRecordStore = {
    async readOlderThan() {
      return opts.limitHit ? [...rows, ...rows] : rows;
    },
    async deleteByIds(ids) {
      deleted.push(...ids);
      return ids.length;
    },
    async recordRun(result) {
      runs.push(result);
    },
  };
  return { store, deleted, runs };
}

describe('the purge run', () => {
  it('deletes what the plan says, writes a run line, and reports the counts', async () => {
    const { store, deleted, runs } = memoryStore([
      row('old', 'kept', '2026-10-01T00:00:00.000Z'),
      row('new', 'kept', '2026-12-07T00:00:00.000Z'),
      row('undated', 'refunded'),
    ]);

    const result = await purgeTurnRecords({ now: NOW, days: 30, store });

    expect(deleted).toEqual(['old']);
    expect(result.deleted).toBe(1);
    expect(result.refused).toBe(1);
    expect(result.scanned).toBe(3);
    expect(result.cause).toBeUndefined();
    expect(runs).toHaveLength(1);
  });

  it('says so when it hit the batch limit, instead of implying it finished', async () => {
    const { store } = memoryStore([row('old', 'kept', '2026-10-01T00:00:00.000Z')], { limitHit: true });
    const result = await purgeTurnRecords({ now: NOW, days: 30, limit: 2, store });
    expect(result.truncated).toBe(true);
  });

  it('returns a cause rather than throwing when the store fails', async () => {
    const store: TurnRecordStore = {
      async readOlderThan() {
        throw new Error('firestore down');
      },
      async deleteByIds() {
        return 0;
      },
      async recordRun() {},
    };
    const result = await purgeTurnRecords({ now: NOW, days: 30, store });
    expect(result.cause).toContain('firestore down');
    expect(result.deleted).toBe(0);
  });

  it('reads its window from the environment, and ignores nonsense', () => {
    expect(turnRecordRetentionDays({ TURN_RECORD_RETENTION_DAYS: '7' })).toBe(7);
    expect(turnRecordRetentionDays({ TURN_RECORD_RETENTION_DAYS: 'nope' })).toBe(30);
    expect(turnRecordRetentionDays({})).toBe(30);
  });
});
