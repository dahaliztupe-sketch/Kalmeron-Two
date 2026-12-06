import { describe, it, expect, vi, beforeEach } from 'vitest';

const info = vi.fn();
const warn = vi.fn();
vi.mock('@/src/lib/logger', () => ({
  logger: { info: (...a: unknown[]) => info(...a), warn: (...a: unknown[]) => warn(...a) },
  createRequestLogger: () => ({ info, warn }),
  getRequestId: () => 'test',
}));

vi.mock('@/src/lib/gemini', () => ({
  google: () => ({ modelId: 'gemini-2.5-pro' }),
  MODEL_IDS: {
    PRO: 'gemini-2.5-pro',
    FLASH: 'gemini-2.5-flash',
    LITE: 'gemini-2.5-flash-lite',
    EMBEDDING: 'text-embedding-004',
  },
  MODELS: {
    PRO: { modelId: 'gemini-2.5-pro' },
    FLASH: { modelId: 'gemini-2.5-flash' },
    LITE: { modelId: 'gemini-2.5-flash-lite' },
  },
}));

const generateText = vi.fn();
const generateObject = vi.fn();
vi.mock('ai', () => ({
  generateText: (...a: unknown[]) => generateText(...a),
  generateObject: (...a: unknown[]) => generateObject(...a),
  streamText: vi.fn(),
}));

vi.mock('@/src/lib/observability/agent-instrumentation', () => ({
  instrumentAgent: (_name: string, fn: () => unknown) => fn(),
}));

vi.mock('@/src/lib/security/prompt-guard', () => ({
  sanitizeInput: (s: string) => s,
  validatePromptIntegrity: () => true,
}));

vi.mock('@/src/lib/compliance/pii-redactor', () => ({
  redactPII: (s: string) => ({ redacted: s, hits: [] }),
}));

const { safeGenerateObject, safeGenerateText } = await import('@/src/lib/llm/gateway');

function timeoutError(): Error {
  const err = new Error('The operation was aborted due to timeout');
  err.name = 'TimeoutError';
  return err;
}

/**
 * A gateway call that fails on its first attempt with no fallback model used to
 * rethrow before any log line was written. That is why the council's abort at
 * its ceiling left nothing in the runtime log: the turn failed with no record of
 * which model, how long, or what the provider said.
 */
describe('gateway failure line', () => {
  beforeEach(() => {
    info.mockClear();
    warn.mockClear();
    generateText.mockReset();
    generateObject.mockReset();
  });

  it('logs llm_call_failed with the ceiling and the provider error when an object call aborts', async () => {
    generateObject.mockRejectedValueOnce(timeoutError());

    await expect(
      safeGenerateObject(
        { model: { modelId: 'gemini-2.5-pro' }, system: 's', prompt: 'p', schema: { parse: () => ({}) } } as never,
        {
          agent: 'cfo-agent:council:deep',
          timeoutMs: 25_000,
          budgetMs: 45_000,
        },
      ),
    ).rejects.toMatchObject({ name: 'TimeoutError' });

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatchObject({
      msg: 'llm_call_failed',
      kind: 'object',
      agent: 'cfo-agent:council:deep',
      model: 'gemini-2.5-pro',
      attempts: 1,
      timeoutMs: 25_000,
      budgetMs: 45_000,
    });
    expect(String(warn.mock.calls[0][0].error)).toContain('TimeoutError');
    expect(String(warn.mock.calls[0][0].error)).toContain('aborted due to timeout');
    expect(typeof warn.mock.calls[0][0].durationMs).toBe('number');
  });

  it('logs llm_call_failed on the text path too', async () => {
    generateText.mockRejectedValueOnce(timeoutError());

    await expect(
      safeGenerateText(
        { model: { modelId: 'gemini-2.5-pro' }, system: 's', prompt: 'p' } as never,
        { agent: 'router', timeoutMs: 8_000 },
      ),
    ).rejects.toMatchObject({ name: 'TimeoutError' });

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatchObject({
      msg: 'llm_call_failed',
      kind: 'text',
      agent: 'router',
      attempts: 1,
      timeoutMs: 8_000,
    });
  });
});
