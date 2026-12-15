/**
 * The map of what belongs to a single user, shared by the deletion executor and the
 * data export so the two can never drift apart: everything listed here is deleted on
 * account deletion and included in the export.
 *
 * Three shapes exist in Firestore:
 *   - top-level collections whose documents carry a `userId` field,
 *   - top-level collections keyed by the uid as the document id,
 *   - the `users/{uid}` document with its subcollections.
 */

/** Top-level collections whose documents carry a `userId` field (see firestore.rules). */
export const USER_FIELD_COLLECTIONS = [
  'validated_plans',
  'ideas',
  'business_plans',
  // Chat conversations are NOT a top-level collection: the chat page writes them to
  // users/{uid}/chat_history/{convId} (app/(dashboard)/chat/page.tsx), so they are
  // covered by USER_TREE_COLLECTION below. Listing the name here made the export
  // print an empty `chat_history: []` next to the real conversations inside the
  // user tree, and made the admin delete path a no-op. See test/account-data-map.test.ts.
  'user_memory',
  'saved_companies',
  'mistakes_viewed',
  'personas',
  'market_experiments',
  'feedbacks',
  // Uploaded document text and its embeddings (src/lib/rag/user-rag.ts).
  'rag_chunks',
  // Phone/handle registrations that map a number or channel id back to the account.
  'whatsapp_registrations',
  'channel_identities',
  // WhatsApp bot transcripts: the user's messages and the assistant's replies.
  'whatsapp_conversations',
  // Per-user counters, queued actions, support messages and behavioural events.
  'usage_daily',
  // سطر تكلفة لكل دور: المجموع وعدد سطور النداء ومزيج النماذج والناتج.
  'turn_costs',
  // سجل الدور نفسه: من فتحه، ومتى، وكم حرفاً وصل القارئ، وما خُصم عليه.
  // كان غائباً من هذه القائمة، فحذف حساب يترك خلفه سجلات دوره حتى تصفيتها بعد
  // ثلاثين يوماً، والصفحة تقول إن الحذف فوري.
  'chat_turns',
  'action_requests',
  'support_tickets',
  'analytics_events',
] as const;

/** Top-level collections keyed by the uid as document id. */
export const USER_DOC_COLLECTIONS = [
  'user_credits',
  'runway_snapshots',
  'company_workspaces',
  // The company twin is keyed by uid (src/lib/memory/shared-memory.ts, and the
  // weekly cron jobs read twins/<uid>), as is the time-to-first-value record.
  'twins',
  'ttfv',
] as const;

/**
 * Collections that are workspace- or owner-scoped rather than keyed by a single
 * `userId` field. The export probes several owner field names; deletion leaves them
 * alone because they can hold other members' data.
 */
export const EXPORT_OWNER_FIELD_COLLECTIONS = [
  'workspaces',
  'workspace_members',
  'learned_skills',
  'launch_runs',
  'meetings',
  'experts',
  'api_keys',
  'webhook_subscriptions',
] as const;

/**
 * Collections that stay in place after deletion (legal records) but still belong in the
 * user's own export: the consent history and the deletion attempts themselves.
 */
export const EXPORT_ONLY_FIELD_COLLECTIONS = ['consent_events'] as const;

/** uid-keyed documents that are retained after deletion but included in the export. */
export const EXPORT_ONLY_DOC_COLLECTIONS = ['account_deletions'] as const;

export const USER_TREE_COLLECTION = 'users';
