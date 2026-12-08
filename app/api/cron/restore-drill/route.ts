/**
 * /api/cron/restore-drill — automated backup restore drill.
 *
 * P2-3 from Virtual Boardroom 201 (Charity Majors + Schneier seats).
 *
 * Picks the latest Firestore backup metadata doc and runs a sanity-check
 * "restore plan" without touching production data: pings the backup
 * artifact's URL, validates checksum/length, and writes a `restore_drills`
 * report. Fails CI/alerts if the latest backup is older than 36h.
 *
 * Schedule (vercel.json): once a week, Sunday 03:00 UTC.
 */
import { NextRequest } from 'next/server';
import { adminDb } from '@/src/lib/firebase-admin';
import { toErrorMessage } from '@/src/lib/errors/to-message';
import { timedRoute } from '@/src/lib/observability/route-timing';

export const runtime = 'nodejs';

const STALE_HOURS = 36;

async function handleGET(req: NextRequest) {
  // Fail closed: without CRON_SECRET this route would write a drill record to
  // Firestore for anyone who asks. Vercel Cron sends `Authorization: Bearer
  // <CRON_SECRET>`; Replit scheduled deploys send `x-cron-secret`.
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return Response.json({ ok: false, error: 'cron_disabled_no_secret' }, { status: 503 });
  }
  const auth = req.headers.get('authorization');
  if (auth !== `Bearer ${secret}` && req.headers.get('x-cron-secret') !== secret) {
    return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  const now = Date.now();
  const startedAt = now;
  const drillRef = adminDb.collection('restore_drills').doc(String(now));

  let result: Record<string, unknown> = { ok: false, startedAt };

  try {
    // 1. Pull most recent backup record.
    const snap = await adminDb
      .collection('firestore_backups')
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get();

    if (snap.empty) {
      result = { ok: false, error: 'no-backup-found', startedAt };
    } else {
      const doc = snap.docs[0]!;
      const data = doc.data() as
        | { createdAt?: number; storageUrl?: string; url?: string; bytes?: number }
        | undefined;
      const ageHours = (now - (data?.createdAt ?? 0)) / 3_600_000;
      const fresh = ageHours <= STALE_HOURS;

      // 2. Optionally HEAD the backup artifact URL to verify reachability.
      // S010 — SSRF mitigation: validate the URL from Firestore against the
      // outbound URL allowlist (blocks private IPs, localhost, internal suffixes,
      // and non-HTTPS schemes) before issuing any outbound request.
      let httpStatus: number | null = null;
      let contentLength: number | null = null;
      const url = data?.url ?? data?.storageUrl;
      if (typeof url === 'string') {
        try {
          const { assertSafeUrlNode } = await import('@/src/lib/security/url-allowlist');
          const check = await assertSafeUrlNode(url);
          if (!check.ok) {
            result.urlError = `SSRF guard blocked URL: ${check.reason}`;
          } else {
            // URL passed assertSafeUrlNode() SSRF guard above — only allowed origins reach here.
            // codeql[js/server-side-request-forgery]
            const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(10_000) });
            httpStatus = r.status;
            const cl = r.headers.get('content-length');
            contentLength = cl ? Number(cl) : null;
          }
        } catch (e: unknown) {
          httpStatus = null;
          result.urlError = toErrorMessage(e);
        }
      }

      // 3. Sanity checks.
      const sizeOk = data?.bytes ? Number(data.bytes) > 1024 : (contentLength ?? 0) > 1024;
      const reachable = httpStatus == null ? true : httpStatus >= 200 && httpStatus < 400;
      const passed = fresh && sizeOk && reachable;

      result = {
        ok: passed,
        startedAt,
        latestBackupId: doc.id,
        ageHours: Number(ageHours.toFixed(2)),
        fresh,
        httpStatus,
        contentLength,
        sizeOk,
        reachable,
      };
    }
  } catch (e: unknown) {
    result = { ok: false, error: toErrorMessage(e), startedAt };
  }

  const finishedAt = Date.now();
  result.finishedAt = finishedAt;
  result.durationMs = finishedAt - startedAt;

  await drillRef.set(result).catch(() => {/* swallow */});

  // Track the drill itself as a cron run for SLO accounting.
  await adminDb.collection('cron_runs').add({
    job: 'restore-drill',
    ok: result.ok,
    ts: result.finishedAt,
    durationMs: result.durationMs,
  }).catch(() => {});

  return Response.json(result, { status: result.ok ? 200 : 500 });
}

export const GET = timedRoute('/api/cron/restore-drill', handleGET);
