import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * قرار على بند في صندوق الإجراءات: الرد يحمل رمزاً، والسبب في السجل.
 */
const state = vi.hoisted(() => ({ fail: null as Error | null, decisions: [] as Record<string, unknown>[] }));

vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: { verifyIdToken: async () => ({ uid: 'user-1' }) },
}));

vi.mock('@/src/ai/actions/registry', () => ({
  decideAction: async (opts: Record<string, unknown>) => {
    if (state.fail) throw state.fail;
    state.decisions.push(opts);
    return { status: 'approved' };
  },
}));

vi.mock('@/src/lib/workspaces/workspaces', () => ({ recordAudit: async () => {} }));

vi.mock('@/src/lib/logger', () => {
  const stub: any = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
  stub.child = () => stub;
  return { logger: stub };
});

async function post(body: unknown) {
  // المسار يقرأ `req.nextUrl` داخل rateLimit، وطلب `Request` عادي لا يحملها.
  const { NextRequest } = await import('next/server');
  return new NextRequest('http://localhost/api/actions/inbox', {
    method: 'POST',
    headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }) as never;
}

beforeEach(() => {
  state.fail = null;
  state.decisions = [];
  vi.resetModules();
});

describe('POST /api/actions/inbox', () => {
  it('approves a pending action', async () => {
    const { POST } = await import('@/app/api/actions/inbox/route');
    const res = await POST((await post({ actionDocId: 'act_1', decision: 'approve' })) as never);
    expect(res.status).toBe(200);
    expect(state.decisions[0]).toMatchObject({ actionDocId: 'act_1', decision: 'approve' });
  });

  it('answers forbidden as 403 without the internal message', async () => {
    state.fail = new Error('forbidden');
    const { POST } = await import('@/app/api/actions/inbox/route');
    const res = await POST((await post({ actionDocId: 'act_1', decision: 'approve' })) as never);
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toBe('forbidden');
  });

  it('keeps already_<status> as its own code', async () => {
    state.fail = new Error('already_approved');
    const { POST } = await import('@/app/api/actions/inbox/route');
    const res = await POST((await post({ actionDocId: 'act_1', decision: 'approve' })) as never);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('already_approved');
  });

  it('answers service_unavailable when the store is down', async () => {
    state.fail = new Error('firestore_unavailable');
    const { POST } = await import('@/app/api/actions/inbox/route');
    const res = await POST((await post({ actionDocId: 'act_1', decision: 'approve' })) as never);
    expect(res.status).toBe(503);
  });

  it('does not echo a Firestore path for any other failure', async () => {
    state.fail = new Error('actions/act_1: permission denied for project kalmeron');
    const { POST } = await import('@/app/api/actions/inbox/route');
    const res = await POST((await post({ actionDocId: 'act_1', decision: 'approve' })) as never);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('request_failed');
    expect(JSON.stringify(body)).not.toContain('permission denied');
  });
});
