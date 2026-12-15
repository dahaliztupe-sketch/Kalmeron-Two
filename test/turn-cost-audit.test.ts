import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  auditDay,
  dayWindowUtc,
  todayUtc,
  readDayAudit,
  AUDIT_DOC_LIMIT,
} from '../src/lib/llm/turn-cost-audit';

/**
 * تدقيق يوم من سجل التكلفة: مجاميع صحيحة، وصفر تسريب هوية.
 *
 * الملف موجود ليُقارَن رقم السجل بسطور `llm_call`، فلا قيمة له إن كان يسرّب
 * صاحب الوثيقة أو يخمّن رقماً لم يُقَس.
 */

const DAY = '2026-12-08';
const SINCE = Date.parse(`${DAY}T00:00:00.000Z`);

function doc(settledAtMs: number, costUsd: number, extra: Record<string, unknown> = {}) {
  return { settledAt: new Date(settledAtMs).toISOString(), costUsd, ...extra };
}

describe('auditDay', () => {
  it('counts turns inside the UTC day only', () => {
    const audit = auditDay(
      [
        doc(SINCE - 1, 9), // previous day
        doc(SINCE, 0.000042, { mode: 'stream', outcome: 'kept' }),
        doc(SINCE + 86_400_000 - 1, 0.5, { mode: 'chat', outcome: 'kept' }),
        doc(SINCE + 86_400_000, 7), // next day
      ],
      { day: DAY, sinceMs: SINCE, untilMs: SINCE + 86_400_000 },
    );
    expect(audit.source).toBe('ledger');
    expect(audit.turns).toBe(2);
    expect(audit.costUsd).toBe(0.500042);
  });

  it('splits by mode and by outcome, costliest first', () => {
    const audit = auditDay(
      [
        doc(SINCE + 1_000, 0.000042, { mode: 'stream', outcome: 'kept' }),
        doc(SINCE + 2_000, 0.25, { mode: 'chat', outcome: 'kept' }),
        doc(SINCE + 3_000, 0.1, { mode: 'chat', outcome: 'refunded' }),
      ],
      { day: DAY, sinceMs: SINCE, untilMs: SINCE + 86_400_000 },
    );
    expect(audit.byMode.map((r) => r.key)).toEqual(['chat', 'stream']);
    expect(audit.byMode[0]).toEqual({ key: 'chat', turns: 2, costUsd: 0.35 });
    expect(audit.byMode[1]).toEqual({ key: 'stream', turns: 1, costUsd: 0.000042 });
    expect(audit.byOutcome.map((r) => r.key).sort()).toEqual(['kept', 'refunded']);
  });

  it('counts a document with no settle date as open, not as today', () => {
    const audit = auditDay(
      [{ costUsd: 0, mode: 'stream', outcome: 'open' }, doc(SINCE + 5, 0.01, { outcome: 'kept' })],
      { day: DAY, sinceMs: SINCE, untilMs: SINCE + 86_400_000 },
    );
    expect(audit.turns).toBe(1);
    expect(audit.openTurns).toBe(1);
  });

  it('counts a snapshot that was written but never settled as open, and still as a turn', () => {
    const audit = auditDay(
      [
        // لقطة المسار: كُتبت في بداية الدور، فلها settledAt وناتجها open.
        doc(SINCE + 1_000, 0, { mode: 'plain', outcome: 'open' }),
        doc(SINCE + 2_000, 0.01, { mode: 'stream', outcome: 'kept' }),
      ],
      { day: DAY, sinceMs: SINCE, untilMs: SINCE + 86_400_000 },
    );
    expect(audit.turns).toBe(2);
    expect(audit.openTurns).toBe(1);
    expect(audit.byOutcome.find((r) => r.key === 'open')?.turns).toBe(1);
  });

  it('reports unpriced lines and truncation instead of hiding them', () => {
    const audit = auditDay([doc(SINCE + 1, 0, { unpricedLines: 2, outcome: 'kept' })], {
      day: DAY,
      sinceMs: SINCE,
      untilMs: SINCE + 86_400_000,
      truncated: true,
    });
    expect(audit.unpricedLines).toBe(2);
    expect(audit.truncated).toBe(true);
  });

  it('never carries a user id or an email, even when the document has one', () => {
    const withIdentity = {
      ...doc(SINCE + 1, 0.02, { mode: 'chat', outcome: 'kept' }),
      userId: 'uid-secret-123',
      email: 'someone@example.com',
    };
    const audit = auditDay(
      [withIdentity] as unknown as Parameters<typeof auditDay>[0],
      { day: DAY, sinceMs: SINCE, untilMs: SINCE + 86_400_000 },
    );
    const text = JSON.stringify(audit);
    expect(text).not.toContain('uid-secret-123');
    expect(text).not.toContain('someone@example.com');
    expect(text).not.toContain('userId');
  });

  it('rounds the total to the same precision the documents use', () => {
    const audit = auditDay(
      [doc(SINCE + 1, 0.1, { outcome: 'kept' }), doc(SINCE + 2, 0.2, { outcome: 'kept' })],
      { day: DAY, sinceMs: SINCE, untilMs: SINCE + 86_400_000 },
    );
    expect(audit.costUsd).toBe(0.3);
  });
});

describe('dayWindowUtc', () => {
  it('accepts a real day and returns its UTC bounds', () => {
    expect(dayWindowUtc(DAY)).toEqual({ sinceMs: SINCE, untilMs: SINCE + 86_400_000 });
  });

  it('rejects a malformed or impossible day instead of rolling it over', () => {
    expect(dayWindowUtc('2026-12-8')).toBeNull();
    expect(dayWindowUtc('yesterday')).toBeNull();
    expect(dayWindowUtc('2026-02-30')).toBeNull();
  });

  it('todayUtc reads the UTC day, not the local one', () => {
    expect(todayUtc(new Date('2026-12-08T23:30:00.000Z'))).toBe('2026-12-08');
    expect(todayUtc(new Date('2026-12-08T00:30:00.000Z'))).toBe('2026-12-08');
  });
});

describe('readDayAudit', () => {
  it('asks the reader for the exact UTC window and marks a full page truncated', async () => {
    let asked: { since: string; until: string; limit: number } | null = null;
    const audit = await readDayAudit({
      day: DAY,
      limit: 2,
      reader: async (since, until, limit) => {
        asked = { since, until, limit };
        return [doc(SINCE + 1, 0.01), doc(SINCE + 2, 0.01)];
      },
    });
    expect(asked).toEqual({
      since: `${DAY}T00:00:00.000Z`,
      until: '2026-12-09T00:00:00.000Z',
      limit: 2,
    });
    expect(audit.turns).toBe(2);
    expect(audit.truncated).toBe(true);
  });

  it('says the ledger was unavailable instead of returning a made-up zero', async () => {
    const audit = await readDayAudit({
      day: DAY,
      reader: async () => {
        throw new Error('index missing');
      },
    });
    expect(audit.source).toBe('unavailable');
    expect(audit.turns).toBe(0);
    expect(audit.cause).toContain('index missing');
  });

  it('refuses an invalid day rather than auditing another one', async () => {
    await expect(readDayAudit({ day: '2026-02-30' })).rejects.toThrow(/invalid day/);
  });
});

describe('the cron route stays behind the cron secret and leaks nothing', () => {
  const route = readFileSync('app/api/cron/turn-cost-day/route.ts', 'utf8');

  it('requires the cron secret and offers no browser-reachable auth', () => {
    expect(route).toContain('process.env.CRON_SECRET');
    expect(route).toContain('cronAuthorized(req, cronSecret)');
    expect(route).not.toContain('requirePlatformAdmin');
    expect(route).not.toContain('getIdToken');
  });

  it('names no user identity in the response or the log line', () => {
    expect(route).not.toContain('userId');
    expect(route).not.toContain('email');
    expect(route).not.toContain('uid');
  });

  it('is not added to the cron schedule in vercel.json', () => {
    const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
      crons?: { path: string }[];
    };
    const paths = (vercel.crons ?? []).map((c) => c.path);
    expect(paths).not.toContain('/api/cron/turn-cost-day');
  });

  it('caps the read at the documented limit', () => {
    expect(AUDIT_DOC_LIMIT).toBe(20000);
    const lib = readFileSync('src/lib/llm/turn-cost-audit.ts', 'utf8');
    expect(lib).toContain('Math.min(opts.limit ?? AUDIT_DOC_LIMIT, AUDIT_DOC_LIMIT)');
  });
});
