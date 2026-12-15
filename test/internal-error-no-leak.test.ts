import { describe, it, expect, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

/**
 * خطأ داخلي لا يُسرّب رسالته إلى المستخدم.
 *
 * الردّ كان يحمل `err.message` كما هو، وقد يحمل مسار مستند أو معرّفاً داخلياً أو
 * تفصيلاً عن البنية. السطر يبقى في السجل والتدقيق، والردّ يقول خطأ غير متوقع
 * ومعرّف الطلب فقط.
 */
vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: { verifyIdToken: vi.fn(async () => ({ uid: 'user-1' })) },
}));

describe('internal error responses', () => {
  it('does not echo the internal message', async () => {
    const { guardedRoute } = await import('@/src/lib/security/route-guard');
    const handler = guardedRoute(
      async () => {
        throw new Error('workspace_members/ws_1_user_1: permission denied for project x');
      },
      { requireAuth: true },
    );
    const req = new NextRequest(new URL('http://localhost/api/test'), {
      method: 'GET',
      headers: { authorization: 'Bearer token' },
    });
    const res = await handler(req);
    expect(res.status).toBe(500);
    const body = await (res as NextResponse).json();
    expect(JSON.stringify(body)).not.toContain('permission denied');
    expect(body.error).toBe('internal_error');
    expect(typeof body.requestId).toBe('string');
  });
});
