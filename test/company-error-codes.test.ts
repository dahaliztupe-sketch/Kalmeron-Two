import { describe, it, expect, vi } from 'vitest';

/**
 * الرد لا يحمل رسالة الخطأ الداخلية: رسالة Firestore تحمل أسماء المجموعات
 * والوثائق. الحالات المعروفة رمز، وما عداها internal_error، والسبب في السجل.
 */
vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: { verifyIdToken: async () => ({ uid: 'owner' }) },
}));

vi.mock('@/src/lib/company-builder/engine', () => ({
  getCompany: async () => {
    throw new Error('companies/c1: permission denied for project kalmeron');
  },
  updateCompany: async () => {},
  deleteCompany: async () => {},
}));

vi.mock('@/src/lib/logger', () => {
  const stub: any = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
  stub.child = () => stub;
  return { logger: stub };
});

describe('GET /api/company/[id]', () => {
  it('answers internal_error instead of the Firestore message', async () => {
    const { GET } = await import('@/app/api/company/[id]/route');
    const res = await GET(
      new Request('http://localhost/api/company/c1', { headers: { Authorization: 'Bearer token' } }) as never,
      { params: Promise.resolve({ id: 'c1' }) },
    );
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('internal_error');
    expect(JSON.stringify(body)).not.toContain('permission denied');
  });
});
