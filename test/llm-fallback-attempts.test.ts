import { describe, it, expect, vi, beforeEach } from 'vitest';

const info = vi.fn();
const warn = vi.fn();
vi.mock('@/src/lib/logger', () => ({
  logger: { info: (...a: unknown[]) => info(...a), warn: (...a: unknown[]) => warn(...a) },
  createRequestLogger: () => ({ info, warn }),
  getRequestId: () => 'test',
}));

vi.mock('@/src/lib/gemini', () => ({
  google: (id: string) => ({ modelId: id }),
  MODEL_IDS: {
    PRO: 'gemini-3.8-flash',
    FLASH: 'gemini-3.5-flash-lite',
    LITE: 'gemini-3.5-flash-lite',
    EMBEDDING: 'x',
  },
  MODELS: {},
}));

const generateText = vi.fn();
vi.mock('ai', () => ({
  generateText: (...a: unknown[]) => generateText(...a),
  generateObject: vi.fn(),
  streamText: vi.fn(),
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

const { safeGenerateText } = await import('@/src/lib/llm/gateway');

function capacityError(): Error {
  return Object.assign(new Error('429 quota exceeded'), { status: 429 });
}

/**
 * The degraded council call burned three attempts on the lite bucket because
 * LITE and FLASH are the same model id, so the fallback re-tried the same model.
 * A failed call may now make the primary attempt and at most one fallback.
 */
describe('fallback attempt count', () => {
  beforeEach(() => {
    info.mockClear();
    warn.mockClear();
    generateText.mockReset();
  });

  it('does not fall back to the same model id', async () => {
    generateText.mockRejectedValue(capacityError());

    await expect(
      safeGenerateText(
        { model: { modelId: 'gemini-3.5-flash-lite' }, system: 's', prompt: 'p' } as never,
        { agent: 'financial-modeling:council:deep:degraded', timeoutMs: 5000, budgetMs: 5000 },
      ),
    ).rejects.toThrow();

    // محاولة أساسية واحدة، ثم محاولة أخيرة واحدة بعد انتظار قصير لأن الرفض
    // (429) قد يزول. لا fallback لنموذج lite، فلا محاولة ثالثة.
    expect(generateText).toHaveBeenCalledTimes(2);
  });

  it('takes exactly one fallback from the pro model', async () => {
    generateText
      .mockRejectedValueOnce(capacityError())
      .mockResolvedValueOnce({ text: 'جواب', usage: { inputTokens: 10, outputTokens: 5 } });

    const out = await safeGenerateText(
      { model: { modelId: 'gemini-3.8-flash' }, system: 's', prompt: 'p' } as never,
      { agent: 'financial-modeling', timeoutMs: 5000, budgetMs: 5000 },
    );

    expect(generateText).toHaveBeenCalledTimes(2);
    const secondModel = (generateText.mock.calls[1][0] as { model?: { modelId?: string } }).model?.modelId;
    expect(secondModel).toBe('gemini-3.5-flash-lite');
    expect(out.result.text).toBe('جواب');
  });
});
