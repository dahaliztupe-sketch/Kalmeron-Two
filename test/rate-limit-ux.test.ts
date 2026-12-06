import { describe, it, expect } from 'vitest';
import { isAuthPath, rateLimitResponse } from '@/src/lib/security/rate-limit';

describe('isAuthPath', () => {
  it('exempts the sign-in and sign-up pages', () => {
    expect(isAuthPath('/auth/login')).toBe(true);
    expect(isAuthPath('/auth/signup')).toBe(true);
    expect(isAuthPath('/auth')).toBe(true);
  });

  it('exempts the auth API and the Firebase auth handler', () => {
    expect(isAuthPath('/api/auth/logout')).toBe(true);
    expect(isAuthPath('/api/auth/passkey')).toBe(true);
    expect(isAuthPath('/__/auth/handler')).toBe(true);
  });

  it('does not exempt ordinary pages or APIs', () => {
    expect(isAuthPath('/')).toBe(false);
    expect(isAuthPath('/dashboard')).toBe(false);
    expect(isAuthPath('/api/chat')).toBe(false);
    expect(isAuthPath('/authors')).toBe(false);
    expect(isAuthPath('/api/authorize')).toBe(false);
  });
});

describe('rateLimitResponse', () => {
  it('answers 429 with a stable code, an Arabic message and Retry-After', async () => {
    const res = rateLimitResponse();
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('60');
    const body = (await res.json()) as { error: string; code: string; retryAfterSeconds: number };
    expect(body.code).toBe('rate_limited');
    expect(body.retryAfterSeconds).toBe(60);
    expect(body.error).toMatch(/[\u0600-\u06FF]/);
    expect(body.error.toLowerCase()).not.toContain('too many requests');
  });

  it('carries a custom retry window', async () => {
    const res = rateLimitResponse(120);
    expect(res.headers.get('Retry-After')).toBe('120');
    const body = (await res.json()) as { retryAfterSeconds: number };
    expect(body.retryAfterSeconds).toBe(120);
  });
});
