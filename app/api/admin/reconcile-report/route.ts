/**
 * Admin endpoint - what the wallet reconcile would do, read only.
 *
 * 🔒 Platform admin only (PLATFORM_ADMIN_UIDS). Feeds /admin/reconcile.
 *
 * Read-only by construction: it calls `summarizeStaleWallets`, which has no
 * batch, no commit and no migrate path. Nothing here can move a balance, so a
 * page refresh is not a write. The numbers match what the nightly run logs, so
 * a page view and a runtime log line can be compared directly instead of
 * trusting one of them.
 */
import { NextRequest, NextResponse } from 'next/server';
import { summarizeStaleWallets } from '@/src/lib/billing/reconcile-wallets';
import { requirePlatformAdmin } from '@/src/lib/security/require-admin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const admin = await requirePlatformAdmin(req);
  if (admin instanceof Response) return admin;
  try {
    const summary = await summarizeStaleWallets();
    return NextResponse.json(
      { ...summary, generatedAt: new Date().toISOString() },
      { headers: { 'Cache-Control': 'private, max-age=15' } },
    );
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'failed' },
      { status: 500 },
    );
  }
}
