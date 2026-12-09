import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { NextRequest } from 'next/server';

/**
 * The distributed limiter must never turn a Redis blip into a 500.
 *
 * Once `UPSTASH_REDIS_REST_*` (or Vercel's `KV_REST_API_*`) exists in
 * production, `rateLimitAsync` stops using the in-memory map. If the REST call
 * throws - a network blip, a free-tier quota error, a hung socket - the request
 * has to keep being served, counted by the in-memory limiter, with one warning
 * line per minute instead of one per request.
 */

const TOKEN = 'test-token-not-a-real-secret';

function fakeRequest(ip = '203.0.113.9', path = '/api/chat'): NextRequest {
  return {
    headers: new Headers({ 'x-forwarded-for': ip }),
    nextUrl: { pathname: path },
  } as unknown as NextRequest;
}

function jsonResponse(result: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({ result }),
  } as unknown as Response;
}

async function loadModule() {
  return await import('@/src/lib/security/rate-limit');
}

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv('KV_REST_API_URL', 'https://kv.example.upstash.io');
  vi.stubEnv('KV_REST_API_TOKEN', TOKEN);
  vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('distributedRateLimitConfigured', () => {
  it('is true for the Vercel/Upstash names the integration actually creates', async () => {
    const { distributedRateLimitConfigured, _resetRateLimitWarningForTests } = await loadModule();
    _resetRateLimitWarningForTests();
    expect(distributedRateLimitConfigured()).toBe(true);
  });

  it('is true for the UPSTASH_REDIS_REST_* names too', async () => {
    vi.stubEnv('KV_REST_API_URL', '');
    vi.stubEnv('KV_REST_API_TOKEN', '');
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example.upstash.io');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', TOKEN);
    const { distributedRateLimitConfigured } = await loadModule();
    expect(distributedRateLimitConfigured()).toBe(true);
  });

  it('is false when neither pair is set', async () => {
    vi.stubEnv('KV_REST_API_URL', '');
    vi.stubEnv('KV_REST_API_TOKEN', '');
    const { distributedRateLimitConfigured } = await loadModule();
    expect(distributedRateLimitConfigured()).toBe(false);
  });
});

describe('a failing backend falls back instead of throwing', () => {
  it('serves the request from memory when the REST call cannot connect', async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    vi.stubGlobal('fetch', fetchMock);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const { rateLimitAsync, _resetRateLimitWarningForTests } = await loadModule();
    _resetRateLimitWarningForTests();

    const result = await rateLimitAsync(fakeRequest('198.51.100.1'), { limit: 10, windowMs: 60_000 });
    expect(result.backend).toBe('memory');
    expect(result.success).toBe(true);
    expect(fetchMock).toHaveBeenCalled();
    // One warning, and it names the fallback without the token.
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = String(warn.mock.calls[0][0]);
    expect(logged).toContain('rate_limit_backend_fallback');
    expect(logged).toContain('network');
    expect(logged).not.toContain(TOKEN);
  });

  it('falls back on a quota or server error, and throttles the warning', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ error: 'quota' }, 500));
    vi.stubGlobal('fetch', fetchMock);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const { rateLimitAsync, _resetRateLimitWarningForTests } = await loadModule();
    _resetRateLimitWarningForTests();

    const first = await rateLimitAsync(fakeRequest('198.51.100.2'), { limit: 10, windowMs: 60_000 });
    const second = await rateLimitAsync(fakeRequest('198.51.100.2'), { limit: 10, windowMs: 60_000 });
    expect(first.backend).toBe('memory');
    expect(second.backend).toBe('memory');
    // Two failures inside the window, one log line.
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('http_500');
  });

  it('the per-agent limiter falls back the same way', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('fetch failed');
    }));
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const { rateLimitAgentAsync, _resetRateLimitWarningForTests } = await loadModule();
    _resetRateLimitWarningForTests();

    const result = await rateLimitAgentAsync('uid-1', 'Supervisor', { limit: 5, windowMs: 60_000 });
    expect(result.backend).toBe('memory');
    expect(result.allowed).toBe(true);
  });
});

describe('the working path still uses the distributed counter', () => {
  it('creates the counter with its expiry, then increments it', async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      calls.push(String(url));
      // The key already exists in this window, so SET ... NX is a no-op.
      if (String(url).includes('/set/')) return jsonResponse(null);
      return jsonResponse(2);
    });
    vi.stubGlobal('fetch', fetchMock);

    const { rateLimitAsync, _resetRateLimitWarningForTests } = await loadModule();
    _resetRateLimitWarningForTests();

    const result = await rateLimitAsync(fakeRequest('198.51.100.3'), { limit: 10, windowMs: 60_000 });
    expect(result.backend).toBe('redis');
    expect(result.remaining).toBe(8);
    // SET ... EX ... NX first, so a key can never exist without a TTL, then INCR.
    expect(calls[0]).toContain('/set/');
    expect(calls[0]).toContain('/ex/60/nx');
    expect(calls[1]).toContain('/incr/');
  });

  it('counts the first request as one without a second round trip', async () => {
    const fetchMock = vi.fn(async () => jsonResponse('OK'));
    vi.stubGlobal('fetch', fetchMock);

    const { rateLimitAsync, _resetRateLimitWarningForTests } = await loadModule();
    _resetRateLimitWarningForTests();

    const result = await rateLimitAsync(fakeRequest('198.51.100.4'), { limit: 10, windowMs: 60_000 });
    expect(result.backend).toBe('redis');
    expect(result.remaining).toBe(9);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reports a limit that the counter has passed', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      String(url).includes('/set/') ? jsonResponse(null) : jsonResponse(11),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { rateLimitAsync, _resetRateLimitWarningForTests } = await loadModule();
    _resetRateLimitWarningForTests();

    const result = await rateLimitAsync(fakeRequest('198.51.100.5'), { limit: 10, windowMs: 60_000 });
    expect(result.backend).toBe('redis');
    expect(result.success).toBe(false);
    expect(result.remaining).toBe(0);
  });
});

describe('health reports the flag without secrets', () => {
  it('the endpoint reads the limiter detection and returns a boolean only', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync('app/api/health/route.ts', 'utf8');
    expect(source).toContain('distributedRateLimitConfigured()');
    expect(source).toContain('distributedRateLimitConfigured: distributedRateLimit');
    // The values themselves never reach the response.
    expect(source).not.toContain('KV_REST_API_TOKEN');
    expect(source).not.toContain('UPSTASH_REDIS_REST_TOKEN');
  });
});
