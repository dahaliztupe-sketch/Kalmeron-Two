import { describe, it, expect, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

/**
 * مسار يعدّ الاستهلاك لا يمرّ بلا ورشة.
 *
 * `if (opts.checkQuota && workspaceId)` كان يتخطى فحص الحصة بالكامل حين يغيب
 * معرّف الورشة، فيُنفَّذ الطلب بلا عدّ وبلا حدّ. الغياب صار 400 صريحاً.
 */
vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: { verifyIdToken: vi.fn(async () => ({ uid: 'user-1' })) },
}));

describe('quota check without a workspace', () => {
  it('refuses the request instead of skipping the meter', async () => {
    const { guardedRoute } = await import('@/src/lib/security/route-guard');
    const handler = guardedRoute(async () => NextResponse.json({ ok: true }), {
      requireAuth: true,
      checkQuota: true,
    });
    const req = new NextRequest(new URL('http://localhost/api/test'), {
      method: 'GET',
      headers: { authorization: 'Bearer token' },
    });
    const res = await handler(req);
    expect(res.status).toBe(400);
  });
});
