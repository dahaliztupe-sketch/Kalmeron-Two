import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * `usage_daily` holds real provider numbers or nothing.
 *
 * Two fake numbers lived here: `app/api/chat/route.ts` booked 1,000 tokens for
 * every turn, and `credit-manager.ts` converted one credit to $0.001. Both fed
 * the admin cost dashboard, so the dashboard disagreed with what `turn_costs`
 * says the calls actually cost. These tests hold the line: no invented token
 * count, no invented exchange rate, and the numbers that are written come from
 * the settled turn-cost document.
 */

const state = vi.hoisted(() => ({
  writes: [] as Array<{ id: string; data: Record<string, unknown> }>,
}));

vi.mock('@/src/lib/firebase-admin', () => ({
  adminDb: {
    collection: (name: string) => ({
      doc: (id: string) => ({
        set: async (data: Record<string, unknown>) => {
          state.writes.push({ id: `${name}/${id}`, data });
        },
        get: async () => ({ exists: false, data: () => undefined }),
      }),
    }),
  },
}));

import { recordProviderUsage } from '@/src/lib/billing/credit-manager';

describe('recordProviderUsage', () => {
  it('writes the provider tokens and the provider cost, not an estimate', async () => {
    state.writes = [];
    await recordProviderUsage('uid-1', { inputTokens: 1200, outputTokens: 40, costUsd: 0.0042, priced: true });
    expect(state.writes).toHaveLength(1);
    const write = state.writes[0];
    expect(write.id.startsWith('usage_daily/uid-1_')).toBe(true);
    const data = write.data as Record<string, { operand?: number }>;
    // FieldValue.increment wraps the number; the operand is what gets added.
    expect(data.inputTokens.operand).toBe(1200);
    expect(data.outputTokens.operand).toBe(40);
    expect(data.tokens.operand).toBe(1240);
    expect(data.costUsd.operand).toBe(0.0042);
    expect(data.pricedTurns.operand).toBe(1);
    expect(data.costSource).toBe('provider');
  });

  it('adds no dollars when the provider reported no cost', async () => {
    state.writes = [];
    await recordProviderUsage('uid-2', { inputTokens: 10, outputTokens: 5, costUsd: 9.99, priced: false });
    const data = state.writes[0].data as Record<string, { operand?: number }>;
    // `priced: false` means the number in costUsd is not a measurement.
    expect(data.costUsd.operand).toBe(0);
    expect(data.unpricedTurns.operand).toBe(1);
  });

  it('writes a guest turn into the guest bucket and no wallet', async () => {
    state.writes = [];
    await recordProviderUsage('guest-system', {
      inputTokens: 100,
      outputTokens: 20,
      costUsd: 0.0004,
      priced: true,
    });
    expect(state.writes).toHaveLength(1);
    expect(state.writes[0].id.startsWith('usage_daily/guest-system_')).toBe(true);
    const data = state.writes[0].data as Record<string, { operand?: number }>;
    expect(data.costUsd.operand).toBe(0.0004);
  });
});

describe('the fake numbers are gone', () => {
  it('credit-manager no longer converts credits to dollars', () => {
    const source = readFileSync('src/lib/billing/credit-manager.ts', 'utf8');
    expect(source).not.toContain('0.001');
    expect(source).not.toContain('rough estimate');
  });

  it('the chat route no longer books a thousand tokens per turn', () => {
    const source = readFileSync('app/api/chat/route.ts', 'utf8');
    expect(source).not.toMatch(/trackAgentUsage\([^)]*,\s*1000\)/);
    expect(source).toContain('peekTurnCost(turnId)');
    expect(source).toContain('recordProviderUsage(');
  });

  it('a guest turn is metered, not skipped', () => {
    const source = readFileSync('app/api/chat/route.ts', 'utf8');
    // The telemetry block must not sit inside the signed-in-only guard: that is
    // what made every guest turn invisible to the cost dashboard while
    // `turn_costs` still recorded the spend.
    expect(source).not.toMatch(/if \(userId !== 'guest-system'\) \{\s*after\(/);
    expect(source).toContain('recordProviderUsage(usageBucket');
  });
});
