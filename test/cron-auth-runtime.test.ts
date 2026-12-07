import { describe, it, expect, vi } from 'vitest';

/**
 * المصادقة على مهام cron مُختبَرة نصياً في test/cron-auth.test.ts، وهذا اختبار
 * مختلف: يستورد كل مسار ويستدعيه فعلاً. الفرق يهم لأن النص قد يحمل الفحص
 * والمسار قد ينفّذ عملاً قبله، أو يردّ 200 على غريب.
 *
 * ما يثبته: كل مسار يرفض بلا سرّ (503) وبسرّ خاطئ (401) عند التشغيل، لا في
 * النص فقط. ما لا يثبته: أن العمل لا يبدأ قبل الفحص، لذا تُحقن التبعيات
 * الثقيلة هنا حتى لا يصل أي مسار إلى الشبكة أثناء الاختبار.
 */

vi.mock('@/src/lib/firebase-admin', () => ({
  adminDb: {},
  adminAuth: {},
}));
vi.mock('@/src/lib/logger', () => {
  const stub: any = {
    info: () => {},
    warn: () => {},
    error: () => {},
    debug: () => {},
    trace: () => {},
  };
  stub.child = () => stub;
  return { logger: stub };
});

const routes: Record<string, () => Promise<any>> = {
  'aggregate-costs': () => import('@/app/api/cron/aggregate-costs/route'),
  'consolidate-skills': () => import('@/app/api/cron/consolidate-skills/route'),
  'daily-brief': () => import('@/app/api/cron/daily-brief/route'),
  'firestore-backup': () => import('@/app/api/cron/firestore-backup/route'),
  'health-probe': () => import('@/app/api/cron/health-probe/route'),
  'opportunity-alerts': () => import('@/app/api/cron/opportunity-alerts/route'),
  'purge-turn-costs': () => import('@/app/api/cron/purge-turn-costs/route'),
  'reset-credits': () => import('@/app/api/cron/reset-credits/route'),
  'restore-drill': () => import('@/app/api/cron/restore-drill/route'),
  'runway-alerts': () => import('@/app/api/cron/runway-alerts/route'),
  'weekly-okr': () => import('@/app/api/cron/weekly-okr/route'),
  'weekly-planning': () => import('@/app/api/cron/weekly-planning/route'),
  'weekly-review': () => import('@/app/api/cron/weekly-review/route'),
};

function request(auth?: string) {
  const headers = new Headers(auth ? { Authorization: auth } : {});
  return { headers, nextUrl: new URL('http://localhost/api/cron/x') } as never;
}

describe('cron routes at runtime', () => {
  const original = process.env.CRON_SECRET;

  it('every cron route rejects a stranger when the secret is unset', async () => {
    delete process.env.CRON_SECRET;
    for (const [name, load] of Object.entries(routes)) {
      const mod = await load();
      const res = await mod.GET(request('Bearer whatever'));
      expect([401, 503], name + ' answered ' + res.status + ' with no CRON_SECRET').toContain(res.status);
    }
  });

  it('every cron route rejects a wrong bearer', async () => {
    process.env.CRON_SECRET = 'runtime-secret';
    try {
      for (const [name, load] of Object.entries(routes)) {
        const mod = await load();
        const res = await mod.GET(request('Bearer not-the-secret'));
        expect(res.status, name + ' answered ' + res.status + ' to a wrong bearer').toBe(401);
      }
    } finally {
      if (original === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = original;
    }
  });
});
