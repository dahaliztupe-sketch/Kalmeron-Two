import { NextResponse } from 'next/server';
import { guardedRoute } from '@/src/lib/security/route-guard';
import { adminDb } from '@/src/lib/firebase-admin';
import type { DocumentReference } from 'firebase-admin/firestore';
import { writeAudit, extractClientInfo } from '@/src/lib/audit/log';
import {
  USER_FIELD_COLLECTIONS,
  USER_DOC_COLLECTIONS,
  EXPORT_OWNER_FIELD_COLLECTIONS,
  USER_TREE_COLLECTION,
  EXPORT_ONLY_FIELD_COLLECTIONS,
  EXPORT_ONLY_DOC_COLLECTIONS,
} from '@/src/lib/account/user-data-map';

export const runtime = 'nodejs';

const PAGE = 300;
const MAX_PAGES = 10;

type ExportedDoc = { id: string } & Record<string, unknown>;

/**
 * Reads every document of a collection whose `field` equals the user, page by page.
 * Returns the documents and whether the page budget ran out (the export then says so
 * instead of silently shipping a partial copy).
 */
async function readWhere(collection: string, field: string, userId: string) {
  const docs: ExportedDoc[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const snap = await adminDb
      .collection(collection)
      .where(field, '==', userId)
      .limit(PAGE)
      .get();
    snap.docs.forEach((d) => docs.push({ id: d.id, ...(d.data() as Record<string, unknown>) }));
    if (snap.size < PAGE) return { docs, truncated: false };
  }
  return { docs, truncated: true };
}

/** Reads users/{uid} and every subcollection under it (preferences, notifications, memory...). */
async function readUserTree(userId: string) {
  const out: Record<string, unknown> = {};
  const root = adminDb.collection(USER_TREE_COLLECTION).doc(userId);
  const walk = async (ref: DocumentReference, path: string): Promise<void> => {
    const snap = await ref.get();
    if (!snap.exists) return;
    out[path] = { id: snap.id, ...(snap.data() ?? {}) };
    const subs = await ref.listCollections();
    for (const sub of subs) {
      const subSnap = await sub.get();
      out[`${path}/${sub.id}`] = subSnap.docs.map((d) => ({ id: d.id, ...(d.data() ?? {}) }));
      for (const child of subSnap.docs) {
        await walk(child.ref, `${path}/${sub.id}/${child.id}`);
      }
    }
  };
  await walk(root, USER_TREE_COLLECTION);
  return out;
}

/**
 * GET /api/account/export
 *
 * A complete copy of the user's data, built from the same map the deletion executor
 * uses (src/lib/account/user-data-map.ts) so the export and the wipe cannot disagree.
 * `truncated` names any collection that hit the page budget, so a partial copy is
 * never presented as complete.
 */
export const GET = guardedRoute(
  async ({ userId, req }) => {
    const data: Record<string, unknown> = {};
    const truncated: string[] = [];
    const failed: string[] = [];

    const collect = async (name: string, run: () => Promise<{ docs: ExportedDoc[]; truncated: boolean }>) => {
      try {
        const { docs, truncated: cut } = await run();
        data[name] = docs;
        if (cut) truncated.push(name);
      } catch {
        data[name] = [];
        failed.push(name);
      }
    };

    for (const col of USER_FIELD_COLLECTIONS) {
      await collect(col, () => readWhere(col, 'userId', userId!));
    }
    for (const col of [...USER_DOC_COLLECTIONS, ...EXPORT_ONLY_DOC_COLLECTIONS]) {
      try {
        const snap = await adminDb.collection(col).doc(userId!).get();
        data[col] = snap.exists ? [{ id: snap.id, ...(snap.data() ?? {}) }] : [];
      } catch {
        data[col] = [];
        failed.push(col);
      }
    }
    for (const col of EXPORT_OWNER_FIELD_COLLECTIONS) {
      await collect(col, async () => {
        const docs: ExportedDoc[] = [];
        let cut = false;
        for (const field of ['ownerId', 'userId', 'createdBy', 'creatorId']) {
          try {
            const r = await readWhere(col, field, userId!);
            docs.push(...r.docs);
            cut = cut || r.truncated;
          } catch {
            // field not present on this collection; try the next one
          }
        }
        const seen = new Set<string>();
        const unique = docs.filter((d) => (seen.has(d.id) ? false : seen.add(d.id)));
        return { docs: unique, truncated: cut };
      });
    }
    for (const col of EXPORT_ONLY_FIELD_COLLECTIONS) {
      await collect(col, () => readWhere(col, 'userId', userId!));
    }
    try {
      data[USER_TREE_COLLECTION] = await readUserTree(userId!);
    } catch {
      data[USER_TREE_COLLECTION] = {};
      failed.push(USER_TREE_COLLECTION);
    }

    writeAudit({
      actorId: userId, actorType: 'user', action: 'export', resource: 'account',
      success: true, ...extractClientInfo(req as unknown as Request),
    }).catch(() => {});

    return new NextResponse(
      JSON.stringify({ exportedAt: Date.now(), userId, truncated, failed, data }, null, 2),
      {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'content-disposition': `attachment; filename="kalmeron-export-${userId}.json"`,
        },
      }
    );
  },
  { requireAuth: true, rateLimit: { limit: 3, windowMs: 3600_000 } }
);
