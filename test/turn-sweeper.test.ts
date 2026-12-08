import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { sweepBranch, STALE_TURN_TIMEOUT_MINUTES, needsLedgerReconcile, shouldCloseOrphanTurn } from '@/src/lib/chat/turn-sweeper';

/**
 * المغسلة تُغلق أدواراً بقي `open`، وقاعدتها هي قاعدة زر الإيقاف لا قاعدة
 * ثانية. هذان الاختباران يثبتان الحدّ الفاصل، وأن المهلة لا تقصّ دوراً حيّاً،
 * وأن الملف لا يستطيع أن يزيد خصماً.
 */
describe('sweepBranch', () => {
  it('refunds up to the stop-button line and keeps above it', () => {
    expect(sweepBranch(0)).toBe('refunded');
    expect(sweepBranch(200)).toBe('refunded');
    expect(sweepBranch(201)).toBe('kept');
    expect(sweepBranch(5000)).toBe('kept');
  });
});

describe('STALE_TURN_TIMEOUT_MINUTES', () => {
  it('is far longer than the platform ceiling on a chat invocation', () => {
    // كلا مساري الدردشة يعلنان maxDuration = 60، وأبطأ دور مُشاهَد 8.4 ثانية.
    const ceilingMinutes = 60 / 60;
    expect(STALE_TURN_TIMEOUT_MINUTES).toBeGreaterThanOrEqual(ceilingMinutes * 10);
    expect(STALE_TURN_TIMEOUT_MINUTES).toBe(15);
  });
});

describe('turn-sweeper source', () => {
  const source = fs.readFileSync('src/lib/chat/turn-sweeper.ts', 'utf8');

  it('can only refund or keep, never charge', () => {
    expect(source).toContain('refundCredits');
    expect(source).not.toMatch(/chargeCredits|deduct|debit|consumeCredits/);
  });

  it('uses the stop button constant instead of a second number', () => {
    expect(source).toContain('ABORT_REFUND_MAX_DELIVERED_CHARS');
    expect(source).not.toMatch(/delivered\s*<=?\s*200/);
  });

  it('logs the branch, the delivered count and the age', () => {
    expect(source).toMatch(/msg: 'chat_turn_swept'/);
    expect(source).toMatch(/deliveredChars/);
    expect(source).toMatch(/ageMs/);
  });

  it('settles the ledger through the one shared mirror', () => {
    expect(source).toContain('mirrorTurnCostOutcome');
    // القراءة مسموحة (التسوية تقرأ السجل)، والكتابة المباشرة لا: المرآة واحدة.
    expect(source).not.toMatch(/collection\('turn_costs'\)\s*\.doc\([^)]*\)\s*\.set\(/);
  });
});

/**
 * الفجوة التي أثبتها الإنتاج 2026-12-08: زر الإيقاف يُغلق `chat_turns` من طلب
 * منفصل ولا يمسّ `turn_costs`، فيبقى الناتج `open` ويُعدّ الدور في تدقيق اليوم
 * مهجوراً إلى الأبد. هذه الاختبارات تثبت شرط التسوية وحده: مغلق ومخالف فقط.
 */
describe('needsLedgerReconcile', () => {
  it('reconciles a closed turn whose ledger is still open', () => {
    expect(needsLedgerReconcile('refunded', 'open')).toBe(true);
    expect(needsLedgerReconcile('kept', 'open')).toBe(true);
    expect(needsLedgerReconcile('kept', undefined)).toBe(true);
  });

  it('leaves a ledger that already agrees alone', () => {
    expect(needsLedgerReconcile('refunded', 'refunded')).toBe(false);
    expect(needsLedgerReconcile('kept', 'kept')).toBe(false);
  });

  it('never touches a turn that is not closed', () => {
    expect(needsLedgerReconcile('open', 'open')).toBe(false);
    expect(needsLedgerReconcile('open', undefined)).toBe(false);
  });
});

/**
 * صفّ تكلفة بلا وثيقة دور: الخصم وقع ولا شيء يعرف عنه. يُغلق `kept` بعد المهلة
 * بلا حركة مال، وبسطر سجل يقول إن الوثيقة كانت وحيدة.
 */
describe('shouldCloseOrphanTurn', () => {
  const base = {
    hasChatTurn: false,
    outcome: 'open',
    startedAtMs: 0,
    nowMs: 16 * 60_000,
    timeoutMinutes: 15,
  };

  it('closes an aged open ledger row that has no turn record', () => {
    expect(shouldCloseOrphanTurn(base)).toBe(true);
  });

  it('never touches a row whose turn record exists', () => {
    expect(shouldCloseOrphanTurn({ ...base, hasChatTurn: true })).toBe(false);
  });

  it('never touches a row that is already settled', () => {
    expect(shouldCloseOrphanTurn({ ...base, outcome: 'kept' })).toBe(false);
    expect(shouldCloseOrphanTurn({ ...base, outcome: 'refunded' })).toBe(false);
  });

  it('leaves a young row alone', () => {
    expect(shouldCloseOrphanTurn({ ...base, nowMs: 60_000 })).toBe(false);
  });

  it('skips a row it cannot age', () => {
    expect(shouldCloseOrphanTurn({ ...base, startedAtMs: Number.NaN })).toBe(false);
  });
});

describe('orphan close', () => {
  const source = fs.readFileSync('src/lib/chat/turn-sweeper.ts', 'utf8');

  it('logs its own line saying the turn record was missing', () => {
    expect(source).toContain("msg: 'chat_turn_orphan_closed'");
    expect(source).toContain("reason: 'no_chat_turns_record'");
  });

  it('moves no money', () => {
    const orphanBlock = source.slice(source.indexOf('sweepOrphanLedgerTurns'));
    expect(orphanBlock).not.toMatch(/refundCredits|chargeCredits/);
  });
});

describe('abort route', () => {
  const route = fs.readFileSync('app/api/chat/abort/route.ts', 'utf8');

  it('settles the cost ledger after the wallet refund', () => {
    expect(route).toContain('mirrorTurnCostOutcome');
    expect(route).toMatch(/mirrorTurnCostOutcome\(turnId, 'refunded'/);
  });

  it('does not let a failed mirror undo the refund', () => {
    // المرآة في try/catch منفصل بعد الردّ: فشلها يُسجَّل ولا يقلب الحكم.
    expect(route).toMatch(/turn_cost_mirror_failed/);
  });
});
