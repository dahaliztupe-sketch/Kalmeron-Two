import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * أعضاء المساحة: معرّف المساحة كان كافياً للقراءة. أي حساب مسجَّل يطلب
 * `GET /api/workspaces?workspaceId=<id>` فيقرأ كل الأعضاء وأدوارهم ومن أضافهم.
 * المعرّف يظهر في الروابط وسجلات التدقيق، فالوصول إليه ليس عضوية.
 */
const db = vi.hoisted(() => ({
  members: [] as Array<{ workspaceId: string; uid: string; role: string }>,
  memberDocs: [] as Array<{ id: string; data: Record<string, unknown> }>,
}));

vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: { verifyIdToken: async () => ({ uid: 'caller' }) },
  adminDb: {
    collection: (name: string) => {
      if (name !== 'workspaces') return { doc: () => ({ get: async () => ({ exists: false }) }) };
      return {
        doc: (id: string) => ({
          collection: () => ({
            doc: (uid: string) => ({
              get: async () => {
                const hit = db.members.find((m) => m.workspaceId === id && m.uid === uid);
                return hit ? { exists: true, data: () => ({ role: hit.role }) } : { exists: false, data: () => undefined };
              },
            }),
            limit: () => ({
              get: async () => ({
                forEach: (fn: (d: { id: string; data: () => Record<string, unknown> }) => void) => {
                  for (const d of db.memberDocs) fn({ id: d.id, data: () => d.data });
                },
              }),
            }),
          }),
        }),
      };
    },
  },
}));

beforeEach(() => {
  db.members = [{ workspaceId: 'ws-mine', uid: 'caller', role: 'owner' }];
  db.memberDocs = [{ id: 'caller', data: { role: 'owner' } }];
});

describe('listMembers', () => {
  it('answers a member', async () => {
    const { listMembers } = await import('@/src/lib/workspaces/workspaces');
    const members = await listMembers('ws-mine', 'caller');
    expect(members.map((m) => m.uid)).toEqual(['caller']);
  });

  it('refuses a caller who is not a member, whatever id they hold', async () => {
    const { listMembers } = await import('@/src/lib/workspaces/workspaces');
    await expect(listMembers('ws-someone-else', 'caller')).rejects.toThrow('forbidden');
  });
});

describe('GET /api/workspaces', () => {
  function request(workspaceId?: string) {
    const url = workspaceId
      ? `http://localhost/api/workspaces?workspaceId=${workspaceId}`
      : 'http://localhost/api/workspaces';
    return new Request(url, { headers: { Authorization: 'Bearer token' } });
  }

  it('answers the members of a workspace the caller belongs to', async () => {
    vi.resetModules();
    vi.doMock('@/src/lib/workspaces/workspaces', () => ({
      listUserWorkspaces: async () => [{ id: 'ws-mine', name: 'mine', ownerUid: 'caller' }],
      ensureDefaultWorkspace: async () => ({ id: 'ws-mine', name: 'mine', ownerUid: 'caller' }),
      listMembers: async () => [{ uid: 'caller', role: 'owner' }],
      addMember: async () => {},
      removeMember: async () => ({ revokedKeys: 0 }),
      recordAudit: async () => {},
    }));
    vi.doMock('@/src/lib/security/rate-limit', () => ({
      rateLimit: () => ({ success: true, remaining: 10 }),
      rateLimitResponse: () => new Response('{}', { status: 429 }),
    }));
    const { GET } = await import('@/app/api/workspaces/route');
    const res = await GET(request('ws-mine') as never);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { members: Array<{ uid: string }> };
    expect(body.members.map((m) => m.uid)).toEqual(['caller']);
  });

  it('refuses the member list of a workspace the caller does not belong to', async () => {
    vi.resetModules();
    vi.doMock('@/src/lib/workspaces/workspaces', () => ({
      listUserWorkspaces: async () => [{ id: 'ws-mine', name: 'mine', ownerUid: 'caller' }],
      ensureDefaultWorkspace: async () => ({ id: 'ws-mine', name: 'mine', ownerUid: 'caller' }),
      listMembers: async () => {
        throw new Error('listMembers should not be called for a workspace the caller is not in');
      },
      addMember: async () => {},
      removeMember: async () => ({ revokedKeys: 0 }),
      recordAudit: async () => {},
    }));
    vi.doMock('@/src/lib/security/rate-limit', () => ({
      rateLimit: () => ({ success: true, remaining: 10 }),
      rateLimitResponse: () => new Response('{}', { status: 429 }),
    }));
    const { GET } = await import('@/app/api/workspaces/route');
    const res = await GET(request('ws-someone-else') as never);
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: string; members?: unknown };
    expect(body.error).toBe('not_a_member');
    expect(body.members).toBeUndefined();
  });
});
