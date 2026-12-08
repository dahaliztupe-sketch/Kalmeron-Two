import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextResponse } from 'next/server';

/**
 * ترحيل المحافظ عند الطلب.
 *
 * المسار الجديد هو السطح الوحيد الذي يمكن أن يكتب الترحيل في وقته، فيجب أن
 * يُثبت ثلاثة أشياء قبل أن يُنشر: أنه لا يعمل بلا مفتاح cron، وأنه لا يكتب
 * بلا `dryRun=0` صريح، وأن ردّه وسطر سجله مجاميع فقط بلا معرّف مستخدم.
 */

const calls: { dryRun?: boolean; migrate?: boolean }[] = [];

vi.mock('@/src/lib/billing/reconcile-wallets', () => ({
  reconcileStaleWallets: async (opts: { dryRun?: boolean; migrate?: boolean } = {}) => {
    calls.push(opts);
    return {
      scanned: 9,
      changed: 1,
      clamped: 0,
      written: opts.dryRun === false ? 1 : 0,
      wouldWrite: 1,
      migrated: 1,
      dryRun: opts.dryRun !== false,
      pages: 1,
      legacy: { wallets: 1, credits: 2865, activeWallets: 1, sample: [] },
    };
  },
}));

const logged: Record<string, unknown>[] = [];
vi.mock('@/src/lib/logger', () => ({
  logger: {
    info: (line: Record<string, unknown>) => logged.push(line),
    warn: () => {},
    error: () => {},
  },
}));

function req(query: string, auth?: string) {
  return {
    headers: new Headers(auth ? { Authorization: auth } : {}),
    nextUrl: new URL(`https://kalmeron.test/api/cron/wallet-migrate${query}`),
  } as never;
}

async function body(res: NextResponse) {
  return (await res.json()) as Record<string, unknown>;
}

describe('POST /api/cron/wallet-migrate', () => {
  const original = process.env.CRON_SECRET;

  beforeEach(() => {
    process.env.CRON_SECRET = 'cron-secret-for-test';
    calls.length = 0;
    logged.length = 0;
  });

  it('refuses without the cron secret and touches no wallet', async () => {
    const { POST } = await import('@/app/api/cron/wallet-migrate/route');
    const res = await POST(req('?migrate=1&dryRun=0'));
    expect(res.status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('refuses a wrong secret', async () => {
    const { POST } = await import('@/app/api/cron/wallet-migrate/route');
    const res = await POST(req('?migrate=1&dryRun=0', 'Bearer nope'));
    expect(res.status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('refuses to run without migrate=1', async () => {
    const { POST } = await import('@/app/api/cron/wallet-migrate/route');
    const res = await POST(req('?dryRun=0', 'Bearer cron-secret-for-test'));
    expect(res.status).toBe(400);
    expect(calls).toEqual([]);
  });

  it('defaults to a dry run when dryRun is absent', async () => {
    const { POST } = await import('@/app/api/cron/wallet-migrate/route');
    const res = await POST(req('?migrate=1', 'Bearer cron-secret-for-test'));
    expect(res.status).toBe(200);
    expect(calls).toEqual([{ dryRun: true, migrate: true }]);
  });

  it('writes only on an explicit dryRun=0', async () => {
    const { POST } = await import('@/app/api/cron/wallet-migrate/route');
    const res = await POST(req('?migrate=1&dryRun=0', 'Bearer cron-secret-for-test'));
    expect(res.status).toBe(200);
    expect(calls).toEqual([{ dryRun: false, migrate: true }]);
  });

  it('returns aggregates only, with no user identifier in the body or the log line', async () => {
    const { POST } = await import('@/app/api/cron/wallet-migrate/route');
    const res = await POST(req('?migrate=1', 'Bearer cron-secret-for-test'));
    const json = JSON.stringify(await body(res));
    expect(json).not.toMatch(/uid|email|@/i);
    expect(JSON.stringify(logged)).not.toMatch(/uid|email|@/i);
    expect(logged[0]).toMatchObject({ msg: 'cron_wallet_migrate', dryRun: true });
  });

  it('does not answer GET', async () => {
    const { GET } = await import('@/app/api/cron/wallet-migrate/route');
    const res = await GET();
    expect(res.status).toBe(405);
  });

  it('restores the secret', () => {
    if (original === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original;
    expect(true).toBe(true);
  });
});
