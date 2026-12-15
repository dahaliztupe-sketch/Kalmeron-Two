// ts-nocheck: reason=complex integration patterns; scheduled for typed refactor
// @ts-nocheck
/**
 * Workspaces (Phase 8). Firestore layout:
 *   workspaces/{wid}                       — { name, ownerUid, createdAt }
 *   workspaces/{wid}/members/{uid}         — { role, addedAt, addedBy }
 *
 * Roles: 'owner' | 'finance' | 'ops' | 'viewer'
 *   - owner: full control; only owner can add/remove members
 *   - finance/ops: can read all + write within their scope
 *   - viewer: read-only
 *
 * A user with no workspace is auto-given a personal "Default" workspace
 * on first call to `ensureDefaultWorkspace(uid)`.
 */
import { adminDb } from '@/src/lib/firebase-admin';
import type { Query, CollectionReference, DocumentSnapshot } from 'firebase-admin/firestore';

export type WorkspaceRole = 'owner' | 'finance' | 'ops' | 'viewer';

export interface Workspace {
  id: string;
  name: string;
  ownerUid: string;
  createdAt?: unknown;
}

export interface WorkspaceMember {
  uid: string;
  role: WorkspaceRole;
  addedAt?: unknown;
  addedBy?: string;
}

export async function ensureDefaultWorkspace(uid: string): Promise<Workspace> {
  if (!adminDb?.collection) throw new Error('firestore_unavailable');
  const existing = await listUserWorkspaces(uid);
  if (existing.length > 0) return existing[0];
  const ref = await adminDb.collection('workspaces').add({
    name: 'مساحتي الافتراضية',
    ownerUid: uid,
    createdAt: new Date(),
  });
  await ref.collection('members').doc(uid).set({
    role: 'owner',
    addedAt: new Date(),
    addedBy: uid,
  });
  return { id: ref.id, name: 'مساحتي الافتراضية', ownerUid: uid };
}

export async function listUserWorkspaces(uid: string): Promise<Workspace[]> {
  if (!adminDb?.collection) return [];
  // Two paths: workspaces I own + workspaces where I appear as a member.
  // Firestore doesn't natively support cross-collection-group + parent lookup
  // in one query, so use a CG read on `members` then load parents.
  const memberSnap = await adminDb
    .collectionGroup('members')
    .where('__name__', '>=', '')
    .get()
    .catch(() => null);
  if (!memberSnap) return [];
  const ids = new Set<string>();
  memberSnap.forEach((d: unknown) => {
    if (d.id !== uid) return;
    const parent = d.ref.parent.parent;
    if (parent) ids.add(parent.id);
  });
  if (ids.size === 0) return [];
  const out: Workspace[] = [];
  for (const id of ids) {
    const w = await adminDb.collection('workspaces').doc(id).get();
    if (w.exists) out.push({ id: w.id, ...(w.data() as unknown) });
  }
  return out.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}

export async function getMemberRole(workspaceId: string, uid: string): Promise<WorkspaceRole | null> {
  if (!adminDb?.collection) return null;
  const m = await adminDb.collection('workspaces').doc(workspaceId).collection('members').doc(uid).get();
  if (!m.exists) return null;
  return (m.data() as unknown)?.role || 'viewer';
}

/**
 * Hard cap to prevent unbounded reads if a workspace ever grows beyond
 * intended limits. The Pro tier cap is 25 members; Enterprise is bespoke
 * but never exceeds 500 in current contracts.
 */
const LIST_MEMBERS_HARD_CAP = 500;

/**
 * أعضاء مساحة معيّنة، بشرط أن يكون الطالب عضواً فيها.
 *
 * كان المعرّف وحده كافياً: أي حساب مسجَّل يقرأ أعضاء أي مساحة يملك معرّفها،
 * لأن الدالة ما كانت تسأل من يقرأ. معرّف المساحة يظهر في الروابط وسجلات
 * التدقيق، فالوصول إليه ليس عضوية.
 */
export async function listMembers(workspaceId: string, byUid: string): Promise<WorkspaceMember[]> {
  if (!adminDb?.collection) return [];
  const callerRole = await getMemberRole(workspaceId, byUid);
  if (!callerRole) throw new Error('forbidden');
  const snap = await adminDb
    .collection('workspaces')
    .doc(workspaceId)
    .collection('members')
    .limit(LIST_MEMBERS_HARD_CAP)
    .get();
  const out: WorkspaceMember[] = [];
  snap.forEach((d: unknown) => out.push({ uid: d.id, ...(d.data() as unknown) }));
  return out;
}

export async function addMember(opts: {
  workspaceId: string;
  byUid: string;
  uid: string;
  role: WorkspaceRole;
}): Promise<void> {
  if (!adminDb?.collection) throw new Error('firestore_unavailable');
  const callerRole = await getMemberRole(opts.workspaceId, opts.byUid);
  if (callerRole !== 'owner') throw new Error('forbidden');
  await adminDb
    .collection('workspaces')
    .doc(opts.workspaceId)
    .collection('members')
    .doc(opts.uid)
    .set({ role: opts.role, addedAt: new Date(), addedBy: opts.byUid });
}

export async function removeMember(opts: {
  workspaceId: string;
  byUid: string;
  uid: string;
}): Promise<{ revokedKeys: number }> {
  if (!adminDb?.collection) throw new Error('firestore_unavailable');
  const callerRole = await getMemberRole(opts.workspaceId, opts.byUid);
  if (callerRole !== 'owner') throw new Error('forbidden');
  if (opts.uid === opts.byUid) throw new Error('cannot_remove_self_owner');

  // المفاتيح تُقرأ قبل الدفعة، وتُلغى فيها مع حذف العضوية: عضو أُزيل ومفتاحه
  // ما زال يعمل هو عضو لم يُزل فعلاً. وثيقة `workspace_members` المسطّحة تُحذف
  // أيضاً، لأن `getUserRole` يقرأ منها ويعطي الدور من نسخة قديمة.
  const keys = await adminDb
    .collection('api_keys')
    .where('workspaceId', '==', opts.workspaceId)
    .where('ownerId', '==', opts.uid)
    .get();
  const live = keys.docs.filter((d: { data: () => Record<string, unknown> }) => !d.data()?.revokedAt);

  const batch = adminDb.batch();
  batch.delete(adminDb.collection('workspaces').doc(opts.workspaceId).collection('members').doc(opts.uid));
  batch.delete(adminDb.collection('workspace_members').doc(`${opts.workspaceId}_${opts.uid}`));
  for (const key of live) {
    batch.update(key.ref, {
      revokedAt: new Date(),
      revokedBy: opts.byUid,
      revokedReason: 'member_removed',
    });
  }
  await batch.commit();
  return { revokedKeys: live.length };
}

// ---------- Audit log ----------

export interface AuditEntry {
  workspaceId?: string | null;
  userId: string;
  action: string;        // e.g. 'agent.restart', 'action.approve', 'member.add'
  target?: string | null;
  details?: Record<string, unknown>;
}

export async function recordAudit(entry: AuditEntry): Promise<void> {
  if (!adminDb?.collection) return;
  try {
    await adminDb.collection('audit_log').add({
      ...entry,
      details: entry.details || {},
      timestamp: new Date(),
    });
  } catch {
    /* silent — audit must never throw */
  }
}

export async function listAudit(opts: {
  workspaceId?: string;
  limit?: number;
}): Promise<unknown[]> {
  if (!adminDb?.collection) return [];
  let q: Query | CollectionReference = adminDb.collection('audit_log');
  if (opts.workspaceId) q = q.where('workspaceId', '==', opts.workspaceId);
  const snap = await q.limit(opts.limit || 100).get().catch(() => null);
  if (!snap || snap.empty) return [];
  const rows: Array<{ id: string; timestamp?: { _seconds?: number }; [key: string]: unknown }> = [];
  snap.forEach((d: DocumentSnapshot) => rows.push({ id: d.id, ...d.data() as Record<string, unknown> }));
  rows.sort((a, b) => (b.timestamp?._seconds || 0) - (a.timestamp?._seconds || 0));
  return rows;
}
