/**
 * Per-user rate limiting for signed-in traffic. Node runtime only.
 *
 * Kept out of rate-limit.ts on purpose. This module reaches firebase-admin,
 * which pulls node:http, node:https, node:fs, node:path and friends. The Edge
 * function app/api/analytics/vitals imports rate-limit.ts, and a static or
 * dynamic import of this file from that module graph breaks the Vercel build
 * ("The Edge Function ... is referencing unsupported modules"). rate-limit.ts
 * stays free of Node-only imports so Edge routes can use it.
 *
 * Guarded by test/edge-runtime-imports.test.ts.
 */
import { NextRequest } from 'next/server';
import { rateLimitAsync, type RateLimitOptions } from './rate-limit';

/**
 * Verified user id for the request, or null when the caller is anonymous.
 * Only a token that verifies counts: the header alone proves nothing.
 */
export async function verifiedUserId(req: NextRequest): Promise<string | null> {
  const header = req.headers.get('authorization');
  if (!header?.startsWith('Bearer ')) return null;
  try {
    const { adminAuth } = await import('@/src/lib/firebase-admin');
    const decoded = await adminAuth.verifyIdToken(header.slice(7));
    return decoded.uid || null;
  } catch {
    return null;
  }
}

/**
 * Limit by user id when the caller is signed in, and by IP only as a coarse
 * backstop for anonymous traffic. One office or carrier NAT shares an IP, so an
 * IP-keyed limit would let one person spend another's budget.
 */
export async function rateLimitPrincipal(
  req: NextRequest,
  options: RateLimitOptions,
): Promise<{
  success: boolean;
  remaining: number;
  backend: 'redis' | 'memory';
  principal: 'user' | 'ip';
}> {
  const uid = options.userId ?? (await verifiedUserId(req));
  const result = await rateLimitAsync(req, { ...options, userId: uid ?? undefined });
  return { ...result, principal: uid ? 'user' : 'ip' };
}
