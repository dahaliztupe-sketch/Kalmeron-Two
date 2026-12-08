import { describe, it, expect } from 'vitest';
import {
  abortChargeUnknownBody,
  abortErrorBody,
  abortNoRefundBody,
  abortRefundBody,
  type AbortResponseBody,
} from '../src/lib/chat/abort-response';
import type { RefundLogFields } from '../src/lib/chat/refund-log';

/**
 * The body has to separate "a credit came back" from "nothing stood to be
 * refunded".
 *
 * 2026-12-09: `{ refunded: true }` was returned for both, so a client could not
 * tell them apart. `refunded` keeps its old meaning; `refundVerdict` and `moved`
 * are the part that can be trusted about money.
 */

const fields = (over: Partial<RefundLogFields>): RefundLogFields => ({
  requestedAmount: 1,
  amount: 0,
  daily: 0,
  monthly: 0,
  rollover: 0,
  unlimited: false,
  nothingToRefund: true,
  outcome: 'nothing_charged',
  ...over,
});

describe('abortRefundBody', () => {
  it('says one credit came back, with the amount that moved', () => {
    const body = abortRefundBody(
      fields({ outcome: 'moved', amount: 1, daily: 1, nothingToRefund: false }),
    );
    expect(body.refunded).toBe(true);
    expect(body.verdict).toBe('refund');
    expect(body.refundVerdict).toBe('refunded_credit');
    expect(body.moved).toEqual({ daily: 1, monthly: 0, rollover: 0, total: 1 });
    expect(body.note).toBe('refunded 1 credit');
  });

  it('counts the parts rather than saying one', () => {
    const body = abortRefundBody(
      fields({ outcome: 'moved', amount: 6, daily: 1, monthly: 2, rollover: 3, nothingToRefund: false }),
    );
    expect(body.moved).toEqual({ daily: 1, monthly: 2, rollover: 3, total: 6 });
    expect(body.note).toBe('refunded 6 credits');
  });

  it('separates "the record held no charge" from a refund that moved money', () => {
    const body = abortRefundBody(fields({ outcome: 'nothing_charged' }));
    expect(body.refunded).toBe(true);
    expect(body.refundVerdict).toBe('nothing_to_refund');
    expect(body.moved.total).toBe(0);
    expect(body.note).toBe('nothing to refund: the turn recorded no charge');
  });

  it('names a plan that does not count credits', () => {
    const body = abortRefundBody(fields({ outcome: 'unlimited', unlimited: true }));
    expect(body.refundVerdict).toBe('unlimited_plan');
    expect(body.moved.total).toBe(0);
  });

  it('names a missing wallet as the anomaly it is, not as a zero refund', () => {
    const body = abortRefundBody(fields({ outcome: 'wallet_missing', anomaly: 'wallet_missing' }));
    expect(body.refundVerdict).toBe('wallet_missing');
    expect(body.moved.total).toBe(0);
    expect(body.note).toContain('missing');
  });
});

describe('the answers that do not refund', () => {
  it('explains a stop that arrived too late', () => {
    const body = abortNoRefundBody('too_late');
    expect(body).toMatchObject({ refunded: false, refundVerdict: 'no_refund', verdict: 'too_late' });
    expect(body.moved.total).toBe(0);
    expect(body.note).toContain('already been delivered');
  });

  it('explains a second press on the same turn', () => {
    expect(abortNoRefundBody('already_settled').note).toContain('already settled');
  });

  it('does not claim anything when the charge was never recorded', () => {
    const body = abortChargeUnknownBody();
    expect(body).toMatchObject({ refunded: false, refundVerdict: 'charge_unknown' });
    expect(body.moved.total).toBe(0);
    expect(body.note).toContain('cannot say');
  });

  it('says the refund failed and the record was put back', () => {
    const body = abortErrorBody();
    expect(body).toMatchObject({ refunded: false, refundVerdict: 'error', verdict: 'error' });
    expect(body.note).toContain('did not complete');
  });
});

describe('the contract the body has to keep', () => {
  const all: AbortResponseBody[] = [
    abortRefundBody(fields({ outcome: 'moved', amount: 1, daily: 1, nothingToRefund: false })),
    abortRefundBody(fields({ outcome: 'nothing_charged' })),
    abortRefundBody(fields({ outcome: 'unlimited', unlimited: true })),
    abortRefundBody(fields({ outcome: 'wallet_missing' })),
    abortNoRefundBody('too_late'),
    abortNoRefundBody('not_found'),
    abortChargeUnknownBody(),
    abortErrorBody(),
  ];

  it('never shows a moved amount unless the wallet moved', () => {
    for (const body of all) {
      if (body.refundVerdict !== 'refunded_credit') expect(body.moved.total).toBe(0);
    }
  });

  it('always carries a sentence and a case', () => {
    for (const body of all) {
      expect(body.note.length).toBeGreaterThan(0);
      expect(body.refundVerdict.length).toBeGreaterThan(0);
    }
  });

  it('keeps `refunded` true only on the refund path, as it was before', () => {
    const refundPath = all.filter((b) => b.refunded);
    expect(refundPath.map((b) => b.refundVerdict).sort()).toEqual([
      'nothing_to_refund',
      'refunded_credit',
      'unlimited_plan',
      'wallet_missing',
    ]);
  });
});
