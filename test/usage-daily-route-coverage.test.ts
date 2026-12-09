import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * `usage_daily` must carry every model call the project pays for, not only the
 * chat route's.
 *
 * Ticket #5's premise was that guests were missing from `usage_daily`. The
 * premise was wrong: the chat route was the only writer, so every other surface
 * that spends tokens - the council, the ~25 routes behind `withMeteredAIGuard`,
 * and the WhatsApp webhook - was missing for signed-in users too. These tests
 * hold the accumulator that closes that gap and the write sites that use it.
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

import {
  addCallUsage,
  emptyUsage,
  flushUsage,
  hasUsage,
  GUEST_USAGE_BUCKET,
} from '@/src/lib/billing/route-usage';

describe('route usage accumulator', () => {
  it('sums the provider numbers of every call in one request', () => {
    const acc = emptyUsage();
    addCallUsage(acc, { inputTokens: 900, outputTokens: 100, costUsd: 0.002, costSource: 'provider' });
    addCallUsage(acc, { inputTokens: 100, outputTokens: 20, costUsd: 0.0005, costSource: 'provider' });
    expect(acc.calls).toBe(2);
    expect(acc.inputTokens).toBe(1000);
    expect(acc.outputTokens).toBe(120);
    expect(acc.costUsd).toBeCloseTo(0.0025, 6);
    expect(acc.pricedCalls).toBe(2);
  });

  it('counts a call the provider did not price, and adds no dollars for it', () => {
    const acc = emptyUsage();
    addCallUsage(acc, { inputTokens: 500, outputTokens: 30, costSource: 'unpriced' });
    expect(acc.calls).toBe(1);
    expect(acc.inputTokens).toBe(500);
    expect(acc.costUsd).toBe(0);
    expect(acc.pricedCalls).toBe(0);
  });

  it('a request that never called a model writes nothing', async () => {
    state.writes = [];
    const acc = emptyUsage();
    expect(hasUsage(acc)).toBe(false);
    await flushUsage('uid-empty', acc);
    expect(state.writes).toHaveLength(0);
  });

  it('writes the request total once, into the bucket it was given', async () => {
    state.writes = [];
    const acc = emptyUsage();
    addCallUsage(acc, { inputTokens: 700, outputTokens: 50, costUsd: 0.0011, costSource: 'provider' });
    addCallUsage(acc, { inputTokens: 300, outputTokens: 10, costUsd: 0.0004, costSource: 'provider' });
    await flushUsage('uid-route', acc);
    expect(state.writes).toHaveLength(1);
    expect(state.writes[0].id.startsWith('usage_daily/uid-route_')).toBe(true);
    const data = state.writes[0].data as Record<string, { operand?: number }>;
    expect(data.inputTokens.operand).toBe(1000);
    expect(data.outputTokens.operand).toBe(60);
    expect(data.tokens.operand).toBe(1060);
    expect(data.costUsd.operand).toBeCloseTo(0.0015, 6);
    expect(data.pricedTurns.operand).toBe(1);
  });

  it('the guest bucket is the same one the chat route writes guests into', async () => {
    expect(GUEST_USAGE_BUCKET).toBe('guest-system');
    state.writes = [];
    const acc = emptyUsage();
    addCallUsage(acc, { inputTokens: 10, outputTokens: 5, costUsd: 0.0001, costSource: 'provider' });
    await flushUsage(GUEST_USAGE_BUCKET, acc);
    expect(state.writes[0].id.startsWith('usage_daily/guest-system_')).toBe(true);
  });
});

describe('the routes that spend tokens all write usage_daily', () => {
  it('every metered feature route is metered through meteredText', () => {
    const source = readFileSync('src/lib/llm/metered-route.ts', 'utf8');
    // The accumulator is fed by the call site that every feature route uses...
    expect(source).toContain('addCallUsage(ctx.usage, meta)');
    // ...and flushed once per request, in the guard, on both the answer and the
    // failure path, because a thrown handler may still have spent tokens.
    expect(source).toContain('flushUsage(usageBucket, usage)');
    expect(source).toContain('const usageBucket = isGuest || !userId ? GUEST_USAGE_BUCKET : userId;');
  });

  it('the non-streaming council writes what its panel spent', () => {
    const source = readFileSync('app/api/council/route.ts', 'utf8');
    expect(source).toContain('flushUsage(isGuest ? GUEST_USAGE_BUCKET : userId, usage)');
    // The counter has to be handed in, so a council that throws after the PRO
    // call still writes the tokens it burned.
    expect(source).toContain('usage,');
  });

  it('the streaming council writes every agent it ran, on every ending', () => {
    const source = readFileSync('app/api/council/stream/route.ts', 'utf8');
    expect(source).toContain('const usage = emptyUsage();');
    expect(source).toContain('await flushUsage(usageBucket, usage)');
    // settleOnEnd is the one place every ending passes through (kept, refunded,
    // client abort), so the write belongs there and not after the happy path.
    const settle = source.slice(source.indexOf('const settleOnEnd'));
    expect(settle.indexOf('flushUsage')).toBeLessThan(settle.indexOf('settlement.keep()'));
  });

  it('the WhatsApp channel bills its spend to the number owner', () => {
    const source = readFileSync('app/api/whatsapp/webhook/route.ts', 'utf8');
    expect(source).toContain('flushUsage(userId, channelUsage)');
  });

  it('the gateway hands the provider tokens back to the caller', () => {
    const source = readFileSync('src/lib/llm/gateway.ts', 'utf8');
    // Both generation paths: text and structured object. The audit-push call
    // sites carry the same two fields at a shallower indent, so the match is
    // anchored to the meta objects.
    const metaSites = source.match(/^ {6}inputTokens: cost\.inputTokens,$/gm) ?? [];
    expect(metaSites.length).toBe(2);
    expect(source).toMatch(/^ {6}outputTokens: cost\.outputTokens,$/m);
  });

  it('a router cache hit carries no usage from the call that filled the cache', () => {
    const source = readFileSync('src/ai/panel/router-cache.ts', 'utf8');
    // Storing the call's numbers with the cached route would make every later
    // hit write tokens that were never spent.
    expect(source).toContain('route: cacheableRoute');
    expect(source).toContain("...(routeUsage ? { _usage: routeUsage } : {})");
  });
});
