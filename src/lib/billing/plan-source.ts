/**
 * Which plan a user is entitled to, decided without touching Firestore.
 *
 * `users/{uid}.plan` is client-writable (Firestore rules let the owner update
 * their own profile), so it must never be the only source of an entitlement.
 * `user_credits/{uid}.plan` is server-only. The billing webhooks also stamp
 * `users/{uid}.planUpdatedAt`, a field the client allowlist excludes, so its
 * presence proves the plan value came from the server.
 *
 * Order of trust: wallet > users.plan with the server marker > free.
 */
import { PLANS, type PlanId } from './plans';

export type PlanSource = 'wallet' | 'server-marker' | 'default';

export interface PlanDecision {
  planId: PlanId;
  source: PlanSource;
  mismatch: boolean;
}

function knownPlan(value: unknown): PlanId | null {
  if (typeof value !== 'string') return null;
  return value in PLANS ? (value as PlanId) : null;
}

export function pickPlanId(input: {
  walletPlan?: unknown;
  userPlan?: unknown;
  hasServerMarker?: boolean;
}): PlanDecision {
  const walletPlan = knownPlan(input.walletPlan);
  const userPlan = knownPlan(input.userPlan);
  const mismatch = Boolean(walletPlan && userPlan && walletPlan !== userPlan);

  if (walletPlan) return { planId: walletPlan, source: 'wallet', mismatch };
  if (input.hasServerMarker && userPlan) {
    return { planId: userPlan, source: 'server-marker', mismatch };
  }
  return { planId: 'free', source: 'default', mismatch };
}
