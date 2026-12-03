import { describe, it, expect } from "vitest";
import { staleTokenIndexes } from "@/src/lib/notifications/push";

/**
 * A dead device token should be deactivated; a healthy one must survive a
 * temporary provider failure. Getting this backwards silently unsubscribes
 * working devices, so the rule is a pure function with its own test.
 */
describe("stale push tokens", () => {
  it("deactivates tokens the provider says are gone", () => {
    expect(
      staleTokenIndexes([
        "messaging/registration-token-not-registered",
        "messaging/invalid-registration-token",
        undefined,
      ]),
    ).toEqual([0, 1]);
  });

  it("keeps tokens that failed for temporary reasons", () => {
    expect(
      staleTokenIndexes([
        "messaging/server-unavailable",
        "messaging/quota-exceeded",
        "messaging/internal-error",
      ]),
    ).toEqual([]);
  });

  it("ignores successful sends", () => {
    expect(staleTokenIndexes([undefined, undefined])).toEqual([]);
  });
});
