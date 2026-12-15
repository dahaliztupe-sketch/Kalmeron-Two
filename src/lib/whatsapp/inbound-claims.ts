/**
 * One inbound WhatsApp message, claimed exactly once.
 *
 * Twilio retries a webhook it has not heard from within fifteen seconds, and a
 * model call on the webhook route can take longer than that. Without a claim, one
 * message becomes two or three paid calls and two or three replies to the same
 * person - the per-sender limiter bounds the volume but not the duplication.
 *
 * The document id is Twilio's MessageSid, so the claim is atomic: the first
 * request creates it and every retry sees it already there. Only the id and the
 * time are stored - no body, no phone number - so the row carries nothing
 * personal; it exists only to be aged out by `purgeInboundClaims`.
 */
import { adminDb } from '@/src/lib/firebase-admin';

export const WHATSAPP_INBOUND_COLLECTION = 'whatsapp_inbound_claims';

/** Claims older than this are deleted by the daily job; a retry cannot arrive that late. */
export const INBOUND_CLAIM_RETENTION_DAYS = 2;

/**
 * True when this request owns the message.
 *
 * A failure to write the claim returns true as well: answering the message is
 * better than dropping it because a dedupe row could not be written.
 */
export async function claimInboundMessage(messageSid: string): Promise<boolean> {
  if (!messageSid) return true;
  try {
    await adminDb.collection(WHATSAPP_INBOUND_COLLECTION).doc(messageSid).create({
      createdAt: Date.now(),
    });
    return true;
  } catch (e) {
    // ALREADY_EXISTS (gRPC code 6) is the retry we are here to stop; anything
    // else is a write failure, and the message is still owed an answer.
    const code = (e as { code?: unknown })?.code;
    if (code === 6 || code === 'already-exists' || code === 'ALREADY_EXISTS') return false;
    return true;
  }
}

/**
 * Deletes claim rows older than the retention window. Called by the daily cron,
 * because a collection nothing deletes grows forever and this one is written on
 * every inbound message.
 */
export async function purgeInboundClaims(
  opts: { nowMs?: number; limit?: number } = {},
): Promise<{ deleted: number; cutoffMs: number; truncated: boolean }> {
  const nowMs = opts.nowMs ?? Date.now();
  const limit = opts.limit ?? 500;
  const cutoffMs = nowMs - INBOUND_CLAIM_RETENTION_DAYS * 86_400_000;
  const snap = await adminDb
    .collection(WHATSAPP_INBOUND_COLLECTION)
    .where('createdAt', '<', cutoffMs)
    .limit(limit)
    .get();
  if (snap.empty) return { deleted: 0, cutoffMs, truncated: false };
  const batch = adminDb.batch();
  for (const doc of snap.docs) batch.delete(doc.ref);
  await batch.commit();
  return { deleted: snap.size, cutoffMs, truncated: snap.size >= limit };
}
