/**
 * Server-side plan resolution. Reads the two plan sources and returns the one
 * a client cannot write. The decision itself lives in `plan-source.ts` so it
 * can be unit tested without Firestore.
 */
import { adminDb } from '@/src/lib/firebase-admin';
import { logger } from '@/src/lib/logger';
import { pickPlanId, type PlanDecision } from '@/src/lib/billing/plan-source';

export { pickPlanId };
export type { PlanDecision, PlanSource } from '@/src/lib/billing/plan-source';

export async function resolvePlanId(userId: string): Promise<PlanDecision> {
  try {
    const [walletDoc, userDoc] = await Promise.all([
      adminDb.collection('user_credits').doc(userId).get(),
      adminDb.collection('users').doc(userId).get(),
    ]);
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
  } catch {
    return { planId: 'free', source: 'default', mismatch: false };
  }
}
