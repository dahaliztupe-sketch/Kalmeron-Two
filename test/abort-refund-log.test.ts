import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { refundLogFields } from '../src/lib/chat/refund-log';

/**
 * سطر الردّ يقول ما طُلب من المحفظة، لا «1» في كل مرة.
 *
 * 2026-12-08: كل إيقاف كان يكتب `amount: 1`، حتى دور لا خصم عليه (الزائر) وحتى
 * خطة `unlimited`. سطر ثابت الرقم لا يُدقَّق به، فصار السجل يقول «ردّ» حيث لم
 * يُطلب من المحفظة شيء.
 */
describe('refundLogFields', () => {
  it('reports the recorded breakdown for a real charge', () => {
    const fields = refundLogFields({ daily: 1, monthly: 0, rollover: 0, unlimited: false });
    expect(fields).toMatchObject({
      amount: 1,
      daily: 1,
      monthly: 0,
      rollover: 0,
      unlimited: false,
      nothingToRefund: false,
    });
    expect(fields.cause).toBeUndefined();
  });

  it('adds the parts up rather than assuming one credit', () => {
    const fields = refundLogFields({ daily: 1, monthly: 2, rollover: 3, unlimited: false });
    expect(fields.amount).toBe(6);
  });

  it('says nothing was charged when the record holds zeros', () => {
    const fields = refundLogFields({ daily: 0, monthly: 0, rollover: 0, unlimited: false });
    expect(fields.nothingToRefund).toBe(true);
    expect(fields.amount).toBe(0);
    expect(fields.cause).toBe('nothing_charged');
  });

  it('says nothing is refunded on an unlimited plan', () => {
    const fields = refundLogFields({ daily: 0, monthly: 0, rollover: 0, unlimited: true });
    expect(fields.nothingToRefund).toBe(true);
    expect(fields.cause).toBe('unlimited_plan');
  });

  it('treats a missing or malformed number as zero instead of NaN in the log', () => {
    const fields = refundLogFields({
      daily: undefined as unknown as number,
      monthly: null as unknown as number,
      rollover: 2,
      unlimited: false,
    });
    expect(fields.amount).toBe(2);
    expect(Number.isFinite(fields.amount)).toBe(true);
  });
});

describe('the abort route logs what it asked the wallet for', () => {
  const route = readFileSync('app/api/chat/abort/route.ts', 'utf8');

  it('no longer writes a constant amount', () => {
    expect(route).not.toContain('amount: 1');
  });

  it('logs the recorded breakdown on a real refund', () => {
    expect(route).toContain("msg: 'credits_refunded'");
    expect(route).toContain('...refund');
    expect(route).toContain('const refund = refundLogFields(charged);');
  });

  it('writes a different line, with its cause, when nothing was asked of the wallet', () => {
    expect(route).toContain("msg: 'credits_refund_skipped'");
    expect(route).toContain('if (refund.nothingToRefund)');
  });

  it('still defaults to nothing charged when the record has no breakdown', () => {
    expect(route).toContain('claim.charged ?? { daily: 0, monthly: 0, rollover: 0, unlimited: false }');
  });
});
