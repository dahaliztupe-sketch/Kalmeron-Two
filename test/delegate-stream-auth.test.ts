import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';

/**
 * GET /api/delegate/stream كان يقبل اتصالاً مجهولاً (userId = 'guest') ويسمح
 * بالاشتراك في القناة `all`، أي بثّ أحداث تفويض كل المستخدمين لأي زائر، مع
 * ترويسة CORS مفتوحة. هذه الاختبارات تثبّت الحدود الجديدة.
 */

const verifyIdToken = vi.fn();
vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: { verifyIdToken: (...args: unknown[]) => verifyIdToken(...args) },
}));

vi.mock('@/src/ai/organization/delegation/engine', () => ({
  delegationBus: new EventEmitter(),
}));

const ADMIN_UID = 'platform-admin-uid';
const USER_UID = 'signed-in-user-uid';

function req(query: string) {
  return { nextUrl: new URL(`https://kalmeron.test/api/delegate/stream${query}`) } as never;
}

async function loadRoute() {
  return import('@/app/api/delegate/stream/route');
}

describe('GET /api/delegate/stream', () => {
  beforeEach(() => {
    process.env.PLATFORM_ADMIN_UIDS = ADMIN_UID;
    verifyIdToken.mockReset();
    verifyIdToken.mockImplementation(async (token: unknown) => {
      if (token === 'good-user') return { uid: USER_UID };
      if (token === 'good-admin') return { uid: ADMIN_UID };
      throw new Error('invalid token');
    });
  });

  it('refuses an anonymous request with 401', async () => {
    const { GET } = await loadRoute();
    const res = await GET(req('?traceId=dlg_1_abc'));
    expect(res.status).toBe(401);
  });

  it('refuses an invalid token with 401', async () => {
    const { GET } = await loadRoute();
    const res = await GET(req('?traceId=dlg_1_abc&token=nope'));
    expect(res.status).toBe(401);
  });

  it('requires an explicit traceId', async () => {
    const { GET } = await loadRoute();
    const res = await GET(req('?token=good-user'));
    expect(res.status).toBe(400);
  });

  it('refuses the all channel for a normal signed-in user', async () => {
    const { GET } = await loadRoute();
    const res = await GET(req('?traceId=all&token=good-user'));
    expect(res.status).toBe(403);
  });

  it('serves one trace to a signed-in user without a wildcard CORS header', async () => {
    const { GET } = await loadRoute();
    const res = await GET(req('?traceId=dlg_1_abc&token=good-user'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    await res.body?.cancel();
  });

  it('lets a platform admin subscribe to the all channel', async () => {
    const { GET } = await loadRoute();
    const res = await GET(req('?traceId=all&token=good-admin'));
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    await res.body?.cancel();
  });
});
