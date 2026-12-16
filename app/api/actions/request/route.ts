import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/src/lib/firebase-admin';
import { requestAction } from '@/src/ai/actions/registry';
import { rateLimit } from '@/src/lib/security/rate-limit';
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
 * الطلب يُخزَّن كوثيقة: `input` كان يمرّ كما جاء بلا سقف حجم ولا شكل، ورسالة
 * الخطأ كانت تُعاد للعميل كما هي. السقف هنا 20 كيلوبايت من JSON، والخطأ رمز.
 */
const MAX_INPUT_BYTES = 20_000;
const MAX_RATIONALE_CHARS = 500;

function failureCode(e: unknown): string {
  const message = e instanceof Error ? e.message : '';
  if (message === 'unknown_action') return 'unknown_action';
  if (message === 'firestore_unavailable') return 'service_unavailable';
  return 'request_failed';
}

export async function POST(req: NextRequest) {
  const userId = await authedUserId(req);
  if (!userId) return NextResponse.json({ error: 'auth_required' }, { status: 401 });

  const rl = rateLimit(req, { limit: 20, windowMs: 60_000, userId, scope: 'action-request' });
  if (!rl.success) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

  let body: Record<string, unknown>;
  try {
    body = await req.json() as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  const { actionId, input, rationale } = body;
  if (typeof actionId !== 'string' || !actionId) {
    return NextResponse.json({ error: 'actionId_required' }, { status: 400 });
  }

  const safeInput = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  if (Buffer.byteLength(JSON.stringify(safeInput), 'utf8') > MAX_INPUT_BYTES) {
    return NextResponse.json({ error: 'input_too_large', maxBytes: MAX_INPUT_BYTES }, { status: 413 });
  }
  const safeRationale =
    typeof rationale === 'string' ? rationale.slice(0, MAX_RATIONALE_CHARS) : undefined;

  try {
    const r = await requestAction({
      userId,
      actionId,
      input: safeInput,
      rationale: safeRationale,
      requestedBy: 'user',
    });
    return NextResponse.json({ ok: true, ...r });
  } catch (e: unknown) {
    const code = failureCode(e);
    logger.warn({
      event: 'action_request_failed',
      code,
      actionId,
      userId,
      error: e instanceof Error ? e.message : 'unknown_error',
    });
    return NextResponse.json({ error: code }, { status: code === 'unknown_action' ? 400 : 502 });
  }
}
