import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { sweepBranch, STALE_TURN_TIMEOUT_MINUTES } from '@/src/lib/chat/turn-sweeper';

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
});
