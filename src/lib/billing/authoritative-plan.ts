/**
 * Server-side plan resolution. Reads the two plan sources and returns the one
 * a client cannot write. The decision itself lives in `plan-source.ts` so it
 * can be unit tested without Firestore.
 *
 * A failed read is not a plan. This function used to catch every Firestore
 * error and answer `free`, which is a value callers act on: the credits screen
 * printed the free ceiling for a paid account, and any caller comparing plans
 * saw a downgrade that never happened. It now throws
 * `BillingServiceUnavailableError`, the same error `getUserPlanId` throws, so
 * every caller has one thing to catch and one answer to give (HTTP 503).
 */
import type { DocumentSnapshot } from 'firebase-admin/firestore';
import { adminDb } from '@/src/lib/firebase-admin';
import { logger } from '@/src/lib/logger';
import { pickPlanId, type PlanDecision } from '@/src/lib/billing/plan-source';
import { BillingServiceUnavailableError } from '@/src/lib/billing/credit-manager';

export { pickPlanId };
export type { PlanDecision, PlanSource } from '@/src/lib/billing/plan-source';

export interface PlanDocuments {
  walletDoc: DocumentSnapshot;
  userDoc: DocumentSnapshot;
}

/**
 * The two documents every plan decision reads, or a typed failure.
 *
 * Shared with the routes that need the wallet itself (the credits screen), so
 * there is one read pair and one failure type rather than a second copy of the
 * same `Promise.all` with its own idea of what a failure means.
 */
export async function readPlanDocuments(userId: string): Promise<PlanDocuments> {
  try {
    const [walletDoc, userDoc] = await Promise.all([
      adminDb.collection('user_credits').doc(userId).get(),
      adminDb.collection('users').doc(userId).get(),
    ]);
    return { walletDoc, userDoc };
  } catch (e) {
    throw new BillingServiceUnavailableError('billing_plan_read_failed', { cause: e });
  }
}

export async function resolvePlanId(userId: string): Promise<PlanDecision> {
  const { walletDoc, userDoc } = await readPlanDocuments(userId);
  const wallet = walletDoc.data() as { plan?: unknown } | undefined;
  const user = userDoc.data() as Record<string, unknown> | undefined;
  const decision = pickPlanId({
    walletPlan: wallet?.plan,
    userPlan: user?.['plan'],
    hasServerMarker: Boolean(user?.['planUpdatedAt']),
  });
  if (decision.mismatch) {
    logger.warn({
      msg: 'plan_mismatch',
      userId,
      walletPlan: wallet?.plan,
      userPlan: user?.['plan'],
      chosen: decision.planId,
    });
  }
  return decision;
}
