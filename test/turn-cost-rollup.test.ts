/**
 * مجاميع التكلفة من `turn_costs` لا من ذاكرة النسخة.
 *
 * التدقيق (البند 6): لوحة الإدارة كانت تقرأ خرائط في الذاكرة، وكل بداية
 * باردة تبدأ من صفر، فالناس يقرأون رقماً ليس تكلفة اليوم. هذه الاختبارات تثبت
 * الجمع من السجل، وأن تعذّر السجل يُعلَن بدل أن يُستبدل برقم من الذاكرة.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  aggregateTurnCosts,
  readTurnCostRollup,
  utcDayStartMs,
} from '@/src/lib/llm/turn-cost-rollup';

const DAY = new Date('2026-12-07T09:00:00.000Z');
const SINCE = utcDayStartMs(DAY);
const UNTIL = SINCE + 86_400_000;

function doc(settledAtMs: number, costUsd: number, modelMix: Record<string, number>) {
  return { settledAt: new Date(settledAtMs).toISOString(), costUsd, modelMix };
}

describe('aggregateTurnCosts', () => {
  it('counts calls per model across turns and sorts the busiest first', () => {
    const rollup = aggregateTurnCosts(
      [
        doc(SINCE + 1_000, 0.02, { 'gemini-2.5-flash': 1 }),
        doc(SINCE + 2_000, 0.03, { 'gemini-2.5-flash': 2, 'gpt-5': 1 }),
      ],
      { sinceMs: SINCE, untilMs: UNTIL },
    );
    expect(rollup.source).toBe('ledger');
    expect(rollup.turns).toBe(2);
    expect(rollup.costUsd).toBeCloseTo(0.05, 10);
    // flash: 1 + 2 = 3 أسطر، gpt-5: سطر واحد.
    expect(rollup.byModel.map((r) => r.model)).toEqual(['gemini-2.5-flash', 'gpt-5']);
    expect(rollup.byModel[0].calls).toBe(3);
    expect(rollup.byModel[1].calls).toBe(1);
  });

  it('never reads a model count as dollars', () => {
    // الحادثة: modelMix عدّاد أسطر، وجمعه في costUsd عرض «$12.0000» على الإنتاج
    // بينما تكلفة اليوم في السجل 0.002922. العدد يجب أن يبقى عدداً.
    const rollup = aggregateTurnCosts([doc(SINCE + 1_000, 0.002922, { 'gemini-3.5-flash-lite': 12 })], {
      sinceMs: SINCE,
      untilMs: UNTIL,
    });
    expect(rollup.costUsd).toBeCloseTo(0.002922, 10);
    expect(rollup.byModel[0].calls).toBe(12);
    expect(rollup.byModel[0].costUsd).toBe(0);
  });

  it('ignores turns outside the window instead of counting them', () => {
    const rollup = aggregateTurnCosts(
      [
        doc(SINCE - 1_000, 9, { old: 9 }),
        doc(SINCE + 1_000, 0.01, { fresh: 0.01 }),
        doc(UNTIL + 1_000, 7, { future: 7 }),
      ],
      { sinceMs: SINCE, untilMs: UNTIL },
    );
    expect(rollup.turns).toBe(1);
    expect(rollup.costUsd).toBeCloseTo(0.01, 10);
    expect(rollup.byModel.map((r) => r.model)).toEqual(['fresh']);
  });

  it('never invents per-model tokens, because the ledger does not carry them', () => {
    const rollup = aggregateTurnCosts([doc(SINCE + 1_000, 0.01, { m: 0.01 })], {
      sinceMs: SINCE,
      untilMs: UNTIL,
    });
    expect(rollup.tokensPerModel).toBe(false);
    expect(rollup.byModel[0].inputTokens).toBe(0);
    expect(rollup.byModel[0].outputTokens).toBe(0);
  });

  it('marks a capped read as a lower bound', () => {
    const rollup = aggregateTurnCosts([doc(SINCE + 1_000, 0.01, { m: 0.01 })], {
      sinceMs: SINCE,
      untilMs: UNTIL,
      truncated: true,
    });
    expect(rollup.truncated).toBe(true);
  });

  it('counts a turn with no model mix in the total but in no model row', () => {
    const rollup = aggregateTurnCosts([doc(SINCE + 1_000, 0.04, {})], {
      sinceMs: SINCE,
      untilMs: UNTIL,
    });
    expect(rollup.turns).toBe(1);
    expect(rollup.costUsd).toBeCloseTo(0.04, 10);
    expect(rollup.byModel).toEqual([]);
  });
});

describe('readTurnCostRollup', () => {
  it('reports an unreadable ledger as unavailable, with no borrowed number', async () => {
    const rollup = await readTurnCostRollup({
      now: DAY,
      reader: async () => {
        throw new Error('firestore down');
      },
    });
    expect(rollup.source).toBe('unavailable');
    expect(rollup.byModel).toEqual([]);
    expect(rollup.costUsd).toBe(0);
    expect(rollup.cause).toContain('firestore down');
  });

  it('reads from the start of the UTC day and marks a full page as truncated', async () => {
    let askedSince = '';
    const rollup = await readTurnCostRollup({
      now: DAY,
      limit: 2,
      reader: async (sinceIso, limit) => {
        askedSince = sinceIso;
        expect(limit).toBe(2);
        return [doc(SINCE + 1_000, 0.01, { m: 0.01 }), doc(SINCE + 2_000, 0.01, { m: 0.01 })];
      },
    });
    expect(askedSince).toBe(new Date(SINCE).toISOString());
    expect(rollup.source).toBe('ledger');
    expect(rollup.truncated).toBe(true);
    expect(rollup.turns).toBe(2);
  });
});

describe('wiring', () => {
  it('the admin route serves the ledger rollup, not the instance map, as byModel', () => {
    const route = readFileSync('app/api/admin/llm-audit/route.ts', 'utf8');
    expect(route).toContain('readTurnCostRollup');
    expect(route).toContain('byModel: rollup.byModel');
    expect(route).toContain('instance: getCostByModel()');
  });

  it('the admin route is guarded by the platform-admin guard, not by a second email list', () => {
    const route = readFileSync('app/api/admin/llm-audit/route.ts', 'utf8');
    expect(route).toContain('await requirePlatformAdmin(req)');
    // قائمة سماح ثانية بالبريد تفشل مغلقة حين لا تُضبط في البيئة: لا تُقرأ هنا.
    expect(route).not.toContain('process.env.ADMIN_EMAILS');
    expect(route).not.toContain('isAdmin(');
  });

  it('the widget says where the number came from', () => {
    const widget = readFileSync('components/admin/CostByModelWidget.tsx', 'utf8');
    expect(widget).toContain('turn_costs');
    expect(widget).toContain("source === 'unavailable'");
  });
});
