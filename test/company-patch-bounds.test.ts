import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * PATCH /api/company/[id] كان يقبل `logo` بأي طول. الوثيقة محدودة بميجابايت،
 * فالصورة الكبيرة تُقبل في التحقق ثم تفشل عند الكتابة بخطأ لا يشرح السبب.
 */
const state = vi.hoisted(() => ({ updated: null as null | Record<string, unknown> }));

vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: { verifyIdToken: async () => ({ uid: 'owner' }) },
}));

vi.mock('@/src/lib/company-builder/engine', () => ({
  getCompany: async (id: string) => ({ id, ownerUid: 'owner', name: 'Acme' }),
  updateCompany: async (_id: string, patch: Record<string, unknown>) => {
    state.updated = patch;
  },
  deleteCompany: async () => {},
}));

function patch(body: unknown) {
  return new Request('http://localhost/api/company/c1', {
    method: 'PATCH',
    headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  state.updated = null;
  vi.resetModules();
});

describe('PATCH /api/company/[id]', () => {
  it('accepts a normal patch', async () => {
    const { PATCH } = await import('@/app/api/company/[id]/route');
    const res = await PATCH(patch({ name: 'Acme 2', logo: 'data:image/png;base64,AAAA' }) as never, {
      params: Promise.resolve({ id: 'c1' }),
    });
    expect(res.status).toBe(200);
    expect(state.updated).toMatchObject({ name: 'Acme 2' });
  });

  it('refuses a logo past the ceiling instead of failing at the write', async () => {
    const { PATCH } = await import('@/app/api/company/[id]/route');
    const res = await PATCH(patch({ logo: 'x'.repeat(200_001) }) as never, {
      params: Promise.resolve({ id: 'c1' }),
    });
    expect(res.status).toBe(422);
    expect(state.updated).toBeNull();
  });

  it('refuses an unbounded list', async () => {
    const { PATCH } = await import('@/app/api/company/[id]/route');
    const res = await PATCH(patch({ values: Array.from({ length: 21 }, () => 'v') }) as never, {
      params: Promise.resolve({ id: 'c1' }),
    });
    expect(res.status).toBe(422);
    expect(state.updated).toBeNull();
  });

  it('refuses an over-long list item', async () => {
    const { PATCH } = await import('@/app/api/company/[id]/route');
    const res = await PATCH(patch({ currentOkrs: ['o'.repeat(301)] }) as never, {
      params: Promise.resolve({ id: 'c1' }),
    });
    expect(res.status).toBe(422);
    expect(state.updated).toBeNull();
  });
});
