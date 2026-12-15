import { timingSafeEqual } from 'node:crypto';

/**
 * One answer to "is this cron call allowed to run?", for every scheduled route.
 *
 * The check was written out twenty times: eight routes had their own local
 * `authorized()` and twelve compared the header inline. All of them failed
 * closed on a missing `CRON_SECRET`, but only the eight accepted the
 * `x-cron-secret` header a Replit scheduled deploy sends, so the same job
 * answered 401 there and 200 here. This module is the single implementation.
 *
 * The comparison is constant-time. A bearer secret compared with `!==` leaks
 * its length and the position of the first wrong byte through response timing;
 * `timingSafeEqual` removes that. Lengths still differ visibly, which is why
 * the length check comes first and returns false.
 */
export interface CronRequest {
  headers: { get(name: string): string | null };
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/**
 * True when the request carries the cron secret, either as
 * `Authorization: Bearer <secret>` (Vercel Cron) or as `x-cron-secret`
 * (Replit scheduled deploys). An empty or missing secret authorizes nothing:
 * the route is expected to answer 503 in that case, and this returns false so
 * a misconfigured deployment cannot be driven by anyone who guesses the shape.
 */
export function cronAuthorized(req: CronRequest, secret: string | undefined): boolean {
  if (!secret) return false;

  const bearer = req.headers.get('Authorization');
  if (bearer && safeEqual(bearer, `Bearer ${secret}`)) return true;

  const direct = req.headers.get('x-cron-secret');
  if (direct && safeEqual(direct, secret)) return true;

  return false;
}
