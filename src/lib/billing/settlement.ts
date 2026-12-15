/**
 * One provisional charge, settled exactly once.
 *
 * A chat request charges credits up front and keeps the charge only if the
 * turn reaches a terminal success. Every other ending - model error, server
 * deadline, visitor abort, or a stream that simply stops without finishing -
 * refunds it. This keeps that rule in one place and makes "settled once"
 * testable without a route handler.
 *
 * Two rules that used to be broken here and cost real credits:
 *  - The settlement is marked settled only AFTER the refund write succeeds.
 *    Marking it first meant one failed write blocked every later attempt,
 *    including the `finally` path that exists to catch it.
 *  - A failed write is retried once. If both attempts fail the settlement
 *    stays unsettled and `onFailure` reports it with enough detail to
 *    reconcile by hand, because a silent loss is what got us here.
 */
export type SettlementOutcome = 'open' | 'kept' | 'refunded';

export interface Settlement {
  isSettled(): boolean;
  /** What happened to the charge: still open, kept for a delivered answer, or refunded. */
  outcome(): SettlementOutcome;
  /** Keep the charge. The answer was delivered. */
  keep(): void;
  /** Refund the charge once. Returns true when this call did the refund. */
  refund(reason: string): Promise<boolean>;
}

export interface SettlementOptions {
  /** Total write attempts per refund call (default 2: the write and one retry). */
  attempts?: number;
  /** Called when every attempt failed. The settlement is left unsettled. */
  onFailure?: (reason: string, error: Error) => void;
}

export function createSettlement(
  refundCharge: (reason: string) => Promise<void>,
  options: SettlementOptions = {},
): Settlement {
  let state: SettlementOutcome = 'open';
  let inFlight: Promise<boolean> | null = null;
  const settled = () => state !== 'open';
  const attempts = Math.max(1, options.attempts ?? 2);

  return {
    isSettled: settled,
    outcome: () => state,
    keep: () => {
      // A delivered answer does not undo money that already moved. Once the
      // charge is settled, or a refund write is on its way, calling keep() here
      // would record the opposite of what the wallet did.
      if (settled() || inFlight) return;
      state = 'kept';
    },
    refund: async (reason: string) => {
      if (settled()) return false;
      // A second concurrent caller (deadline + finally) waits for the first
      // write instead of racing it. If that write never landed the charge is
      // still open, so this caller tries rather than reporting a refund that
      // did not happen.
      if (inFlight) {
        await inFlight.catch(() => false);
        if (settled()) return false;
      }

      const mine = (async () => {
        let lastError: Error | undefined;
        for (let attempt = 0; attempt < attempts; attempt += 1) {
          // A delivery that lands between attempts wins: the charge stays.
          if (settled()) return false;
          try {
            await refundCharge(reason);
            state = 'refunded';
            return true;
          } catch (e) {
            lastError = e instanceof Error ? e : new Error(String(e));
          }
        }
        options.onFailure?.(reason, lastError ?? new Error('refund_failed'));
        return false;
      })();
      inFlight = mine;

      try {
        return await mine;
      } finally {
        // Only clear the marker this caller set: a later caller may already own it.
        if (inFlight === mine) inFlight = null;
      }
    },
  };
}
