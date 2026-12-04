import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';

const added: unknown[] = [];
vi.mock('@/src/lib/firebase-admin', () => ({
  adminDb: { collection: () => ({ add: async (doc: unknown) => { added.push(doc); return { id: 'x' }; } }) },
}));
vi.mock('@/src/lib/security/rate-limit', () => ({
  rateLimit: () => ({ success: true }),
  rateLimitResponse: () => new Response('rl', { status: 429 }),
}));
vi.mock('@/src/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));

function req(body: unknown) {
  return new NextRequest('https://kalmeron-two.vercel.app/api/feedback', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('feedback route', () => {
  it('rejects invalid JSON', async () => {
    const { POST } = await import('@/app/api/feedback/route');
    const res = await POST(req('not json'));
    expect(res.status).toBe(400);
  });

  it('rejects a short message', async () => {
    const { POST } = await import('@/app/api/feedback/route');
    const res = await POST(req({ message: 'قصير' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_message');
  });

  it('rejects an invalid email when one is given', async () => {
    const { POST } = await import('@/app/api/feedback/route');
    const res = await POST(req({ message: 'هذه ملاحظة طويلة بما يكفي للقبول', email: 'not-an-email' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_email');
  });

  it('stores a valid message without an email and promises no reply', async () => {
    const { POST } = await import('@/app/api/feedback/route');
    const res = await POST(req({ message: 'هذه ملاحظة طويلة بما يكفي للقبول', page: '/feedback' }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.message).toContain('لا نعد برد');
    expect(added.length).toBeGreaterThan(0);
  });
});
