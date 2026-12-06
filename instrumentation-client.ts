/**
 * Client-side Sentry entry point.
 *
 * `sentry.client.config.ts` is only bundled when `next.config.ts` is wrapped in
 * `withSentryConfig`, which it is not. So nothing ever initialized Sentry in
 * the browser: client exceptions were never reported and
 * `NEXT_PUBLIC_SENTRY_DSN` was never read on the client, no matter what the
 * hosting env holds.
 *
 * Next.js runs `instrumentation-client.ts` before hydration, which is the
 * client entry point @sentry/nextjs 11 documents for exactly this case. The
 * init itself stays in `sentry.client.config.ts` so the options live in one
 * place.
 *
 * Revert: delete this file. The client goes back to reporting nothing.
 */
import './sentry.client.config';
