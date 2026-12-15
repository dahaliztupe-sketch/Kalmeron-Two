import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * أعضاء المساحة: معرّف المساحة كان كافياً للقراءة. أي حساب مسجَّل يطلب
 * `GET /api/workspaces?workspaceId=<id>` فيقرأ كل الأعضاء وأدوارهم ومن أضافهم.
 * المعرّف يظهر في الروابط وسجلات التدقيق، فالوصول إليه ليس عضوية.
 */
const db = vi.hoisted(() => ({
  memberships: [] as Array<{ workspaceId: string; uid: string; role: string }>,
  memberDocs: [] as Array<{ id: string; data: Record<string, unknown> }>,
}));

vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: { verifyIdToken: async () => ({ uid: 'caller' }) },
  adminDb: {
    collection: (name: string) => {
      if (name === 'workspaces') {
        return {
          doc: (id: string) => ({
            collection: () => ({
              doc: (uid: string) => ({
                get: async () => {
                  const hit = db.memberships.find((m) => m.workspaceId === id && m.uid === uid);
                  return hit
                    ? { exists: true, data: () => ({ role: hit.role }) }
                    : { exists: false, data: () => undefined };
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
          where: () => ({
            limit: () => ({
              get: async () => ({
                docs: db.memberships
                  .filter((m) => m.uid === 'caller')
                  .map((m) => ({ id: m.workspaceId, data: () => ({ name: 'w', ownerUid: 'caller' }) })),
              }),
            }),
          }),
        };
      }
      return { doc: () => ({ get: async () => ({ exists: false }), set: async () => {}, delete: async () => {} }) };
    },
  },
}));

vi.mock('@/src/lib/security/rate-limit', () => ({
  rateLimit: () => ({ success: true, remaining: 10 }),
  rateLimitResponse: () => new Response('{}', { status: 429 }),
}));

function get(workspaceId?: string) {
  const url = workspaceId
    ? `http://localhost/api/workspaces?workspaceId=${workspaceId}`
    : 'http://localhost/api/workspaces';
  return new Request(url, { headers: { Authorization: 'Bearer token' } });
}

beforeEach(() => {
  db.memberships = [{ workspaceId: 'ws-mine', uid: 'caller', role: 'owner' }];
  db.memberDocs = [{ id: 'caller', data: { role: 'owner' } }];
  vi.resetModules();
});

describe('GET /api/workspaces members', () => {
  it('answers the members of a workspace the caller belongs to', async () => {
    const { GET } = await import('@/app/api/workspaces/route');
    const res = await GET(get('ws-mine') as never);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { members: Array<{ uid: string }> };
    expect(body.members.map((m) => m.uid)).toEqual(['caller']);
  });

  it('refuses the member list of a workspace the caller does not belong to', async () => {
    const { GET } = await import('@/app/api/workspaces/route');
    const res = await GET(get('ws-someone-else') as never);
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: string; members?: unknown };
    expect(body.error).toBe('not_a_member');
    expect(body.members).toBeUndefined();
  });

  it('does not leak members through the list call itself', async () => {
    const { GET } = await import('@/app/api/workspaces/route');
    const res = await GET(get() as never);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { members: unknown[] };
    expect(body.members).toEqual([]);
  });
});
