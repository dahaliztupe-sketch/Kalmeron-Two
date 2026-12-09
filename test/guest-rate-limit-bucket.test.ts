import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { readFileSync } from 'node:fs';

/**
 * Two anonymous visitors must not share one rate-limit bucket.
 *
 * `/api/chat` defaults `userId` to `'guest-system'`, and that value used to be
 * the rate-limit key itself: `userId !== 'guest'` let it through as if it were an
 * account, and `rateLimitAgent` built `agent:chat:guest-system` for everyone. One
 * visitor's burst therefore spent every other visitor's allowance, and the same
 * placeholder was what the per-agent limiter inside the orchestrator counted
 * against. Guests are now keyed by the salted hash of their address.
 */

vi.mock('@/src/lib/firebase-admin', () => ({
  adminDb: { collection: () => ({ doc: () => ({}) }), runTransaction: async () => true },
  adminAuth: { verifyIdToken: async () => ({ uid: 'verified-user' }) },
}));

import { guestIdentity } from '@/src/lib/plan/guest-cap';
import { isAnonymousPrincipal, rateLimit, rateLimitAgent } from '@/src/lib/security/rate-limit';

function requestFrom(ip: string, path = '/api/chat'): NextRequest {
  return new NextRequest(`https://kalmeron.test${path}`, {
    headers: { 'x-forwarded-for': ip },
  });
}

describe('what counts as an unauthenticated principal', () => {
  it('treats both spellings of a guest id as anonymous', () => {
    expect(isAnonymousPrincipal('guest')).toBe(true);
    expect(isAnonymousPrincipal('guest-system')).toBe(true);
    expect(isAnonymousPrincipal(undefined)).toBe(true);
    expect(isAnonymousPrincipal('')).toBe(true);
    expect(isAnonymousPrincipal('uid-123')).toBe(false);
  });
});

describe('per-agent buckets', () => {
  it('gives two guest addresses independent buckets', () => {
    const agent = 'chat-two-ips';
    const a = guestIdentity(requestFrom('203.0.113.10'));
    const b = guestIdentity(requestFrom('203.0.113.20'));
    expect(a).not.toBe(b);

    // One request from each: both allowed with the same remaining count.
    const first = rateLimitAgent('guest-system', agent, { limit: 2, windowMs: 60_000 }, a);
    const second = rateLimitAgent('guest-system', agent, { limit: 2, windowMs: 60_000 }, b);
    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
    expect(first.remaining).toBe(second.remaining);

    // Exhaust guest A. Guest B must be untouched.
    expect(rateLimitAgent('guest-system', agent, { limit: 2, windowMs: 60_000 }, a).allowed).toBe(true);
    const aThird = rateLimitAgent('guest-system', agent, { limit: 2, windowMs: 60_000 }, a);
    expect(aThird.allowed).toBe(false);
    expect(rateLimitAgent('guest-system', agent, { limit: 2, windowMs: 60_000 }, b).allowed).toBe(true);
  });

  it('counts "guest" and "guest-system" under the same identity, not as accounts', () => {
    const agent = 'chat-spellings';
    const key = guestIdentity(requestFrom('198.51.100.7'));
    rateLimitAgent('guest', agent, { limit: 1, windowMs: 60_000 }, key);
    // Same address, other spelling: the bucket is the address, so it is spent.
    expect(rateLimitAgent('guest-system', agent, { limit: 1, windowMs: 60_000 }, key).allowed).toBe(false);
  });

  it('keeps signed-in users on their own id, not the address they share', () => {
    const agent = 'chat-signed-in';
    const sameOffice = guestIdentity(requestFrom('192.0.2.50'));
    rateLimitAgent('uid-one', agent, { limit: 1, windowMs: 60_000 }, sameOffice);
    expect(rateLimitAgent('uid-two', agent, { limit: 1, windowMs: 60_000 }, sameOffice).allowed).toBe(true);
  });

  it('falls back to one shared key only when the address is unknown', () => {
    const agent = 'chat-no-address';
    expect(rateLimitAgent('guest-system', agent, { limit: 1, windowMs: 60_000 }, null).allowed).toBe(true);
    expect(rateLimitAgent('guest-system', agent, { limit: 1, windowMs: 60_000 }, null).allowed).toBe(false);
  });
});

describe('the path-level limiter', () => {
  it('keys an anonymous caller by address even when a guest id is passed in', () => {
    const path = '/api/chat-path-limit';
    const first = rateLimit(requestFrom('203.0.113.31', path), {
      limit: 1,
      windowMs: 60_000,
      userId: 'guest-system',
    });
    const otherAddress = rateLimit(requestFrom('203.0.113.32', path), {
      limit: 1,
      windowMs: 60_000,
      userId: 'guest-system',
    });
    const sameAddress = rateLimit(requestFrom('203.0.113.31', path), {
      limit: 1,
      windowMs: 60_000,
      userId: 'guest-system',
    });
    expect(first.success).toBe(true);
    expect(otherAddress.success).toBe(true);
    expect(sameAddress.success).toBe(false);
  });

  it('keys a signed-in caller by user id', () => {
    const path = '/api/chat-path-user';
    const one = rateLimit(requestFrom('203.0.113.41', path), { limit: 1, windowMs: 60_000, userId: 'uid-a' });
    const other = rateLimit(requestFrom('203.0.113.41', path), { limit: 1, windowMs: 60_000, userId: 'uid-b' });
    const again = rateLimit(requestFrom('203.0.113.41', path), { limit: 1, windowMs: 60_000, userId: 'uid-a' });
    expect(one.success).toBe(true);
    expect(other.success).toBe(true);
    expect(again.success).toBe(false);
  });
});

describe('/api/chat wiring', () => {
  const route = readFileSync('app/api/chat/route.ts', 'utf8');

  it('passes the guest identity to the per-agent limiter', () => {
    expect(route).toContain("rateLimitAgent(userId, 'chat', { limit: 30, windowMs: 60_000 }, guestKey)");
  });

  it('no longer decides anonymity by comparing against one spelling', () => {
    expect(route).not.toContain("userId && userId !== 'guest' ? userId : undefined");
    expect(route).toContain('isAnonymousPrincipal(userId)');
  });

  it('uses the same identity for the guest cap as for the limiter', () => {
    expect(route).toContain("consumeGuestQuota(new Date(), 'chats', guestKey)");
  });

  it('passes the guest identity into the orchestrator so its per-agent limiter is not shared', () => {
    expect(route).toContain('rateKey: guestKey ?? undefined');
    const supervisor = readFileSync('src/ai/orchestrator/supervisor.ts', 'utf8');
    expect(supervisor).toContain('rateLimitAgent(userId, agentBucket, { limit: 15, windowMs: 60_000 }, state.rateKey)');
  });
});
