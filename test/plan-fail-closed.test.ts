import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * An unreadable plan is not a free plan.
 *
 * `getUserPlanId` caught every Firestore error and answered `'free'`. That value
 * is not inert: `consumeCredits` compares the plan it resolved with the plan
 * stored on the wallet and runs a plan transition when they differ, so a
 * transient read failure could refill a paid wallet at the free ceiling or roll
 * its credits over as if the account had downgraded. The plan is now `'free'`
 * only when the documents were actually read and say so; anything else is a
 * `BillingServiceUnavailableError`, which the routes answer with HTTP 503.
 */

const db = vi.hoisted(() => ({
  fail: false,
  wallet: null as Record<string, unknown> | null,
  user: null as Record<string, unknown> | null,
  writes: [] as Array<{ ref: string; patch: unknown }>,
}));

vi.mock('@/src/lib/firebase-admin', () => {
  const docFor = (col: string) => ({
    get: async () => {
      if (db.fail) throw new Error('firestore unavailable');
      const data = col === 'user_credits' ? db.wallet : db.user;
      return { exists: data !== null, data: () => data ?? undefined };
    },
  });
  return {
    adminDb: {
      collection: (col: string) => ({ doc: () => docFor(col) }),
      runTransaction: async (fn: (tx: unknown) => Promise<unknown>) => {
        if (db.fail) throw new Error('firestore unavailable');
        return fn({
          get: async () => ({ data: () => db.wallet ?? undefined }),
          set: (ref: { id: string }, patch: unknown) => db.writes.push({ ref: ref.id, patch }),
          update: (ref: { id: string }, patch: unknown) => db.writes.push({ ref: ref.id, patch }),
        });
      },
    },
  };
});

import {
  BillingServiceUnavailableError,
  CreditManager,
  getUserPlanId,
  isBillingServiceUnavailable,
} from '@/src/lib/billing/credit-manager';

beforeEach(() => {
  db.fail = false;
  db.wallet = null;
  db.user = null;
  db.writes = [];
});

describe('getUserPlanId fails closed', () => {
  it('throws a typed 503 error when the plan cannot be read', async () => {
    db.fail = true;
    const error = await getUserPlanId('user-1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BillingServiceUnavailableError);
    expect(isBillingServiceUnavailable(error)).toBe(true);
    expect((error as BillingServiceUnavailableError).status).toBe(503);
    expect((error as BillingServiceUnavailableError).code).toBe('billing_unavailable');
  });

  it('never answers "free" for a read failure, which is what the old catch did', async () => {
    db.fail = true;
    await expect(getUserPlanId('user-1')).rejects.toBeInstanceOf(BillingServiceUnavailableError);
  });

  it('still answers "free" for a user document that exists without a plan', async () => {
    db.user = { displayName: 'someone' };
    await expect(getUserPlanId('user-2')).resolves.toBe('free');
  });

  it('still answers "free" for a user that does not exist', async () => {
    await expect(getUserPlanId('user-3')).resolves.toBe('free');
  });

  it('still reads a paid plan from the server-only wallet', async () => {
    db.wallet = { plan: 'pro' };
    await expect(getUserPlanId('user-4')).resolves.toBe('pro');
  });
});

describe('consumeCredits fails closed', () => {
  it('rejects rather than charging on a plan it could not read', async () => {
    db.fail = true;
    const manager = new CreditManager('user-5');
    await expect(manager.consumeCredits(1, 'Supervisor', 'gemini-flash', 0)).rejects.toBeInstanceOf(
      BillingServiceUnavailableError,
    );
    expect(db.writes, 'a failed read must not write a wallet').toEqual([]);
  });
});

describe('the calling routes answer 503, not a free answer', () => {
  const chatRoute = readFileSync('app/api/chat/route.ts', 'utf8');
  const councilRoute = readFileSync('app/api/council/route.ts', 'utf8');
  const councilStream = readFileSync('app/api/council/stream/route.ts', 'utf8');

  it('/api/chat logs the failed plan read and lets the charge path refuse', () => {
    // The route reads the plan ahead of the charge; a failed read is logged and
    // left null, so the charge itself throws the same typed error and the
    // existing 503 path answers it.
    expect(chatRoute).toContain('chat_plan_read_failed');
    expect(chatRoute).not.toContain('getUserPlanId(userId).catch(() => null)');
    expect(chatRoute).toContain('billing_unavailable');
    expect(chatRoute).toContain('status: 503');
  });

  it('/api/council wraps its charge and answers 503', () => {
    expect(councilRoute).toContain('council_charge_failed');
    expect(councilRoute).toContain('billing_unavailable');
    expect(councilRoute).toContain('status: 503');
  });

  it('/api/council/stream wraps its charge and answers 503', () => {
    expect(councilStream).toContain('council_stream_charge_failed');
    expect(councilStream).toContain('billing_unavailable');
    expect(councilStream).toContain('status: 503');
  });
});
