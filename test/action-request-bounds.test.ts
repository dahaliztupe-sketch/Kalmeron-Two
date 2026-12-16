import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * الطلب يُخزَّن كوثيقة: `input` بلا سقف كان يمرّ كما جاء، ورسالة الخطأ كانت
 * تُعاد للعميل كما هي.
 */
const state = vi.hoisted(() => ({ calls: [] as Record<string, unknown>[], fail: null as Error | null }));

vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: { verifyIdToken: async () => ({ uid: 'user-1' }) },
}));

vi.mock('@/src/lib/security/rate-limit', () => ({
  rateLimit: () => ({ success: true, remaining: 10 }),
  rateLimitResponse: () => new Response('{}', { status: 429 }),
}));

vi.mock('@/src/ai/actions/registry', () => ({
  requestAction: async (opts: Record<string, unknown>) => {
    if (state.fail) throw state.fail;
    state.calls.push(opts);
    return { id: 'act_1' };
  },
}));

vi.mock('@/src/lib/logger', () => {
  const stub: any = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
  stub.child = () => stub;
  return { logger: stub };
});

function post(body: unknown) {
  return new Request('http://localhost/api/actions/request', {
    method: 'POST',
    headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }) as never;
}

beforeEach(() => {
  state.calls = [];
  state.fail = null;
  vi.resetModules();
});

describe('POST /api/actions/request', () => {
  it('stores a normal request', async () => {
    const { POST } = await import('@/app/api/actions/request/route');
    const res = await POST(post({ actionId: 'send_email', input: { to: 'a@b.c' }, rationale: 'why' }));
    expect(res.status).toBe(200);
    expect(state.calls[0]).toMatchObject({ actionId: 'send_email', rationale: 'why' });
  });

  it('refuses an input past the ceiling before storing anything', async () => {
    const { POST } = await import('@/app/api/actions/request/route');
    const res = await POST(post({ actionId: 'send_email', input: { body: 'x'.repeat(25_000) } }));
    expect(res.status).toBe(413);
    expect(((await res.json()) as { error: string }).error).toBe('input_too_large');
    expect(state.calls).toHaveLength(0);
  });

  it('trims a rationale that is too long instead of storing it whole', async () => {
    const { POST } = await import('@/app/api/actions/request/route');
    await POST(post({ actionId: 'send_email', input: {}, rationale: 'r'.repeat(900) }));
    expect((state.calls[0]?.rationale as string).length).toBe(500);
  });

  it('answers a code, not the registry message, when the action is unknown', async () => {
    state.fail = new Error('unknown_action');
    const { POST } = await import('@/app/api/actions/request/route');
    const res = await POST(post({ actionId: 'nope', input: {} }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('unknown_action');
  });

  it('does not echo an internal message for any other failure', async () => {
    state.fail = new Error('projects/kalmeron/databases: permission denied');
    const { POST } = await import('@/app/api/actions/request/route');
    const res = await POST(post({ actionId: 'send_email', input: {} }));
    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('request_failed');
    expect(JSON.stringify(body)).not.toContain('permission denied');
  });
});
