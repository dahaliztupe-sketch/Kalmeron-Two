import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/src/lib/firebase-admin';
import { listInbox, decideAction, listActions } from '@/src/ai/actions/registry';
import { recordAudit } from '@/src/lib/workspaces/workspaces';
import { rateLimit, rateLimitResponse } from '@/src/lib/security/rate-limit';
import { logger } from '@/src/lib/logger';

export const runtime = 'nodejs';

async function authedUserId(req: NextRequest): Promise<string | null> {
  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(auth.split(' ')[1]!);
    return decoded.uid || null;
  } catch {
    return null;
  }
}

/**
 * رسالة الخطأ لا تُعاد للعميل: `decideAction` ترمي `forbidden` و`action_not_found`
 * و`already_<status>`، وأي خطأ Firestore يرمي مساراً وأسماء مجموعات. الرمز
 * للعميل، والسبب للسجل.
 */
function failureCode(e: unknown): string {
  const message = e instanceof Error ? e.message : '';
  if (message === 'action_not_found') return 'action_not_found';
  if (message === 'forbidden') return 'forbidden';
  if (message.startsWith('already_')) return message;
  if (message === 'firestore_unavailable') return 'service_unavailable';
  return 'request_failed';
}

export async function GET(req: NextRequest) {
  const rl = rateLimit(req, { limit: 60, windowMs: 60_000 });
  if (!rl.success) return rateLimitResponse();

  const userId = await authedUserId(req);
  if (!userId) return NextResponse.json({ error: 'auth_required' }, { status: 401 });

  const status = new URL(req.url).searchParams.get('status') ?? undefined;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const items = await listInbox(userId, status as any);
  type InboxRow = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const safe = (items as InboxRow[]).map((r) => ({
    id: r.id,
    actionId: r.actionId,
    label: r.label,
    input: r.input,
    rationale: r.rationale,
    requestedBy: r.requestedBy,
    status: r.status,
    result: r.result || null,
    error: r.error || null,
    createdAt: r.createdAt?._seconds ? r.createdAt._seconds * 1000 : null,
    decidedAt: r.decidedAt?._seconds ? r.decidedAt._seconds * 1000 : null,
  }));
  return NextResponse.json({ items: safe, registry: listActions() });
}

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, { limit: 30, windowMs: 60_000 });
  if (!rl.success) return rateLimitResponse();

  const userId = await authedUserId(req);
  if (!userId) return NextResponse.json({ error: 'auth_required' }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await req.json() as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  const { actionDocId, decision, editedInput } = body;
  if (
    typeof actionDocId !== 'string' ||
    !actionDocId ||
    (decision !== 'approve' && decision !== 'reject')
  ) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }

  try {
    const r = await decideAction({ userId, actionDocId, decision, editedInput });
    await recordAudit({
      userId,
      action: decision === 'approve' ? 'action.approve' : 'action.reject',
      target: actionDocId,
      details: { status: r.status, error: r.error || null },
    });
    return NextResponse.json({ ok: true, ...r });
  } catch (e: unknown) {
    const code = failureCode(e);
    logger.warn({
      event: 'action_decision_failed',
      code,
      actionDocId,
      userId,
      error: e instanceof Error ? e.message : 'unknown_error',
    });
    const status = code === 'forbidden' ? 403 : code === 'service_unavailable' ? 503 : 400;
    return NextResponse.json({ error: code }, { status });
  }
}
