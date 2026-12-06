/**
 * Report a client-side failure to our own server so it lands in the hosting
 * runtime logs.
 *
 * The app reported failures with `console.error` only, and nothing collected
 * those: a Firestore client that threw on every call went unnoticed for months
 * (see the `db` Proxy fix). This is the zero-account replacement for a hosted
 * error tracker — no third party, no account, no extra env var. The browser
 * posts to /api/log-error and the route prints the record with console.error,
 * which Vercel keeps in the runtime logs.
 *
 * Reporting must never throw and never block the caller.
 */
export function reportClientError(
  error: unknown,
  source: string,
  extra?: Record<string, unknown>,
): void {
  try {
    const err = error instanceof Error ? error : new Error(String(error));
    const payload = JSON.stringify({
      source,
      message: err.message,
      stack: err.stack,
      url: typeof location !== 'undefined' ? location.href : undefined,
      extra,
    });

    // sendBeacon survives the page unloading, which is exactly when error
    // boundaries fire. Fall back to fetch where it is unavailable or refuses.
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon('/api/log-error', blob)) return;
    }

    void fetch('/api/log-error', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* reporting is best-effort */
  }
}
