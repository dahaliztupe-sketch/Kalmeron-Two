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
  // Uploaded document text and its embeddings (src/lib/rag/user-rag.ts). This is the
  // user's own file content, so it goes with the account.
  'rag_chunks',
  // Phone/handle registrations that map a number or channel id back to the account.
  'whatsapp_registrations',
  'channel_identities',
  // WhatsApp bot transcripts: the user's messages and the assistant's replies.
  'whatsapp_conversations',
  // Per-user counters, queued actions, support messages and behavioural events.
  'usage_daily',
  'action_requests',
  'support_tickets',
  'analytics_events',
];
/** Top-level collections keyed by the uid as document id. */
export const USER_DOC_COLLECTIONS = [
  'user_credits',
  'runway_snapshots',
  'company_workspaces',
  // The company twin is keyed by uid (src/lib/memory/shared-memory.ts, and the
  // weekly cron jobs read twins/<uid>), as is the time-to-first-value record.
  'twins',
  'ttfv',
];

const PAGE = 400;
const MAX_PAGES = 10;

/**
 * Erases every saved document owned by the user: the `userId`-keyed collections above,
 * the uid-keyed documents, and the whole users/{uid} tree with its subcollections.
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
