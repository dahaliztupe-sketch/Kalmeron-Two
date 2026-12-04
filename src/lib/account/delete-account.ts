import { adminDb, adminAuth } from '@/src/lib/firebase-admin';

/** Top-level collections whose documents carry a `userId` field (see firestore.rules). */
export const USER_FIELD_COLLECTIONS = [
  'validated_plans',
  'ideas',
  'business_plans',
  'chat_history',
  'user_memory',
  'saved_companies',
  'mistakes_viewed',
  'personas',
  'market_experiments',
  'feedbacks',
];
/** Top-level collections keyed by the uid as document id. */
export const USER_DOC_COLLECTIONS = ['user_credits', 'runway_snapshots', 'company_workspaces'];

const PAGE = 400;
const MAX_PAGES = 10;

/**
 * Erases every saved document owned by the user: the `userId`-keyed collections above,
 * the uid-keyed documents, and the whole users/{uid} tree with its subcollections.
 * Does NOT touch: the Firebase Auth account, the append-only consent ledger, audit logs,
 * the account_deletions ledger, or backups (legal/security records).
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
  await adminDb.recursiveDelete(adminDb.collection('users').doc(userId));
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
