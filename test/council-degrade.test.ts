import { describe, it, expect, vi, beforeEach } from 'vitest';

const calls: Array<{ args: Record<string, unknown>; ctx: Record<string, unknown> }> = [];

vi.mock('@/src/lib/logger', () => ({
  logger: { info: () => {}, warn: () => {}, error: () => {} },
  createRequestLogger: () => ({ info: () => {}, warn: () => {}, error: () => {} }),
  getRequestId: () => 'test',
}));

vi.mock('@/src/lib/gemini', () => ({
  MODELS: { PRO: { modelId: 'gemini-3.8-flash' }, FLASH: { modelId: 'gemini-3.5-flash-lite' }, LITE: {} },
}));

vi.mock('@/src/ai/panel/router-cache', () => ({
  routePanelHybrid: async () => ({ domain: 'mixed', rationale: 'اختبار', experts: ['context-engineer'] }),
}));

vi.mock('@/src/ai/panel/router', () => ({
  buildPanelRoster: () => '- خبير سياق',
}));

vi.mock('@/src/ai/panel/experts', () => ({ ALL_EXPERTS: {} }));

const safeGenerateObject = vi.fn();
vi.mock('@/src/lib/llm/gateway', async () => {
  const actual = await vi.importActual<typeof import('@/src/lib/llm/gateway')>('@/src/lib/llm/gateway');
  return {
    ...actual,
    safeGenerateObject: (...a: unknown[]) => safeGenerateObject(...a),
  };
});

const { runCouncil } = await import('@/src/ai/panel/council');

const output = {
  diagnosis: 'تشخيص',
  options: [
    { title: 'أ', pros: ['ميزة'], cons: ['عيب'] },
    { title: 'ب', pros: ['ميزة'], cons: ['عيب'] },
  ],
  recommendation: 'توصية',
  confidence: 60,
  implementationSteps: ['خطوة'],
  qualityNotes: {
    clarity: 80,
    accuracy: 80,
    completeness: 80,
    actionability: 80,
    relevance: 80,
    ethicalReview: 'لا ملاحظات',
  },
};

function quotaError(): Error {
  return Object.assign(new Error('You exceeded your current quota'), { status: 429 });
}

/**
 * A refused PRO call must still produce an answer, on the lighter tier, and the
 * answer must say so. Today it fails the turn instead.
 */
describe('council degradation on a provider refusal', () => {
  beforeEach(() => {
    calls.length = 0;
    safeGenerateObject.mockReset();
  });

  it('answers on the flash tier and marks the answer when PRO is refused', async () => {
    safeGenerateObject
      .mockImplementationOnce(async (args: Record<string, unknown>, ctx: Record<string, unknown>) => {
        calls.push({ args, ctx });
        throw quotaError();
      })
      .mockImplementationOnce(async (args: Record<string, unknown>, ctx: Record<string, unknown>) => {
        calls.push({ args, ctx });
        return { result: { object: output }, meta: { inputTokens: 900, outputTokens: 120, costUsd: 0.0021, costSource: 'provider' } };
      });

    const result = await runCouncil({
      agentName: 'cfo-agent',
      agentRoleAr: 'مدير مالي',
      userMessage: 'قارن بين التسعير الشهري والسنوي',
      mode: 'deep',
    });

    expect(calls).toHaveLength(2);
    expect((calls[0].args.model as { modelId: string }).modelId).toBe('gemini-3.8-flash');
    expect((calls[1].args.model as { modelId: string }).modelId).toBe('gemini-3.5-flash-lite');
    expect(calls[1].ctx.agent).toContain('degraded');

    expect(result.meta.degraded?.reason).toBe('provider_refusal');
    expect(result.markdown.startsWith('> ⚠️')).toBe(true);
    expect(result.markdown).toContain('مجلس');
  });

  it('does not degrade when the PRO call answers', async () => {
    safeGenerateObject.mockImplementationOnce(async (args: Record<string, unknown>, ctx: Record<string, unknown>) => {
      calls.push({ args, ctx });
      return { result: { object: output }, meta: { inputTokens: 900, outputTokens: 120, costUsd: 0.0021, costSource: 'provider' } };
    });

    const result = await runCouncil({
      agentName: 'cfo-agent',
      agentRoleAr: 'مدير مالي',
      userMessage: 'سؤال',
      mode: 'deep',
    });

    expect(calls).toHaveLength(1);
    expect(result.meta.degraded).toBeUndefined();
    expect(result.markdown.startsWith('> ⚠️')).toBe(false);
  });

  it('rethrows a failure that is not a refusal', async () => {
    const timeout = new Error('The operation was aborted due to timeout');
    timeout.name = 'TimeoutError';
    safeGenerateObject.mockImplementationOnce(async () => {
      throw timeout;
    });

    await expect(
      runCouncil({ agentName: 'cfo-agent', agentRoleAr: 'مدير مالي', userMessage: 'سؤال', mode: 'deep' }),
    ).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(safeGenerateObject).toHaveBeenCalledTimes(1);
  });
});
