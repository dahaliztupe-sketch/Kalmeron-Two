/**
 * Feedback inbox — lightweight Firestore-backed collection.
 *
 * Feedback-only channel: visitors leave a message, optionally an email.
 * Nothing here promises a human reply; stored docs are reviewed manually.
 */

import { adminDb } from '@/src/lib/firebase-admin';
import { logger } from '@/src/lib/logger';

const COLLECTION = 'feedback';

export interface FeedbackRecord {
  message: string;
  email?: string;
  page?: string; // where the form was submitted from
  locale: string; // 'ar' | 'en'
  createdAt: number;
  ip?: string;
}

export const MIN_MESSAGE_LENGTH = 10;
export const MAX_MESSAGE_LENGTH = 4000;

export function isValidFeedbackMessage(message: string): boolean {
  if (typeof message !== 'string') return false;
  const trimmed = message.trim();
  return trimmed.length >= MIN_MESSAGE_LENGTH && trimmed.length <= MAX_MESSAGE_LENGTH;
}

export async function saveFeedback(opts: {
  message: string;
  email?: string;
  page?: string;
  locale?: string;
  ip?: string;
}): Promise<{ ok: boolean; reason?: string }> {
  const message = (opts.message || '').trim();
  if (!isValidFeedbackMessage(message)) return { ok: false, reason: 'invalid_message' };

  const email = (opts.email || '').trim();
  try {
    await adminDb.collection(COLLECTION).add({
      message,
      ...(email ? { email } : {}),
      page: (opts.page || 'unknown').slice(0, 200),
      locale: opts.locale || 'ar',
      createdAt: Date.now(),
      ...(opts.ip ? { ip: opts.ip } : {}),
    } satisfies FeedbackRecord);
    return { ok: true };
  } catch (err) {
    logger.error({ event: 'feedback_save_failed', err });
    return { ok: false, reason: 'store_failed' };
  }
}
