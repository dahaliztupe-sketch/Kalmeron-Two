import { describe, it, expect, vi, beforeEach } from 'vitest';
import { priceFor, tokenCostUsd, readUsage } from '@/src/lib/llm/pricing';

const info = vi.fn();
const warn = vi.fn();
vi.mock('@/src/lib/logger', () => ({
  logger: { info: (...a: unknown[]) => info(...a), warn: (...a: unknown[]) => warn(...a) },
  createRequestLogger: () => ({ info, warn }),
  getRequestId: () => 'test',
}));

vi.mock('@/src/lib/gemini', () => ({
  google: () => ({ modelId: 'gemini-3.8-flash' }),
  MODEL_IDS: { PRO: 'gemini-3.8-flash', FLASH: 'gemini-3.5-flash-lite', LITE: 'gemini-3.5-flash-lite', EMBEDDING: 'x' },
  MODELS: { PRO: { modelId: 'gemini-3.8-flash' }, FLASH: { modelId: 'gemini-3.5-flash-lite' }, LITE: { modelId: 'gemini-3.5-flash-lite' } },
}));

const generateText = vi.fn();
const streamText = vi.fn();
vi.mock('ai', () => ({
  generateText: (...a: unknown[]) => generateText(...a),
  generateObject: vi.fn(),
  streamText: (...a: unknown[]) => streamText(...a),
}));

vi.mock('@/src/lib/observability/agent-instrumentation', () => ({
  instrumentAgent: (_n: string, fn: () => unknown) => fn(),
}));

vi.mock('@/src/lib/security/prompt-guard', () => ({
  sanitizeInput: (s: string) => s,
  validatePromptIntegrity: () => true,
}));

vi.mock('@/src/lib/compliance/pii-redactor', () => ({
  redactPII: (s: string) => ({ redacted: s, hits: [] }),
}));

const { safeGenerateText, safeStreamText } = await import('@/src/lib/llm/gateway');

/**
 * Cost used to be characters/4. The provider returns real token counts, and
 * pricing comes from the published table, so the llm_call line can carry a
 * number we could bill from.
 */
describe('token cost from the provider usage', () => {
  it('uses the promotional price through 2026 and the standard price after', () => {
    expect(priceFor('gemini-3.8-flash', new Date('2026-12-06T00:00:00Z'))).toMatchObject({
      inputPerMTok: 0.75,
      outputPerMTok: 3.75,
    });
    expect(priceFor('gemini-3.8-flash', new Date('2027-02-01T00:00:00Z'))).toMatchObject({
      inputPerMTok: 1.5,
      outputPerMTok: 7.5,
    });
  });

  it('prices a million in and a million out on the pro model', () => {
    expect(tokenCostUsd('gemini-3.8-flash', 1_000_000, 1_000_000, new Date('2026-12-06T00:00:00Z'))).toBe(4.5);
  });

  it('returns null for a model with no published price', () => {
    expect(tokenCostUsd('some-unlisted-model', 1000, 1000)).toBeNull();
  });

  it('reads both usage shapes', () => {
    expect(readUsage({ usage: { inputTokens: 10, outputTokens: 5 } })).toEqual({
      inputTokens: 10,
      outputTokens: 5,
      totalTokens: 15,
    });
    expect(readUsage({ usage: { promptTokens: 7, completionTokens: 3, totalTokens: 10 } })).toEqual({
      inputTokens: 7,
      outputTokens: 3,
      totalTokens: 10,
    });
    expect(readUsage({})).toBeNull();
  });
});

describe('llm_call line carries the provider tokens and the cost', () => {
  beforeEach(() => {
    info.mockClear();
    generateText.mockReset();
  });

  it('logs input, output and cost from the real usage', async () => {
    generateText.mockResolvedValueOnce({
      text: 'جواب',
      usage: { inputTokens: 1000, outputTokens: 500, totalTokens: 1500 },
    });

    await safeGenerateText(
      { model: { modelId: 'gemini-3.8-flash' }, system: 's', prompt: 'p' } as never,
      { agent: 'financial-modeling', userId: 'u1' },
    );

    const line = info.mock.calls.find((c) => (c[0] as { msg?: string })?.msg === 'llm_call')?.[0] as Record<string, unknown>;
    expect(line).toBeTruthy();
    expect(line.inputTokens).toBe(1000);
    expect(line.outputTokens).toBe(500);
    expect(line.totalTokens).toBe(1500);
    expect(line.costSource).toBe('provider');
    expect(line.costUsd).toBeCloseTo(0.002625, 6);
  });

  it('says the cost is unavailable when the provider sends no usage, and never estimates it', async () => {
    generateText.mockResolvedValueOnce({ text: 'جواب' });

    await safeGenerateText(
      { model: { modelId: 'gemini-3.8-flash' }, system: 's', prompt: 'p' } as never,
      { agent: 'financial-modeling', userId: 'u1' },
    );

    const line = info.mock.calls.find((c) => (c[0] as { msg?: string })?.msg === 'llm_call')?.[0] as Record<string, unknown>;
    expect(line.costSource).toBe('unavailable');
    // لا تخمين من طول النص: السطر يقول إن التكلفة غير متاحة بدل أن يخترع رقماً.
    expect(line.costUsd).toBeUndefined();
    expect(line.inputTokens).toBeUndefined();
    expect(line.outputTokens).toBeUndefined();
  });
});

/**
 * التدفّق كان بلا سطر تكلفة، فمجموع الدور لم يكن مجموع سطوره. الآن يُكتب سطر
 * واحد عند نهاية التدفّق من عدّ المزوّد، أو يقول صراحةً إن الرقم غير متاح.
 */
describe('the streamed answer writes its own llm_call line', () => {
  beforeEach(() => {
    info.mockClear();
    streamText.mockReset();
  });

  const callStream = async () => {
    await safeStreamText(
      { model: { modelId: 'gemini-3.8-flash' }, system: 's', prompt: 'p' } as never,
      { agent: 'general-chat:direct', userId: 'u1' },
    );
    // السطر يُكتب في microtask بعد أن يُحلّ وعد الرموز.
    await new Promise((r) => setTimeout(r, 0));
  };

  it('writes the provider tokens and the cost when the stream reports usage', async () => {
    streamText.mockReturnValueOnce({
      usage: Promise.resolve({ inputTokens: 800, outputTokens: 400, totalTokens: 1200 }),
    });
    await callStream();

    const line = info.mock.calls.find(
      (c) => (c[0] as { msg?: string })?.msg === 'llm_call',
    )?.[0] as Record<string, unknown>;
    expect(line).toBeTruthy();
    expect(line.kind).toBe('stream');
    expect(line.inputTokens).toBe(800);
    expect(line.outputTokens).toBe(400);
    expect(line.totalTokens).toBe(1200);
    expect(line.costSource).toBe('provider');
    // 800/1e6 * 0.75 + 400/1e6 * 3.75
    expect(line.costUsd).toBeCloseTo(0.0021, 6);
  });

  it('still writes the line when the stream cannot report usage, and names the missing option', async () => {
    streamText.mockReturnValueOnce({});
    await callStream();

    const line = info.mock.calls.find(
      (c) => (c[0] as { msg?: string })?.msg === 'llm_call',
    )?.[0] as Record<string, unknown>;
    expect(line).toBeTruthy();
    expect(line.kind).toBe('stream');
    expect(line.costSource).toBe('unavailable');
    expect(line.costUsd).toBeUndefined();
    expect(line.costUnavailableReason).toBe('stream_result_has_no_usage_promise');
  });
});
