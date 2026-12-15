import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

/**
 * مسارات /api/admin تريد جلسة مسؤول، لا مفتاح API يملكه مسؤول.
 *
 * `verifyAuth` يعطي المفتاح هوية مالكه (`userId: ownerId`)، وفحص
 * `requirePlatformAdmin` كان يقرأ `userId` وحده. فمفتاح ورشة يملكه UID في
 * `PLATFORM_ADMIN_UIDS` كان يفتح كل مسارات الإدارة: مفتاح يُنسخ ويُشارك ولا
 * يمرّ بأي خطوة دخول.
 */
vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: { verifyIdToken: vi.fn(async () => ({ uid: 'admin-uid' })) },
}));

const keyState = { workspaceId: 'ws-1' as string | null };
vi.mock('@/src/lib/security/api-keys', () => ({
  verifyApiKey: vi.fn(async () => ({
    ok: true,
    ownerId: 'admin-uid',
    scopes: ['workspace:write'],
    workspaceId: keyState.workspaceId,
  })),
}));

function makeReq(auth: string) {
  return new NextRequest(new URL('http://localhost/api/admin/test'), {
    method: 'GET',
    headers: { authorization: auth },
  });
}

describe('platform admin routes', () => {
  beforeEach(() => {
    process.env.PLATFORM_ADMIN_UIDS = 'admin-uid';
  });

  it('refuses an API key owned by a platform admin', async () => {
    const { guardedRoute } = await import('@/src/lib/security/route-guard');
    const handler = guardedRoute(async () => NextResponse.json({ ok: true }), {
      requireAuth: true,
      requirePlatformAdmin: true,
    });
    const res = await handler(makeReq('Bearer kal_live_admin'));
    expect(res.status).toBe(403);
  });

  it('still allows the admin’s own session', async () => {
    const { guardedRoute } = await import('@/src/lib/security/route-guard');
    const handler = guardedRoute(async () => NextResponse.json({ ok: true }), {
      requireAuth: true,
      requirePlatformAdmin: true,
    });
    const res = await handler(makeReq('Bearer id-token'));
    expect(res.status).toBe(200);
  });
});
