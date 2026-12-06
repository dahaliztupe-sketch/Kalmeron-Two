/**
 * One provisional charge, settled exactly once.
 *
 * A chat request charges credits up front and keeps the charge only if the
 * turn reaches a terminal success. Every other ending - model error, server
 * deadline, visitor abort, or a stream that simply stops without finishing -
 * refunds it. This keeps that rule in one place and makes "settled once"
 * testable without a route handler.
 */
export interface Settlement {
  isSettled(): boolean;
  /** Keep the charge. The answer was delivered. */
  keep(): void;
  /** Refund the charge once. Returns true when this call did the refund. */
  refund(reason: string): Promise<boolean>;
}

export function createSettlement(refundCharge: (reason: string) => Promise<void>): Settlement {
  let settled = false;
  return {
    isSettled: () => settled,
    keep: () => {
      settled = true;
    },
    refund: async (reason: string) => {
      if (settled) return false;
      settled = true;
      await refundCharge(reason);
      return true;
    },
  };
}
