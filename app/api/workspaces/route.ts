import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/src/lib/firebase-admin';
import {
  ensureDefaultWorkspace,
  listUserWorkspaces,
  listMembers,
  addMember,
  removeMember,
  recordAudit,
  type WorkspaceRole,
} from '@/src/lib/workspaces/workspaces';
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
 * سبب الفشل يُكتب في السجل، لا في الرد. رسالة Firestore تحمل أسماء المجموعات
 * ووثائقها، ورسالة `addMember` تحمل `forbidden` التي تعني "لست مالكاً" — وهي
 * معلومة عن المساحة لا عن الطلب. الرد يحمل رمزاً ثابتاً يستطيع العميل عرضه.
 */
function failureCode(e: unknown): { code: string; status: number } {
  const message = e instanceof Error ? e.message : 'unknown_error';
  if (message === 'forbidden') return { code: 'forbidden', status: 403 };
  if (message === 'cannot_remove_self_owner') return { code: 'cannot_remove_self_owner', status: 400 };
  if (message === 'firestore_unavailable') return { code: 'service_unavailable', status: 503 };
  return { code: 'request_failed', status: 400 };
}

export async function GET(req: NextRequest) {
  const rl = rateLimit(req, { limit: 30, windowMs: 60_000 });
  if (!rl.success) return rateLimitResponse();

  const uid = await authedUserId(req);
  if (!uid) return NextResponse.json({ error: 'auth_required' }, { status: 401 });

  try {
    let workspaces = await listUserWorkspaces(uid);
    if (workspaces.length === 0) {
      const w = await ensureDefaultWorkspace(uid);
      workspaces = [w];
    }
    const wid = new URL(req.url).searchParams.get('workspaceId');
    // الأعضاء لا يُقرؤون بمعرّف المساحة وحده: العضوية هي ما يسمح، لا المعرّف.
    if (wid && !workspaces.some((w) => w.id === wid)) {
      return NextResponse.json({ error: 'not_a_member' }, { status: 403 });
    }
    const members = wid ? await listMembers(wid, uid) : [];
    return NextResponse.json({ workspaces, members });
  } catch (e: unknown) {
    logger.error({
      event: 'workspaces_list_failed',
      error: e instanceof Error ? e.message : 'unknown_error',
    });
    return NextResponse.json({ error: 'internal_error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, { limit: 15, windowMs: 60_000 });
  if (!rl.success) return rateLimitResponse();

  const uid = await authedUserId(req);
  if (!uid) return NextResponse.json({ error: 'auth_required' }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await req.json() as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  const { op, workspaceId, targetUid, role } = body;

  if (typeof workspaceId !== 'string' || !workspaceId) {
    return NextResponse.json({ error: 'workspaceId_required' }, { status: 400 });
  }

  try {
    if (op === 'invite_by_email') {
      // The member model is keyed by uid, which a founder does not know. Resolve
      // the email here so an invite is one field in the UI. Owner-only authority
      // is still enforced inside addMember.
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!email || !email.includes('@')) {
        return NextResponse.json({ error: 'email_required' }, { status: 400 });
      }
      const validRoles: WorkspaceRole[] = ['owner', 'finance', 'ops', 'viewer'];
      const safeRole: WorkspaceRole =
        typeof role === 'string' && validRoles.includes(role as WorkspaceRole)
          ? (role as WorkspaceRole)
          : 'viewer';
      let targetUid: string;
      try {
        const record = await adminAuth.getUserByEmail(email);
        targetUid = record.uid;
      } catch {
        // Do not distinguish "no such account" from other lookup failures in the
        // message; the caller only needs to know the invite did not go through.
        return NextResponse.json({ error: 'user_not_found' }, { status: 404 });
      }
      await addMember({ workspaceId, byUid: uid, uid: targetUid, role: safeRole });
      await recordAudit({
        workspaceId,
        userId: uid,
        action: 'member.invite',
        target: targetUid,
        details: { role: safeRole },
      });
      return NextResponse.json({ ok: true, uid: targetUid });
    }

    if (op === 'add_member') {
      if (typeof targetUid !== 'string' || !targetUid) {
        return NextResponse.json({ error: 'targetUid_required' }, { status: 400 });
      }
      const validRoles: WorkspaceRole[] = ['owner', 'finance', 'ops', 'viewer'];
      const safeRole: WorkspaceRole = (typeof role === 'string' && validRoles.includes(role as WorkspaceRole)) ? (role as WorkspaceRole) : 'viewer';
      await addMember({ workspaceId, byUid: uid, uid: targetUid, role: safeRole });
      await recordAudit({ workspaceId, userId: uid, action: 'member.add', target: targetUid, details: { role } });
    } else if (op === 'remove_member') {
      if (typeof targetUid !== 'string' || !targetUid) {
        return NextResponse.json({ error: 'targetUid_required' }, { status: 400 });
      }
      const removal = await removeMember({ workspaceId, byUid: uid, uid: targetUid });
      await recordAudit({
        workspaceId,
        userId: uid,
        action: 'member.remove',
        target: targetUid,
        details: { revokedKeys: removal.revokedKeys },
      });
    } else {
      return NextResponse.json({ error: 'unknown_op' }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (e: unknown) {
    const { code, status } = failureCode(e);
    logger.warn({
      event: 'workspace_op_failed',
      op: typeof op === 'string' ? op : 'unknown',
      workspaceId,
      error: e instanceof Error ? e.message : 'unknown_error',
    });
    return NextResponse.json({ error: code }, { status });
  }
}
