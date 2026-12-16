import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * المواضع التي كانت ترجّع نص الاستثناء كما هو في الرد.
 * الاختبار يثبت الشكل الجديد: رمز + مرجع في الرد، والسبب في السجل،
 * ولا نص من Firestore أو من مزوّد البريد أو من محرّك النماذج يصل إلى العميل.
 */
const state = vi.hoisted(() => ({
  pushThrows: false,
  listThrows: false,
  setThrows: false,
  runThrows: false,
  sendThrows: false,
  docsByPath: {} as Record<string, Record<string, unknown>>,
  added: [] as Record<string, unknown>[],
  logged: [] as { event: string; error?: string; ref?: string }[],
}));

const LEAK = 'projects/kalmeron-two/databases/(default)/documents/users: permission denied';

function makeRef(path: string[]): any {
  return {
    limit: () => makeRef(path),
    orderBy: () => makeRef(path),
    where: () => makeRef(path),
    get: async () => {
      if (state.listThrows) throw new Error(LEAK);
      const data = state.docsByPath[path.join('/')];
      return {
        exists: data !== undefined,
        data: () => data,
        docs: [],
      };
    },
    add: async (v: Record<string, unknown>) => {
      state.added.push({ path: path.join('/'), ...v });
      return { id: 'new' };
    },
    doc: (id: string) => makeRef([...path, id]),
    collection: (name: string) => makeRef([...path, name]),
    set: async () => {
      if (state.setThrows) throw new Error('quota exceeded writing fcm token');
    },
    update: async () => {},
    delete: async () => {},
  };
}

vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: {
    verifyIdToken: async (t: string) => {
      if (t !== 'good') throw new Error('bad token');
      return { uid: 'user-1', admin: true };
    },
    deleteUser: async () => {},
  },
  adminDb: {
    collection: (name: string) => makeRef([name]),
  },
}));

vi.mock('@/src/lib/notifications/push', () => ({
  sendPushToUser: async () => {
    if (state.pushThrows) throw new Error('messaging/registration-token-not-registered: 400');
    return { sent: 1, failed: 0, stale: 0 };
  },
}));

vi.mock('@/src/lib/security/require-admin', () => ({
  requirePlatformAdmin: async () => ({ uid: 'user-1' }),
}));

vi.mock('@/src/lib/security/rate-limit', () => ({
  rateLimit: () => ({ success: true, remaining: 5 }),
  rateLimitAgent: () => ({ allowed: true, remaining: 5 }),
  rateLimitResponse: () => new Response('{}', { status: 429 }),
}));

vi.mock('@/src/lib/workflows/library', () => ({
  findWorkflow: () => ({ id: 'idea-check', inputs: [] }),
}));

vi.mock('@/src/lib/workflows/runner', () => ({
  runWorkflow: async () => {
    if (state.runThrows) {
      throw new Error('provider 401: credential rejected');
    }
    return { ok: true, outputs: {} };
  },
}));

vi.mock('@/src/lib/daily-brief/generator', () => ({
  generateDailyBrief: async () => ({ generatedAt: '2026-12-16T05:00:00Z', sections: [] }),
  formatBriefForChannel: () => 'نص الإيجاز',
}));

vi.mock('@/src/lib/integrations/omnichannel', () => ({
  sendMessage: async () => {
    if (state.sendThrows) throw new Error('mailer 401: credential rejected');
    return { ok: true };
  },
}));

vi.mock('@/src/lib/logger', () => ({
  logger: {
    info: () => {},
    warn: () => {},
    debug: () => {},
    child: () => ({ info: () => {}, warn: () => {}, error: () => {}, debug: () => {} }),
    error: (entry: { event: string; error?: string; ref?: string }) => {
      state.logged.push({ event: entry.event, error: entry.error, ref: entry.ref });
    },
  },
}));

function post(path: string, body: unknown, token?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new NextRequest(`http://localhost${path}`, {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  state.pushThrows = false;
  state.listThrows = false;
  state.setThrows = false;
  state.runThrows = false;
  state.sendThrows = false;
  state.docsByPath = {
    'users/user-1/preferences/daily_brief': { email: true, emailAddress: 'user@example.com' },
  };
  state.added = [];
  state.logged = [];
  vi.resetModules();
});

describe('internal failures answer a code and a reference', () => {
  it('notifications/send', async () => {
    state.pushThrows = true;
    const { POST } = await import('@/app/api/notifications/send/route');
    const res = await POST(
      post('/api/notifications/send', { targetUid: 'user-1', title: 'hi' }, 'good'),
    );
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string; ref: string };
    expect(body.error).toBe('internal_error');
    expect(body.ref).toMatch(/^[0-9a-f]{8}$/);
    expect(JSON.stringify(body)).not.toContain('registration-token');
    // السبب ما زال في السجل، ومعه المرجع نفسه.
    expect(state.logged[0]).toMatchObject({ event: 'fcm_send_failed', ref: body.ref });
    expect(state.logged[0].error).toContain('registration-token');
  });

  it('notifications/subscribe', async () => {
    state.setThrows = true;
    const { POST } = await import('@/app/api/notifications/subscribe/route');
    const res = await POST(post('/api/notifications/subscribe', { token: 'x'.repeat(40) }, 'good'));
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string; ref: string };
    expect(body.error).toBe('internal_error');
    expect(body.ref).toMatch(/^[0-9a-f]{8}$/);
    expect(JSON.stringify(body)).not.toContain('quota exceeded');
    expect(state.logged[0]).toMatchObject({ event: 'fcm_subscribe_failed', ref: body.ref });
  });

  it('admin/users list', async () => {
    state.listThrows = true;
    const { GET } = await import('@/app/api/admin/users/route');
    const res = await GET(
      new NextRequest('http://localhost/api/admin/users', {
        headers: { Authorization: 'Bearer good' },
      }),
    );
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string; ref: string };
    expect(body.error).toBe('internal_error');
    expect(body.ref).toMatch(/^[0-9a-f]{8}$/);
    // مسار مجموعة Firestore وأسماء المشاريع لا تظهر في الرد.
    expect(JSON.stringify(body)).not.toContain('databases');
    expect(JSON.stringify(body)).not.toContain('permission denied');
    expect(state.logged[0].event).toBe('admin_users_list_failed');
  });

  it('workflows/run', async () => {
    state.runThrows = true;
    const { POST } = await import('@/app/api/workflows/run/route');
    const res = await POST(post('/api/workflows/run', { workflowId: 'idea-check', inputs: {} }, 'good'));
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string; ref: string };
    expect(body.error).toBe('runner_failed');
    expect(body.ref).toMatch(/^[0-9a-f]{8}$/);
    // لا مفتاح ولا رسالة المزوّد في الرد.
    expect(JSON.stringify(body)).not.toContain('credential rejected');
    expect(state.logged[0]).toMatchObject({ event: 'workflow_run_failed', ref: body.ref });
  });

  it('daily-brief/send answers a per-channel code and reference', async () => {
    state.sendThrows = true;
    const { POST } = await import('@/app/api/daily-brief/send/route');
    const res = await POST(post('/api/daily-brief/send', { channels: ['email'] }, 'good'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      results: Record<string, { ok?: boolean; error?: string; ref?: string }>;
    };
    expect(body.ok).toBe(false);
    expect(body.results.email).toMatchObject({ ok: false, error: 'send_failed' });
    expect(body.results.email.ref).toMatch(/^[0-9a-f]{8}$/);
    // مفتاح البريد لا يظهر في الرد.
    expect(JSON.stringify(body)).not.toContain('credential rejected');
    expect(state.logged[0]).toMatchObject({
      event: 'daily_brief_channel_failed',
      ref: body.results.email.ref,
    });
  });

  it('still answers a successful run as before', async () => {
    const { POST } = await import('@/app/api/notifications/send/route');
    const res = await POST(
      post('/api/notifications/send', { targetUid: 'user-1', title: 'hi' }, 'good'),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, sent: 1 });
  });
});
