import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setTurnCostWriter, _resetTurnCostForTests, type TurnCostDoc } from '@/src/lib/llm/turn-cost';

/**
 * The two halves the parent asked for on /api/chat/stream, without touching a
 * real wallet:
 *
 *  - an empty wallet is refused with 402 before the model is called, proved
 *    against a throwaway wallet document in memory rather than by draining the
 *    QA account;
 *  - a completed stream writes a turn-cost document whose tokens come from the
 *    provider's own usage report, so the number is read, not assumed.
 */
const state = {
  wallet: null as Record<string, unknown> | null,
  streamCalls: 0,
  onFinish: null as null | ((event: unknown) => Promise<void>),
  written: [] as TurnCostDoc[],
  warns: [] as Record<string, unknown>[],
  abort: null as AbortController | null,
};

vi.mock('@/src/lib/firebase-admin', () => {
  const docRef = () => ({
    get: async () => ({ exists: !!state.wallet, data: () => state.wallet }),
    set: async (patch: Record<string, unknown>) => {
      state.wallet = { ...(state.wallet ?? {}), ...patch };
    },
    update: async (patch: Record<string, unknown>) => {
      state.wallet = { ...(state.wallet ?? {}), ...patch };
    },
  });
  return {
    adminDb: {
      collection: () => ({ doc: docRef }),
      runTransaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          get: async () => ({ data: () => state.wallet }),
          update: (_ref: unknown, patch: Record<string, unknown>) => {
            state.wallet = { ...(state.wallet ?? {}), ...patch };
          },
          set: () => {},
        }),
    },
    adminAuth: { verifyIdToken: async () => ({ uid: 'qa-uid' }) },
  };
});

vi.mock('@/src/lib/logger', () => {
  const stub: Record<string, unknown> = {
    info: () => {},
    warn: (arg: unknown) => {
      state.warns.push(arg as Record<string, unknown>);
    },
    error: () => {},
    debug: () => {},
  };
  stub.child = () => stub;
  return { logger: stub };
});

vi.mock('@/src/lib/llm/providers', () => ({
  pickProvider: () => ({ provider: 'gemini', id: 'gemini-3.5-flash-lite' }),
}));
vi.mock('@/src/lib/llm/adapters', () => ({ getModelInstance: async () => ({}) }));
vi.mock('@/src/lib/billing/authoritative-plan', () => ({
  resolvePlanId: async () => ({ planId: 'free', source: 'wallet', mismatch: false }),
}));
vi.mock('ai', () => ({
  streamText: (opts: { onFinish?: (event: unknown) => Promise<void> }) => {
    state.streamCalls += 1;
    state.onFinish = opts.onFinish ?? null;
    return { toUIMessageStreamResponse: () => new Response('ok', { status: 200 }) };
  },
  convertToModelMessages: async (messages: unknown) => messages,
}));

const RESET_AT = Date.parse('2027-01-05T00:00:00Z');

function walletWith(monthlyBalance: number) {
  return {
    plan: 'free',
    dailyBalance: 100,
    dailyLimit: 100,
    dailyResetAt: { toMillis: () => RESET_AT },
    monthlyBalance,
    monthlyLimit: 100,
    monthlyResetAt: { toMillis: () => RESET_AT },
    rolledOverCredits: 0,
    lifetimeEarned: 100,
    lifetimeConsumed: 100 - monthlyBalance,
    unlimited: false,
  };
}

function request() {
  return {
    headers: new Headers({ Authorization: 'Bearer test-token' }),
    signal: state.abort?.signal,
    json: async () => ({ messages: [{ role: 'user', parts: [{ type: 'text', text: 'مرحبا' }] }] }),
  } as never;
}

async function post() {
  const { POST } = await import('@/app/api/chat/stream/route');
  return POST(request());
}

describe('/api/chat/stream billing', () => {
  beforeEach(() => {
    _resetTurnCostForTests();
    state.streamCalls = 0;
    state.onFinish = null;
    state.written = [];
    state.warns = [];
    state.abort = new AbortController();
    setTurnCostWriter(async (doc) => {
      state.written.push(doc);
    });
  });

  it('refuses an empty wallet with 402 and never calls the model', async () => {
    state.wallet = walletWith(0);
    const res = await post();
    expect(res.status).toBe(402);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe('credits_exhausted');
    expect(state.streamCalls).toBe(0);
  });

  it('charges one credit, then writes the turn cost from the provider usage', async () => {
    state.wallet = walletWith(3);
    const res = await post();
    expect(res.status).toBe(200);
    expect(state.streamCalls).toBe(1);
    expect(state.wallet?.monthlyBalance).toBe(2);

    // The provider's own numbers, handed to onFinish the way the SDK does.
    await state.onFinish?.({
      usage: { inputTokens: 1200, outputTokens: 40, totalTokens: 1240 },
      response: { modelId: 'gemini-3.5-flash-lite' },
    });

    const settled = state.written[state.written.length - 1];
    expect(settled.outcome).toBe('kept');
    expect(settled.inputTokens).toBe(1200);
    expect(settled.outputTokens).toBe(40);
    expect(settled.lines).toBe(1);
    expect(settled.pricedLines).toBe(1);
    expect(typeof settled.costUsd).toBe('number');
    expect(settled.costUsd).toBeGreaterThan(0);
    expect(settled.mode).toBe('stream');
  });

  it('writes an open record before the model runs, so an abandoned stream leaves a trace', async () => {
    state.wallet = walletWith(3);
    await post();
    const first = state.written[0];
    expect(first.outcome).toBe('open');
    expect(first.costUsd).toBe(0);
  });

  it('an abandoned stream is logged and settled as abandoned, and the charge stays', async () => {
    state.wallet = walletWith(3);
    const res = await post();
    expect(res.status).toBe(200);
    expect(state.wallet?.monthlyBalance).toBe(2);

    // العميل يقطع الاتصال: onFinish لا يصل أبداً، ولا يبلّغ المزوّد عن رموز.
    state.abort?.abort();
    await new Promise((resolve) => setTimeout(resolve, 0));

    const settled = state.written[state.written.length - 1];
    expect(settled.outcome).toBe('abandoned');
    expect(settled.costUsd).toBe(0);
    expect(settled.lines).toBe(0);

    const line = state.warns.find((w) => w.msg === 'stream_abandoned');
    expect(line).toBeTruthy();
    expect(line?.costKnown).toBe(false);
    expect(line?.outputTokens).toBe(0);
    expect(state.wallet?.monthlyBalance).toBe(2);
  });

  it('does not call a finished stream abandoned when the socket closes after onFinish', async () => {
    state.wallet = walletWith(3);
    await post();
    await state.onFinish?.({
      usage: { inputTokens: 100, outputTokens: 10, totalTokens: 110 },
      response: { modelId: 'gemini-3.5-flash-lite' },
    });
    state.abort?.abort();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(state.warns.some((w) => w.msg === 'stream_abandoned')).toBe(false);
    const settled = state.written[state.written.length - 1];
    expect(settled.outcome).toBe('kept');
  });
});
