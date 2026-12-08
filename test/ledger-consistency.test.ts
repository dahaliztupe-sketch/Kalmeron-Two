import { describe, it, expect } from 'vitest';
import { checkDayConsistency, readDayConsistency, TERMINAL_OUTCOMES } from '../src/lib/llm/ledger-consistency';
import { auditDay, type AuditDoc, type DayAudit } from '../src/lib/llm/turn-cost-audit';

/**
 * فحص اتساق السجل: ثلاثة شروط، وكل شرط يُسقط اليوم باسمه.
 *
 * الملف موجود لأن السؤال صار "هل يمكن الوثوق بتدقيق هذا اليوم؟" بعد أن قرّر
 * صاحب المنتج (2026-12-08) ألا ندفع مقابل احتفاظ السجل التشغيلي. الفحص يجب أن
 * يسقط حين يسقط شيء، لا أن يمرّ دائماً.
 */

const DAY = '2026-12-08';
const SINCE = Date.parse(`${DAY}T00:00:00.000Z`);
const NOON = SINCE + 12 * 3_600_000;

function doc(
  id: string,
  settledAtMs: number,
  costUsd: number,
  outcome: string,
  extra: Record<string, unknown> = {},
): AuditDoc {
  return { id, settledAt: new Date(settledAtMs).toISOString(), costUsd, outcome, mode: 'chat', ...extra };
}

function auditOf(docs: AuditDoc[], nowMs = NOON): DayAudit {
  return auditDay(docs, {
    day: DAY,
    sinceMs: SINCE,
    untilMs: SINCE + 86_400_000,
    nowMs,
    openOlderThanMinutes: 15,
  });
}

const clean: AuditDoc[] = [
  doc('t1', SINCE + 1_000, 0.000042, 'kept'),
  doc('t2', SINCE + 2_000, 0.00011, 'refunded'),
  doc('t3', SINCE + 3_000, 0.0002, 'abandoned'),
];

describe('checkDayConsistency', () => {
  it('calls a day trustworthy when all three hold', () => {
    const result = checkDayConsistency(auditOf(clean), clean);
    expect(result.trustworthy).toBe(true);
    expect(result.failed).toEqual([]);
    expect(result.checks.map((c) => c.name)).toEqual([
      'parts-sum-to-whole',
      'one-outcome-per-turn',
      'no-turn-open-past-timeout',
      'no-refund-that-moved-nothing',
      'no-refund-against-unknown-charge',
    ]);
    expect(result.checks.every((c) => c.ok)).toBe(true);
    expect(result.checks[0]!.numbers.turns).toBe(3);
  });

  it('fails parts-sum-to-whole when the parts do not add up', () => {
    const audit = auditOf(clean);
    const tampered: DayAudit = { ...audit, turns: audit.turns + 1 };
    const result = checkDayConsistency(tampered, clean);
    expect(result.trustworthy).toBe(false);
    expect(result.failed).toEqual(['parts-sum-to-whole']);
    expect(result.checks[0]!.detail).toContain('of 4 turns');
  });

  it('fails parts-sum-to-whole when the read was truncated', () => {
    const audit: DayAudit = { ...auditOf(clean), truncated: true };
    const result = checkDayConsistency(audit, clean);
    expect(result.failed).toEqual(['parts-sum-to-whole']);
    expect(result.checks[0]!.detail).toContain('document limit');
  });

  it('fails one-outcome-per-turn on a duplicated turn id', () => {
    const docs = [...clean, doc('t1', SINCE + 4_000, 0.0003, 'kept')];
    const result = checkDayConsistency(auditOf(docs), docs);
    expect(result.trustworthy).toBe(false);
    expect(result.failed).toEqual(['one-outcome-per-turn']);
    expect(result.checks[1]!.numbers.duplicateIds).toBe(1);
  });

  it('fails one-outcome-per-turn on an outcome it cannot name', () => {
    const docs = [...clean, doc('t4', SINCE + 5_000, 0.0004, 'mystery')];
    const result = checkDayConsistency(auditOf(docs), docs);
    expect(result.failed).toEqual(['one-outcome-per-turn']);
    expect(result.checks[1]!.numbers.unlabelled).toBe(1);
  });

  it('fails one-outcome-per-turn when a document has no id', () => {
    const docs: AuditDoc[] = [...clean, { settledAt: new Date(SINCE + 6_000).toISOString(), costUsd: 0.0005, outcome: 'kept', mode: 'chat' }];
    const result = checkDayConsistency(auditOf(docs), docs);
    expect(result.failed).toEqual(['one-outcome-per-turn']);
    expect(result.checks[1]!.numbers.missingIds).toBe(1);
  });

  it('fails no-turn-open-past-timeout on a turn left open past the sweeper timeout', () => {
    const docs = [...clean, doc('t5', SINCE + 7_000, 0.0006, 'open')];
    const result = checkDayConsistency(auditOf(docs, SINCE + 7_000 + 20 * 60_000), docs);
    expect(result.trustworthy).toBe(false);
    expect(result.failed).toEqual(['no-turn-open-past-timeout']);
    expect(result.checks[2]!.numbers.staleOpenTurns).toBe(1);
  });

  it('keeps a turn that is open but still inside the timeout', () => {
    const docs = [...clean, doc('t6', SINCE + 8_000, 0.0007, 'open')];
    const result = checkDayConsistency(auditOf(docs, SINCE + 8_000 + 60_000), docs);
    expect(result.trustworthy).toBe(true);
    expect(result.checks[2]!.numbers.openTurns).toBe(1);
    expect(result.checks[2]!.numbers.staleOpenTurns).toBe(0);
  });

  it('fails no-turn-open-past-timeout when the audit used a different threshold than the sweeper', () => {
    const audit: DayAudit = { ...auditOf(clean), openOlderThanMinutes: 45 };
    const result = checkDayConsistency(audit, clean);
    expect(result.failed).toEqual(['no-turn-open-past-timeout']);
    expect(result.checks[2]!.detail).toContain('the sweeper times out at 15');
  });

  it('fails when a refund was claimed against a missing wallet', () => {
    const docs = [...clean, doc('t7', SINCE + 9_000, 0.0008, 'refunded', { refundAnomaly: 'wallet_missing' })];
    const result = checkDayConsistency(auditOf(docs), docs);
    expect(result.trustworthy).toBe(false);
    expect(result.failed).toEqual(['no-refund-that-moved-nothing']);
    expect(result.checks[3]!.numbers.walletMissingAnomalies).toBe(1);
  });

  it('fails when a turn was settled without a recorded charge breakdown', () => {
    const docs = [...clean, doc('t8', SINCE + 10_000, 0.0009, 'refunded', { refundAnomaly: 'charge_unknown' })];
    const result = checkDayConsistency(auditOf(docs), docs);
    expect(result.trustworthy).toBe(false);
    expect(result.failed).toEqual(['no-refund-against-unknown-charge']);
    expect(result.checks[4]!.numbers.chargeUnknownAnomalies).toBe(1);
  });

  it('never calls an unreadable ledger trustworthy', () => {
    const unreadable: DayAudit = {
      ...auditOf([]),
      source: 'unavailable',
      cause: 'Error: permission denied',
    };
    const result = checkDayConsistency(unreadable, []);
    expect(result.trustworthy).toBe(false);
    expect(result.cause).toContain('permission denied');
    expect(result.checks[0]!.ok).toBe(false);
  });

  it('treats every terminal outcome as known', () => {
    for (const outcome of TERMINAL_OUTCOMES) {
      const docs = [doc('x1', SINCE + 1_000, 0.000042, outcome)];
      expect(checkDayConsistency(auditOf(docs), docs).trustworthy).toBe(true);
    }
  });
});

describe('readDayConsistency', () => {
  it('reads a day through the injected reader and reports it trustworthy', async () => {
    const result = await readDayConsistency({
      day: DAY,
      now: new Date(NOON),
      reader: async () => clean,
    });
    expect(result.source).toBe('ledger');
    expect(result.trustworthy).toBe(true);
    expect(result.day).toBe(DAY);
  });

  it('reports an unreadable day as untrustworthy with the cause, not as clean', async () => {
    const result = await readDayConsistency({
      day: DAY,
      now: new Date(NOON),
      reader: async () => {
        throw new Error('ledger offline');
      },
    });
    expect(result.source).toBe('unavailable');
    expect(result.trustworthy).toBe(false);
    expect(result.cause).toContain('ledger offline');
  });

  it('rejects a day that does not exist instead of rolling it over', async () => {
    await expect(readDayConsistency({ day: '2026-02-30' })).rejects.toThrow('invalid day');
  });
});
