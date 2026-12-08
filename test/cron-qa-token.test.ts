import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * أدوات الإثبات المؤقتة: التوكن يُصنع لهوية اختبار واحدة من الإعداد، والطلب لا
 * يستطيع تسمية uid، ولا يُصدر توكناً لحساب مشرف منصة، ولا يُسجَّل التوكّن نفسه.
 */

const minted: string[] = [];
vi.mock('@/src/lib/firebase-admin', () => ({
  adminAuth: {
    createCustomToken: async (uid: string) => {
      minted.push(uid);
      return `token-for-${uid}`;
    },
  },
}));

const logged: Record<string, unknown>[] = [];
vi.mock('@/src/lib/logger', () => ({
  logger: {
    info: (line: Record<string, unknown>) => logged.push(line),
    warn: (line: Record<string, unknown>) => logged.push(line),
    error: (line: Record<string, unknown>) => logged.push(line),
  },
}));

const QA_UID = 'qa-harness-kalmeron-two';
const OWNER_UID = 'OAj01kMhSMbEer2I8ZBmN9MlnYu2';

function req(query: string, auth = 'Bearer cron-secret-for-test') {
  return {
    headers: new Headers({ Authorization: auth }),
    nextUrl: new URL(`https://kalmeron.test/api/cron/qa-token${query}`),
  } as never;
}

describe('POST /api/cron/qa-token', () => {
  beforeEach(() => {
    process.env.CRON_SECRET = 'cron-secret-for-test';
    process.env.QA_TEST_UID = QA_UID;
    process.env.PLATFORM_ADMIN_UIDS = OWNER_UID;
    minted.length = 0;
    logged.length = 0;
  });

  it('refuses without the cron secret and mints nothing', async () => {
    const { POST } = await import('@/app/api/cron/qa-token/route');
    const res = await POST(req('?purpose=proof', 'Bearer nope'));
    expect(res.status).toBe(401);
    expect(minted).toEqual([]);
  });

  it('refuses when the harness is not configured', async () => {
    delete process.env.QA_TEST_UID;
    const { POST } = await import('@/app/api/cron/qa-token/route');
    const res = await POST(req('?purpose=proof'));
    expect(res.status).toBe(503);
    expect(minted).toEqual([]);
  });

  it('refuses to mint for a platform admin uid', async () => {
    process.env.QA_TEST_UID = OWNER_UID;
    const { POST } = await import('@/app/api/cron/qa-token/route');
    const res = await POST(req('?purpose=proof'));
    expect(res.status).toBe(409);
    expect(minted).toEqual([]);
  });

  it('ignores any uid the request tries to name', async () => {
    const { POST } = await import('@/app/api/cron/qa-token/route');
    await POST(req('?purpose=proof&uid=someone-else'));
    expect(minted).toEqual([QA_UID]);
  });

  it('logs the purpose and the uid, never the token', async () => {
    const { POST } = await import('@/app/api/cron/qa-token/route');
    const res = await POST(req('?purpose=stream-abort-proof'));
    const body = (await res.json()) as { token: string; mintId: string };
    expect(body.token).toBe(`token-for-${QA_UID}`);
    const line = logged.find((l) => l.msg === 'qa_token_minted');
    expect(line).toMatchObject({ uid: QA_UID, purpose: 'stream-abort-proof', used: false });
    expect(JSON.stringify(logged)).not.toContain('token-for-');
  });

  it('records that a mint was used', async () => {
    const { POST } = await import('@/app/api/cron/qa-token/route');
    const res = await POST(req('?confirm=mint-123'));
    expect(res.status).toBe(200);
    expect(logged.find((l) => l.msg === 'qa_token_used')).toMatchObject({ mintId: 'mint-123', uid: QA_UID });
    expect(minted).toEqual([]);
  });

  it('does not answer GET', async () => {
    const { GET } = await import('@/app/api/cron/qa-token/route');
    expect((await GET()).status).toBe(405);
  });
});
