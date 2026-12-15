/**
 * How long a council answer is allowed to take, in one place.
 *
 * Four numbers have to agree, and before this file two of them did not: the
 * browser gave up after 30 seconds while the server granted one model call 25
 * seconds and the whole council 45. A council still working at second 30 was
 * cut off by the tab, the visitor read «انتهت مهلة الاستجابة (30 ثانية)» over a
 * charge already taken, and the answer arriving at second 33 had nowhere to go.
 *
 * The order is the contract, and `test/council-deadline.test.ts` pins it:
 *
 *   attempt (25s) < call budget (45s) < browser (55s) < route ceiling (60s)
 *
 * so the server settles the charge before either the browser or the platform
 * ends the request.
 */

/** One model call inside a council, before the gateway's fallback attempt. */
export const COUNCIL_ATTEMPT_TIMEOUT_MS = 25_000;

/** Every attempt of one council call: the first, and the lighter model after it. */
export const COUNCIL_CALL_BUDGET_MS = 45_000;

/**
 * How long the browser waits for a council stream. Above the call budget so a
 * working council is never aborted by the tab; below the route ceiling so the
 * server's own settlement, not the platform, is what ends the request.
 */
export const COUNCIL_CLIENT_TIMEOUT_MS = 55_000;

/** The function ceiling for `/api/council/stream`, in seconds. */
export const COUNCIL_ROUTE_MAX_DURATION_S = 60;

/** The same ceiling in milliseconds, for the checks that reason in one unit. */
export const COUNCIL_ROUTE_MAX_DURATION_MS = COUNCIL_ROUTE_MAX_DURATION_S * 1000;
