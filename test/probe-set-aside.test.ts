import { describe, it, expect } from 'vitest';
import { auditDay } from '@/src/lib/llm/turn-cost-audit';
import { checkDayConsistency, PROBE_SET_ASIDE_RULE } from '@/src/lib/llm/ledger-consistency';

const DAY = '2026-12-08';
const SINCE = Date.parse('2026-12-08T00:00:00Z');
const UNTIL = SINCE + 86_400_000;
const at = (h: number) => new Date(SINCE + h * 3_600_000).toISOString();

const probeDoc = {
  id: 'qa-probe-1',
  probe: true,
  settledAt: at(10),
  costUsd: 0.001,
  mode: 'flash',
  outcome: 'refunded',
  refundAnomaly: 'charge_unknown',
};

const userDoc = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  settledAt: at(11),
  costUsd: 0.001,
  mode: 'flash',
  outcome: 'kept',
  ...extra,
});

function run(docs: Record<string, unknown>[]) {
  const audit = auditDay(docs, { day: DAY, sinceMs: SINCE, untilMs: UNTIL });
  return { audit, result: checkDayConsistency(audit, docs) };
}

describe('probe turns are set aside, visibly', () => {
  it('keeps a probe anomaly out of the numbers and says how many it set aside', () => {
    const { audit, result } = run([probeDoc, userDoc('u1')]);
    expect(audit.turns).toBe(1);
    expect(audit.chargeUnknownAnomalies).toBe(0);
    expect(result.trustworthy).toBe(true);
    expect(result.setAside).toEqual({ probeTurns: 1, rule: PROBE_SET_ASIDE_RULE });
  });

  it('still fails for a turn that looks like a probe but carries no flag', () => {
    const { result } = run([{ ...probeDoc, id: 'real-1', probe: undefined }, userDoc('u2')]);
    expect(result.trustworthy).toBe(false);
    expect(result.failed).toContain('no-refund-against-unknown-charge');
    expect(result.setAside).toBeUndefined();
  });

  it('says nothing about setting aside when there were no probes', () => {
    const { result } = run([userDoc('u3')]);
    expect(result.setAside).toBeUndefined();
  });
});

describe('an anomaly the probe rule cannot account for is explained, not excused', () => {
  it('names the predating possibility and still fails', () => {
    const { result } = run([{ ...probeDoc, id: 'real-2', probe: undefined }, probeDoc, userDoc('u4')]);
    const check = result.checks.find((c) => c.name === 'no-refund-against-unknown-charge')!;
    expect(check.ok).toBe(false);
    expect(check.detail).toContain('before probe marking existed');
    expect(check.detail).toContain('does not treat that as a pass');
  });

  it('says a day with no flags at all looks like a pre-marking day', () => {
    const { result } = run([{ ...probeDoc, id: 'real-3', probe: undefined }, userDoc('u5')]);
    const check = result.checks.find((c) => c.name === 'no-refund-against-unknown-charge')!;
    expect(check.detail).toContain('before probe marking looks like');
    expect(result.trustworthy).toBe(false);
  });
});

describe('the flag reaches the document the check reads', () => {
  const fs = require('fs');
  const path = require('path');
  const route = fs.readFileSync(path.join(process.cwd(), 'app/api/chat/route.ts'), 'utf8');
  const cost = fs.readFileSync(path.join(process.cwd(), 'src/lib/llm/turn-cost.ts'), 'utf8');

  it('is passed when the cost record opens, not only on the turn record', () => {
    expect(route).toContain('const isProbe = tokenProbe || (qaUid !== \'\' && userId === qaUid);');
    expect(route).toContain('probe: isProbe,');
    const start = route.indexOf('startTurnCost({');
    const block = route.slice(start, start + 400);
    expect(block).toContain('probe:');
  });

  it('is written onto the cost document', () => {
    expect(cost).toContain('...(acc.probe ? { probe: true } : {}),');
  });

  it('survives the reader that maps documents to audit rows', () => {
    const auditSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/llm/turn-cost-audit.ts'), 'utf8');
    expect(auditSrc).toContain('probe: data.probe,');
  });
});

describe('the gap between the record write and the charge note is measured, not guessed', () => {
  it('reports min, median and max over the day', () => {
    const docs = [
      userDoc('g1', { openToChargeMs: 300 }),
      userDoc('g2', { openToChargeMs: 500 }),
      userDoc('g3', { openToChargeMs: 900 }),
    ];
    const { audit, result } = run(docs);
    expect(audit.chargeGap).toEqual({ turns: 3, minMs: 300, p50Ms: 500, maxMs: 900 });
    expect(result.chargeGap?.maxMs).toBe(900);
  });

  it('measures the gap on probe turns too, without counting them as users', () => {
    const { audit, result } = run([
      { ...probeDoc, id: 'p-gap', openToChargeMs: 700 },
      userDoc('g5', { openToChargeMs: 400 }),
    ]);
    expect(audit.probeTurns).toBe(1);
    expect(audit.turns).toBe(1);
    expect(audit.chargeGap).toEqual({ turns: 2, minMs: 400, p50Ms: 700, maxMs: 700 });
    expect(result.chargeGap?.turns).toBe(2);
  });

  it('says nothing when no turn carries a measurement', () => {
    const { result } = run([userDoc('g4')]);
    expect(result.chargeGap).toBeUndefined();
  });
});
