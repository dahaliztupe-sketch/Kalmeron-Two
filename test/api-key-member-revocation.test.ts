import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * إزالة العضو تُلغي مفاتيحه في الورشة، والمفتاح بلا عضو نشط لا يعمل.
 *
 * الإزالة كانت تحذف وثيقة العضوية فقط، و`verifyApiKey` لا يسأل عن العضوية،
 * فمفتاح عضو أُزيل يبقى مفتاحاً كاملاً في الورشة التي أُزيل منها.
 */
const db = vi.hoisted(() => ({
  keys: [] as any[],
  member: true as boolean,
  ownerId: 'owner-1',
  batchOps: [] as string[],
  committed: 0,
  readFails: false,
}));

vi.mock('@/src/lib/firebase-admin', () => {
  const keyRef = (rec: any) => ({
    id: rec.id,
    update: async (patch: any) => Object.assign(rec, patch),
  });
  const query = (filters: Array<[string, unknown]>) => ({
    get: async () => {
      if (db.readFails) throw new Error('firestore unavailable');
      const docs = db.keys
        .filter((k) => filters.every(([f, v]) => k[f] === v))
        .map((k) => ({ id: k.id, data: () => k, ref: keyRef(k) }));
      return { empty: docs.length === 0, docs };
    },
    limit: () => query(filters),
  });
  const collection = (name: string) => {
    if (name === 'api_keys') {
      const filters: Array<[string, unknown]> = [];
      const q: any = {
        where: (f: string, _op: string, v: unknown) => {
          filters.push([f, v]);
          return q;
        },
        get: () => query(filters).get(),
        limit: () => q,
        doc: (id: string) => ({ id, update: async () => {} }),
      };
      return q;
    }
    return {
      doc: (id: string) => ({
        id,
        get: async () => {
          if (db.readFails) throw new Error('firestore unavailable');
          if (name === 'workspace_members') {
            return { exists: db.member, data: () => ({ role: 'owner' }) };
          }
          if (name === 'workspaces') {
            return { exists: true, data: () => ({ ownerId: db.ownerId }) };
          }
          return { exists: false, data: () => undefined };
        },
        collection: () => ({
          doc: () => ({
            get: async () => ({ exists: true, data: () => ({ role: 'owner' }) }),
            delete: async () => {},
            set: async () => {},
          }),
        }),
        delete: async () => {},
        update: async () => {},
        set: async () => {},
      }),
    };
  };
  return {
    adminDb: {
      collection,
      batch: () => ({
        delete: (ref: any) => db.batchOps.push(`delete:${ref?.id ?? 'doc'}`),
        update: (ref: any, patch: any) => {
          db.batchOps.push(`update:${ref?.id ?? 'doc'}`);
          const rec = db.keys.find((k) => k.id === ref?.id);
          if (rec) Object.assign(rec, patch);
        },
        commit: async () => {
          db.committed += 1;
        },
      }),
    },
    adminAuth: {},
  };
});

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => new Date(), increment: (n: number) => ({ _inc: n }) },
  Timestamp: { now: () => new Date() },
}));

beforeEach(() => {
  db.keys = [];
  db.member = true;
  db.batchOps = [];
  db.committed = 0;
  db.readFails = false;
  process.env.API_KEY_HASH_PEPPER = 'test-pepper-not-a-real-secret';
});

describe('member removal revokes API keys', () => {
  it('revokes the removed member’s live keys in the same batch as the membership', async () => {
    db.keys = [
      { id: 'k1', workspaceId: 'ws-1', ownerId: 'u1', revokedAt: null, hash: 'h1' },
      { id: 'k2', workspaceId: 'ws-1', ownerId: 'u1', revokedAt: new Date(), hash: 'h2' },
      { id: 'k3', workspaceId: 'ws-2', ownerId: 'u1', revokedAt: null, hash: 'h3' },
    ];
    const { removeMember } = await import('@/src/lib/workspaces/workspaces');
    const res = await removeMember({ workspaceId: 'ws-1', byUid: 'owner-1', uid: 'u1' });
    expect(res.revokedKeys).toBe(1);
    expect(db.committed).toBe(1);
    expect(db.batchOps.some((op) => op.startsWith('update:k1'))).toBe(true);
    expect(db.batchOps.some((op) => op.startsWith('update:k2'))).toBe(false);
    expect(db.keys.find((k) => k.id === 'k1').revokedAt).toBeTruthy();
  });
});

describe('verifyApiKey and membership', () => {
  it('refuses and revokes a key whose owner is no longer a member', async () => {
    const { generateKey, verifyApiKey } = await import('@/src/lib/security/api-keys');
    const made = generateKey();
    db.keys = [{ id: 'k1', workspaceId: 'ws-1', ownerId: 'u1', revokedAt: null, hash: made.hash }];
    db.member = false;
    db.ownerId = 'someone-else';
    const res = await verifyApiKey(made.raw);
    expect(res.ok).toBe(false);
    expect(db.keys[0].revokedAt).toBeTruthy();
  });

  it('keeps the key working while the owner is a member', async () => {
    const { generateKey, verifyApiKey } = await import('@/src/lib/security/api-keys');
    const made = generateKey();
    db.keys = [{ id: 'k1', workspaceId: 'ws-1', ownerId: 'u1', revokedAt: null, hash: made.hash }];
    db.member = true;
    const res = await verifyApiKey(made.raw);
    expect(res.ok).toBe(true);
    expect(db.keys[0].revokedAt).toBeFalsy();
  });

  it('rejects the request but revokes nothing when the membership read fails', async () => {
    const { generateKey, verifyApiKey } = await import('@/src/lib/security/api-keys');
    const made = generateKey();
    db.keys = [{ id: 'k1', workspaceId: 'ws-1', ownerId: 'u1', revokedAt: null, hash: made.hash }];
    db.readFails = true;
    const res = await verifyApiKey(made.raw).catch(() => ({ ok: false }));
    expect(res.ok).toBe(false);
    db.readFails = false;
    expect(db.keys[0].revokedAt).toBeFalsy();
  });
});
