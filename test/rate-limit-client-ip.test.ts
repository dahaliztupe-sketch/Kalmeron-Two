import { describe, it, expect, beforeEach } from 'vitest';
import { rateLimit } from '@/src/lib/security/rate-limit';

/**
 * `x-forwarded-for` يُبنى بالإضافة: الوسيط يضيف على اليمين. أخذ أول عنصر يعني
 * أخذ ما كتبه العميل بنفسه، فكل طلب برقم مخترع جديد يحصل على دلو جديد.
 */
function req(headers: Record<string, string>, path = '/api/thing') {
  const h = new Headers(headers);
  return { headers: h, nextUrl: { pathname: path } } as never;
}

const opts = { limit: 1, windowMs: 60_000 };

describe('rate limit keying by client address', () => {
  beforeEach(async () => {
    const mod = await import('@/src/lib/security/rate-limit');
    // Fresh module state per test: the limiter keeps counters in memory.
    void mod;
  });

  it('does not let a client rotate the bucket with its own x-forwarded-for prefix', async () => {
    const first = rateLimit(req({ 'x-forwarded-for': '9.9.9.9, 203.0.113.7' }, '/api/a'), opts);
    const second = rateLimit(req({ 'x-forwarded-for': '8.8.8.8, 203.0.113.7' }, '/api/a'), opts);
    expect(first.success).toBe(true);
    // Same real client, different spoofed prefix: the second request is the same bucket.
    expect(second.success).toBe(false);
  });

  it('prefers x-real-ip when the platform sets it', async () => {
    const a = rateLimit(req({ 'x-real-ip': '198.51.100.4', 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }, '/api/b'), opts);
    const b = rateLimit(req({ 'x-real-ip': '198.51.100.4' }, '/api/b'), opts);
    expect(a.success).toBe(true);
    expect(b.success).toBe(false);
  });

  it('treats two different real clients as two buckets', async () => {
    const a = rateLimit(req({ 'x-real-ip': '198.51.100.9' }, '/api/c'), opts);
    const b = rateLimit(req({ 'x-real-ip': '198.51.100.10' }, '/api/c'), opts);
    expect(a.success).toBe(true);
    expect(b.success).toBe(true);
  });

  it('falls back to a single shared bucket when no address header is present', async () => {
    const a = rateLimit(req({}, '/api/d'), opts);
    const b = rateLimit(req({}, '/api/d'), opts);
    expect(a.success).toBe(true);
    expect(b.success).toBe(false);
  });
});
