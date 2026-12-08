import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { refundLogFields } from '../src/lib/chat/refund-log';
import type { RefundResult } from '../src/lib/billing/credit-manager';

/**
 * سطر الردّ يوصف ما تحرّك في المحفظة، لا «1» في كل مرة، ولا صمتاً حين لا محفظة.
 *
 * 2026-12-08: كل إيقاف كان يكتب `amount: 1`، حتى دور لا خصم عليه وحتى خطة
 * `unlimited`. ثم صارت `refundCredits` تُرجع ما تحرّك فعلاً، وبقي أن يُقال
 * الخلل باسمه: محفظة يجب أن توجد ولم توجد.
 */

const moved = (daily: number, monthly = 0, rollover = 0, plan?: string): RefundResult => ({
  outcome: 'moved',
  moved: { daily, monthly, rollover, amount: daily + monthly + rollover },
  ...(plan ? { plan } : {}),
});

describe('refundLogFields', () => {
  it('reports what moved and what was requested', () => {
    const fields = refundLogFields(
      { daily: 1, monthly: 0, rollover: 0, unlimited: false },
      moved(1, 0, 0, 'starter'),
    );
    expect(fields).toMatchObject({
      requestedAmount: 1,
      amount: 1,
      daily: 1,
      nothingToRefund: false,
      outcome: 'moved',
      plan: 'starter',
    });
    expect(fields.anomaly).toBeUndefined();
    expect(fields.cause).toBeUndefined();
  });

  it('adds the parts up rather than assuming one credit', () => {
    const fields = refundLogFields(
      { daily: 1, monthly: 2, rollover: 3, unlimited: false },
      moved(1, 2, 3),
    );
    expect(fields.requestedAmount).toBe(6);
    expect(fields.amount).toBe(6);
  });

  it('says nothing was charged when the record holds zeros', () => {
    const fields = refundLogFields(
      { daily: 0, monthly: 0, rollover: 0, unlimited: false },
      { outcome: 'nothing_charged', moved: { daily: 0, monthly: 0, rollover: 0, amount: 0 } },
    );
    expect(fields.nothingToRefund).toBe(true);
    expect(fields.amount).toBe(0);
    expect(fields.cause).toBe('nothing_charged');
  });

  it('says nothing is refunded on an unlimited plan', () => {
    const fields = refundLogFields(
      { daily: 0, monthly: 0, rollover: 0, unlimited: true },
      { outcome: 'unlimited', moved: { daily: 0, monthly: 0, rollover: 0, amount: 0 } },
    );
    expect(fields.nothingToRefund).toBe(true);
    expect(fields.cause).toBe('unlimited_plan');
  });

  it('names a missing wallet as its own anomaly, not as a zero refund', () => {
    const fields = refundLogFields(
      { daily: 1, monthly: 0, rollover: 0, unlimited: false },
      { outcome: 'wallet_missing', moved: { daily: 0, monthly: 0, rollover: 0, amount: 0 } },
    );
    expect(fields.anomaly).toBe('wallet_missing');
    expect(fields.amount).toBe(0);
    expect(fields.requestedAmount).toBe(1);
    expect(fields.plan).toBeUndefined();
    expect(fields.cause).toBeUndefined();
  });

  it('treats a missing or malformed number as zero instead of NaN in the log', () => {
    const fields = refundLogFields(
      {
        daily: undefined as unknown as number,
        monthly: null as unknown as number,
        rollover: 2,
        unlimited: false,
      },
      moved(2),
    );
    expect(fields.requestedAmount).toBe(2);
    expect(Number.isFinite(fields.amount)).toBe(true);
  });
});

describe('every refund path logs what moved, and names a missing wallet', () => {
  const abort = readFileSync('app/api/chat/abort/route.ts', 'utf8');
  const stream = readFileSync('app/api/chat/stream/route.ts', 'utf8');
  const chat = readFileSync('app/api/chat/route.ts', 'utf8');
  const council = readFileSync('app/api/council/route.ts', 'utf8');
  const sweeper = readFileSync('src/lib/chat/turn-sweeper.ts', 'utf8');

  it('no longer writes a constant amount', () => {
    for (const file of [abort, stream, chat, council, sweeper]) {
      expect(file).not.toContain('amount: 1');
    }
  });

  it('passes the result of refundCredits into the one helper', () => {
    expect(abort).toContain('refundLogFields(charged, refundResult)');
    expect(stream).toContain('refundLogFields(charge.charged, refundResult)');
    expect(chat).toContain('refundLogFields(charged, refundResult)');
    expect(council).toContain('refundLogFields(councilCharge.charged, refundResult)');
    expect(sweeper).toContain('refundLogFields(charged, refundResult)');
  });

  it('gives a missing wallet its own error line everywhere it can happen', () => {
    expect(abort).toContain("msg: 'credits_refund_wallet_missing'");
    expect(stream).toContain("msg: 'stream_credits_refund_wallet_missing'");
    expect(chat).toContain("msg: 'credits_refund_wallet_missing'");
    expect(council).toContain("msg: 'council_credits_refund_wallet_missing'");
    expect(sweeper).toContain("msg: 'credits_refund_wallet_missing'");
  });

  it('writes the anomaly onto the turn ledger so the consistency check can see it', () => {
    expect(abort).toContain("refundAnomaly: refund.anomaly");
    expect(stream).toContain("...(refundAnomaly ? { refundAnomaly } : {})");
    expect(sweeper).toContain("...(refundAnomaly ? { refundAnomaly } : {})");
  });

  it('still defaults to nothing charged when the record has no breakdown', () => {
    expect(abort).toContain('claim.charged ?? { daily: 0, monthly: 0, rollover: 0, unlimited: false }');
  });
});
