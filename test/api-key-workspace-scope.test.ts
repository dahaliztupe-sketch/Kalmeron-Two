import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
import { NextRequest, NextResponse } from 'next/server';

/**
 * مفتاح ورشة لا يعمل في ورشة أخرى.
 *
 * `workspaceId` يُقرأ من الجسم أو الاستعلام قبل أن يُقرأ من المفتاح، وفحص
 * `api_key` كان يفحص النطاق فقط. مفتاح مشروع لورشة المهاجم، بنطاق
 * `workspace:write`، كان يكتب في ورشة الضحية بمجرد تسميتها في الطلب.
 */
vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: { verifyIdToken: vi.fn(async () => ({ uid: 'user-1' })) },
}));

const key = { ok: true, ownerId: 'attacker', scopes: ['workspace:write'], workspaceId: 'ws-attacker' };
vi.mock('@/src/lib/security/api-keys', () => ({
  verifyApiKey: vi.fn(async () => key),
}));

function makeReq(body: unknown) {
  return new NextRequest(new URL('http://localhost/api/test'), {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', authorization: 'Bearer kal_live_test' },
  });
}

describe('API key workspace scoping', () => {
  it('refuses a key acting on another workspace', async () => {
    const { guardedRoute } = await import('@/src/lib/security/route-guard');
    const handler = guardedRoute(async () => NextResponse.json({ ok: true }), {
      schema: z.object({ workspaceId: z.string() }),
      requireAuth: true,
      requirePermission: 'workspace:write',
    });
    const res = await handler(makeReq({ workspaceId: 'ws-victim' }));
    expect(res.status).toBe(403);
  });

  it('allows the key inside its own workspace', async () => {
    const { guardedRoute } = await import('@/src/lib/security/route-guard');
    const handler = guardedRoute(async () => NextResponse.json({ ok: true }), {
      schema: z.object({ workspaceId: z.string() }),
      requireAuth: true,
      requirePermission: 'workspace:write',
    });
    const res = await handler(makeReq({ workspaceId: 'ws-attacker' }));
    expect(res.status).toBe(200);
  });

  it('refuses a key with no workspace at all', async () => {
    key.workspaceId = null as unknown as string;
    const { guardedRoute } = await import('@/src/lib/security/route-guard');
    const handler = guardedRoute(async () => NextResponse.json({ ok: true }), {
      schema: z.object({ workspaceId: z.string() }),
      requireAuth: true,
      requirePermission: 'workspace:write',
    });
    const res = await handler(makeReq({ workspaceId: 'ws-victim' }));
    expect(res.status).toBe(403);
  });
});
