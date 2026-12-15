import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * الرد لا يحمل رسالة الخطأ الداخلية: رسالة Firestore تحمل أسماء المجموعات
 * ووثائقها، ورسالة العضوية تحمل `forbidden`. الرد يحمل رمزاً، والسجل يحمل السبب.
 */
const calls = vi.hoisted(() => ({ addMember: null as null | (() => Promise<void>) }));

vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: { verifyIdToken: async () => ({ uid: 'caller' }) },
  adminDb: { collection: () => ({ doc: () => ({ get: async () => ({ exists: false }) }) }) },
}));

vi.mock('@/src/lib/security/rate-limit', () => ({
  rateLimit: () => ({ success: true, remaining: 10 }),
  rateLimitResponse: () => new Response('{}', { status: 429 }),
}));

vi.mock('@/src/lib/logger', () => {
  const stub: any = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
  stub.child = () => stub;
  return { logger: stub };
});

beforeEach(() => {
  vi.resetModules();
  calls.addMember = null;
});

async function post(body: Record<string, unknown>) {
  vi.doMock('@/src/lib/workspaces/workspaces', () => ({
    listUserWorkspaces: async () => [{ id: 'ws-mine', name: 'mine', ownerUid: 'caller' }],
    ensureDefaultWorkspace: async () => ({ id: 'ws-mine', name: 'mine', ownerUid: 'caller' }),
    listMembers: async () => [],
    addMember: async () => {
      if (calls.addMember) return calls.addMember();
    },
    removeMember: async () => ({ revokedKeys: 0 }),
    recordAudit: async () => {},
  }));
  const { POST } = await import('@/app/api/workspaces/route');
  return POST(
    new Request('http://localhost/api/workspaces', {
      method: 'POST',
      headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }) as never,
  );
}

describe('POST /api/workspaces error bodies', () => {
  it('answers forbidden without repeating the internal message', async () => {
    calls.addMember = async () => {
      throw new Error('forbidden');
    };
    const res = await post({ op: 'add_member', workspaceId: 'ws-mine', targetUid: 'x' });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('forbidden');
  });

  it('answers a fixed code for a Firestore failure, not the Firestore message', async () => {
    calls.addMember = async () => {
      throw new Error('workspace_members/ws_1_user_1: permission denied for project x');
    };
    const res = await post({ op: 'add_member', workspaceId: 'ws-mine', targetUid: 'x' });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('request_failed');
    expect(JSON.stringify(body)).not.toContain('permission denied');
  });

  it('answers service_unavailable when the store is not configured', async () => {
    calls.addMember = async () => {
      throw new Error('firestore_unavailable');
    };
    const res = await post({ op: 'add_member', workspaceId: 'ws-mine', targetUid: 'x' });
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: string }).error).toBe('service_unavailable');
  });
});
