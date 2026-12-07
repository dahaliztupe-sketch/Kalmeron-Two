/**
 * One place that decides what a stopped turn costs.
 *
 * Why this exists: the rule (refund a stop that landed before anything
 * readable, keep the charge after it) lived inside the stream's `cancel()`
 * callback. In production that callback never ran: the answer is emitted as a
 * single delta after the graph finishes, so a visitor who pressed stop mid
 * generation was charged and no `chat_aborted` line was ever written. A test
 * that asserts the code text exists passed the whole time.
 *
 * So the decision moved out of the callback into this function, it takes the
 * trigger as an argument, and it is called from both signals that can mean
 * "the visitor stopped": the stream's own cancel, and the request's abort
 * signal. Whichever arrives first settles the turn; the other is a logged
 * duplicate, not a second refund.
 */
export type AbortVia = 'stream_cancel' | 'request_signal';

export interface AbortSettlementDeps {
  /** Characters of answer text actually handed to the client so far. */
  deliveredChars: () => number;
  /** A stop at or below this many delivered characters is refunded. */
  maxRefundableChars: number;
  settleRefund: (reason: string) => Promise<boolean>;
  settleKeep: () => void;
  log: (line: Record<string, unknown>) => void;
  /** Runs once, before the decision: clear the server deadline, etc. */
  cleanup?: () => void;
}

export interface AbortResult {
  refunded: boolean;
  /** True when an earlier signal already settled this turn. */
  duplicate: boolean;
}

export function createAbortHandler(deps: AbortSettlementDeps) {
  let handled = false;

  return async function handleAbort(via: AbortVia): Promise<AbortResult> {
    if (handled) return { refunded: false, duplicate: true };
    handled = true;

    try {
      deps.cleanup?.();
    } catch {
      /* cleanup must never block the settlement */
    }

    const deliveredChars = deps.deliveredChars();
    const refundable = deliveredChars <= deps.maxRefundableChars;

    // The count is the point: it turns "what does a stop cost us" from an
    // opinion into a number in the runtime log, and it names which signal
    // actually fired so a dead path cannot look alive again.
    deps.log({
      msg: 'chat_aborted',
      via,
      deliveredChars,
      refundable,
      maxRefundableChars: deps.maxRefundableChars,
    });

    if (!refundable) {
      deps.settleKeep();
      return { refunded: false, duplicate: false };
    }

    const refunded = await deps.settleRefund('client_abort');
    return { refunded, duplicate: false };
  };
}
