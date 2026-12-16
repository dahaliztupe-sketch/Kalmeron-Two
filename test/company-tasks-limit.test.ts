import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * `limit` من العميل بلا سقف: `limit=999999` يقرأ كل مهام الشركة في طلب واحد،
 * و`limit=abc` يوصل NaN إلى Firestore فيرمي. السقف 100 والافتراضي 20.
 */
const state = vi.hoisted(() => ({ limit: null as number | null }));

vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: { verifyIdToken: async () => ({ uid: 'owner' }) },
}));

vi.mock('@/src/lib/company-builder/engine', () => ({
  getCompany: async (id: string) => ({ id, ownerUid: 'owner' }),
  createTask: async () => ({ id: 't1' }),
  updateTaskStatus: async () => ({}),
  listTasks: async (_id: string, opts: { limit?: number }) => {
    state.limit = opts?.limit ?? null;
    return [];
  },
}));

vi.mock('@/src/ai/organization/cross-dept/router', () => ({ routeCrossDeptTask: async () => ({}) }));

async function get(query: string) {
  // المسار يقرأ `req.nextUrl.searchParams`، وطلب `Request` عادي لا يحملها.
  const { NextRequest } = await import('next/server');
  return new NextRequest(`http://localhost/api/company/c1/tasks${query}`, {
    headers: { Authorization: 'Bearer token' },
  });
}

beforeEach(() => {
  state.limit = null;
  vi.resetModules();
});

describe('GET /api/company/[id]/tasks', () => {
  it('defaults to 20 when no limit is sent', async () => {
    const { GET } = await import('@/app/api/company/[id]/tasks/route');
    await GET((await get('')) as never, { params: Promise.resolve({ id: 'c1' }) });
    expect(state.limit).toBe(20);
  });

  it('caps a huge limit', async () => {
    const { GET } = await import('@/app/api/company/[id]/tasks/route');
    await GET((await get('?limit=999999')) as never, { params: Promise.resolve({ id: 'c1' }) });
    expect(state.limit).toBe(100);
  });

  it('falls back when the limit is not a number', async () => {
    const { GET } = await import('@/app/api/company/[id]/tasks/route');
    await GET((await get('?limit=abc')) as never, { params: Promise.resolve({ id: 'c1' }) });
    expect(state.limit).toBe(20);
  });

  it('keeps a sane limit as sent, and never goes below one', async () => {
    const { GET } = await import('@/app/api/company/[id]/tasks/route');
    await GET((await get('?limit=5')) as never, { params: Promise.resolve({ id: 'c1' }) });
    expect(state.limit).toBe(5);
    await GET((await get('?limit=0')) as never, { params: Promise.resolve({ id: 'c1' }) });
    expect(state.limit).toBe(1);
  });
});
