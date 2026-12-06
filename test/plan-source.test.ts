import { describe, it, expect } from 'vitest';
import { pickPlanId } from '@/src/lib/billing/plan-source';

describe('pickPlanId', () => {
  it('takes the plan from the server-only wallet when it exists', () => {
    const d = pickPlanId({ walletPlan: 'pro', userPlan: 'founder', hasServerMarker: true });
    expect(d.planId).toBe('pro');
    expect(d.source).toBe('wallet');
    expect(d.mismatch).toBe(true);
  });

  it('ignores a client-written plan on the user document (the exploit)', () => {
    // A signed-in user sets users/{uid}.plan = 'founder' on their own profile.
    // There is no wallet yet and no server marker, so the answer is free.
    const d = pickPlanId({ walletPlan: undefined, userPlan: 'founder', hasServerMarker: false });
    expect(d.planId).toBe('free');
    expect(d.source).toBe('default');
  });

  it('keeps a pre-existing paid user whose plan was written by the server', () => {
    const d = pickPlanId({ walletPlan: undefined, userPlan: 'pro', hasServerMarker: true });
    expect(d.planId).toBe('pro');
    expect(d.source).toBe('server-marker');
  });

  it('treats an unknown plan id as free', () => {
    expect(pickPlanId({ walletPlan: 'platinum', userPlan: 'gold', hasServerMarker: true }).planId).toBe('free');
  });

  it('falls through to the marker when the wallet plan is not a known plan', () => {
    const d = pickPlanId({ walletPlan: 'platinum', userPlan: 'starter', hasServerMarker: true });
    expect(d.planId).toBe('starter');
    expect(d.source).toBe('server-marker');
  });

  it('defaults to free for a guest with no documents', () => {
    const d = pickPlanId({});
    expect(d.planId).toBe('free');
    expect(d.source).toBe('default');
    expect(d.mismatch).toBe(false);
  });
});
