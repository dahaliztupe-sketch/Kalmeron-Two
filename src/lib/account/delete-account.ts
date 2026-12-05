import { adminDb, adminAuth } from '@/src/lib/firebase-admin';
import { USER_FIELD_COLLECTIONS, USER_DOC_COLLECTIONS, USER_TREE_COLLECTION } from '@/src/lib/account/user-data-map';

// Re-exported so callers (app/api/user/delete) keep one import site; the list itself
// lives in user-data-map.ts, shared with the data export.
export { USER_FIELD_COLLECTIONS, USER_DOC_COLLECTIONS };

const PAGE = 400;
const MAX_PAGES = 10;

/**
 * Erases every saved document owned by the user: the `userId`-keyed collections and the
 * uid-keyed documents listed in user-data-map.ts, and the whole users/{uid} tree with its
 * subcollections.
 * Does NOT touch: the Firebase Auth account, the append-only consent ledger, audit logs,
 * the account_deletions ledger, credit_transactions / fawry_orders (financial records),
 * workspace-owned data, or backups (legal/security records).
 *
 * If any collection still has documents after the page limit, `complete` is false and the
 * caller must let the user retry instead of proceeding to delete the auth account.
 */
export async function deleteUserData(userId: string): Promise<{ complete: boolean }> {
  let complete = true;
  for (const col of USER_FIELD_COLLECTIONS) {
    let pages = 0;
    for (;;) {
      const snap = await adminDb.collection(col).where('userId', '==', userId).limit(PAGE).get();
      if (snap.empty) break;
      await Promise.all(snap.docs.map((d) => d.ref.delete()));
      if (snap.size < PAGE) break;
      if (++pages >= MAX_PAGES) {
        complete = false;
        break;
      }
    }
  }
  for (const col of USER_DOC_COLLECTIONS) await adminDb.collection(col).doc(userId).delete();
  await adminDb.recursiveDelete(adminDb.collection(USER_TREE_COLLECTION).doc(userId));
  return { complete };
}

/**
 * Full right-to-erasure: wipes the saved data first, and only when nothing is left
 * deletes the Firebase Auth account itself. Refuses to orphan data behind a dead
 * login: an incomplete wipe keeps the auth account so the user can retry.
 */
export async function deleteAccountFully(userId: string): Promise<{ complete: boolean }> {
  const { complete } = await deleteUserData(userId);
  if (!complete) return { complete };
  await adminAuth.deleteUser(userId);
  return { complete: true };
}
