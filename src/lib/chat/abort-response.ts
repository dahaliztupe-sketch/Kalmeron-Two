/**
 * What the stop button's answer says back.
 *
 * The gap it closes (2026-12-09): the body was `{ refunded, verdict }`, and
 * `refunded: true` came back whenever the claim allowed a refund - including the
 * two cases where the wallet did not move at all: a turn that recorded no
 * charge, and a plan that does not count credits. A client reading that body
 * could not tell "one credit came back" from "nothing stood to be refunded",
 * which is the same class of false claim the log line used to make before
 * `refundLogFields`.
 *
 * `refunded` keeps its old meaning and its old values, so anything already
 * reading it changes nothing. The new fields carry what actually moved (taken
 * from the wallet's own return value, never from the request) and one sentence
 * that names the case.
 *
 * This file describes; it does not decide who is refunded or how much.
 */
import type { AbortVerdict } from './turn-registry';
import type { RefundLogFields } from './refund-log';

export type AbortRefundVerdict =
  /** The wallet moved: credits went back. */
  | 'refunded_credit'
  /** The record held a zero charge, so there was nothing to give back. */
  | 'nothing_to_refund'
  /** The plan does not count credits, so a refund would be meaningless. */
  | 'unlimited_plan'
  /** The charge should have had a wallet and there was none: an anomaly. */
  | 'wallet_missing'
  /** The claim did not allow a refund: too late, already settled, or not this user's turn. */
  | 'no_refund'
  /** The turn's charge was never recorded, so nothing is claimed either way. */
  | 'charge_unknown'
  /** The refund threw; the claim was released so the turn can be settled again. */
  | 'error';

export interface AbortMoved {
  daily: number;
  monthly: number;
  rollover: number;
  total: number;
}

export interface AbortResponseBody {
  /** Unchanged from before 2026-12-09: the claim allowed a refund. Not "a credit came back". */
  refunded: boolean;
  verdict: AbortVerdict;
  /** Which case actually happened. */
  refundVerdict: AbortRefundVerdict;
  /** What moved in the wallet. Zeros unless `refundVerdict` is `refunded_credit`. */
  moved: AbortMoved;
  /** One sentence, safe to show: it says what happened, not what was asked for. */
  note: string;
}

const NONE: AbortMoved = { daily: 0, monthly: 0, rollover: 0, total: 0 };

const NO_REFUND_NOTES: Partial<Record<AbortVerdict, string>> = {
  too_late: 'no refund: the answer had already been delivered',
  already_settled: 'no refund: this turn was already settled',
  not_found: 'no refund: there is no record of this turn',
  foreign: 'no refund: that turn belongs to another account',
};

export function abortNoRefundBody(verdict: AbortVerdict): AbortResponseBody {
  return {
    refunded: false,
    verdict,
    refundVerdict: 'no_refund',
    moved: NONE,
    note: NO_REFUND_NOTES[verdict] ?? 'no refund',
  };
}

export function abortChargeUnknownBody(): AbortResponseBody {
  return {
    refunded: false,
    verdict: 'charge_unknown',
    refundVerdict: 'charge_unknown',
    moved: NONE,
    note: "cannot say: this turn's charge was not recorded, so nothing was refunded and nothing is claimed about it",
  };
}

export function abortErrorBody(): AbortResponseBody {
  return {
    refunded: false,
    verdict: 'error',
    refundVerdict: 'error',
    moved: NONE,
    note: 'the refund did not complete; the turn record was put back so it can be settled again',
  };
}

export function abortRefundBody(refund: RefundLogFields): AbortResponseBody {
  const moved: AbortMoved = {
    daily: refund.daily,
    monthly: refund.monthly,
    rollover: refund.rollover,
    total: refund.amount,
  };
  const refundVerdict: AbortRefundVerdict =
    refund.outcome === 'moved'
      ? 'refunded_credit'
      : refund.outcome === 'unlimited'
        ? 'unlimited_plan'
        : refund.outcome === 'wallet_missing'
          ? 'wallet_missing'
          : 'nothing_to_refund';
  return {
    refunded: true,
    verdict: 'refund',
    refundVerdict,
    moved,
    note: refundNote(refundVerdict, moved.total),
  };
}

function refundNote(verdict: AbortRefundVerdict, total: number): string {
  switch (verdict) {
    case 'refunded_credit':
      return total === 1 ? 'refunded 1 credit' : `refunded ${total} credits`;
    case 'unlimited_plan':
      return 'nothing to refund: this plan does not count credits';
    case 'wallet_missing':
      return 'nothing moved: the wallet that should hold this charge was missing';
    default:
      return 'nothing to refund: the turn recorded no charge';
  }
}
