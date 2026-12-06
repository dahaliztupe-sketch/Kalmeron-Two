/**
 * سطر التكلفة: كل نداء يكتب رموزه وتكلفته، أو يقول إنها غير متاحة — بلا تقدير
 * صامت من طول النص. ومجموع الدور = مجموع سطوره وحدها.
 */
import { describe, it, expect, vi } from 'vitest';

const { info } = vi.hoisted(() => ({ info: vi.fn() }));
vi.mock('@/src/lib/logger', () => ({
  logger: { info: (...a: unknown[]) => info(...a), warn: vi.fn(), error: vi.fn() },
}));
import { readFileSync } from 'node:fs';
import { costFieldsFor, sumCostUsd } from '@/src/lib/llm/cost-line';

describe('حقول التكلفة', () => {
  it('بلا رموز من المزوّد: تصريح صريح بالغياب، لا تخمين', () => {
    const fields = costFieldsFor('gemini-2.5-flash', null);
    expect(fields.costSource).toBe('unavailable');
    expect(fields.costUsd).toBeUndefined();
    expect(fields.inputTokens).toBeUndefined();
    expect(fields.outputTokens).toBeUndefined();
    expect(fields.totalTokens).toBeUndefined();
  });

  it('رموز بلا سعر منشور: الرموز تُكتب والتكلفة لا تُخترع', () => {
    const fields = costFieldsFor('model-without-price-in-table', {
      inputTokens: 120,
      outputTokens: 80,
      totalTokens: 200,
    });
    expect(fields.costSource).toBe('unpriced');
    expect(fields.inputTokens).toBe(120);
    expect(fields.outputTokens).toBe(80);
    expect(fields.totalTokens).toBe(200);
    expect(fields.costUsd).toBeUndefined();
  });

  it('تكلفة الدور تساوي مجموع سطوره وحدها', () => {
    const lines = [
      { model: 'a', costUsd: 0.00042 },
      { model: 'b', costUsd: 0.0011 },
      { model: 'c' }, // سطر بلا رموز: يُعدّ ولا يُقدَّر
      { model: 'd', costUsd: 0.000008 },
    ];
    const { totalUsd, unpricedLines } = sumCostUsd(lines);
    expect(totalUsd).toBe(0.001528);
    expect(unpricedLines).toBe(1);
    // سطر آخر لا يغيّر مجموع هذا الدور.
    expect(sumCostUsd(lines.slice(0, 2)).totalUsd).toBe(0.00152);
  });

  it('بوابة النموذج لا تخمّن التكلفة من طول النص', () => {
    for (const file of ['src/lib/llm/gateway.ts', 'src/lib/llm/guarded.ts']) {
      const src = readFileSync(file, 'utf8');
      expect(src).toContain('costFieldsFor');
      expect(src).not.toMatch(/outputLength\s*\/\s*4/);
      expect(src).not.toMatch(/length\s*\/\s*4/);
    }
  });
});

/**
 * النداءات المحمية (withModelCeiling) كانت تكتب "unspecified" فلا سعر لها.
 * الآن تأخذ معرّف النموذج من نتيجة المزوّد فتساويها ببقية السطور.
 */
describe('guarded calls carry a real model id and a real cost', () => {
  it('takes the model id from the provider result when the call site passes none', async () => {
    const { withModelCeiling } = await import('@/src/lib/llm/guarded');

    await withModelCeiling(
      async () => ({
        text: 'جواب',
        usage: { inputTokens: 1000, outputTokens: 500, totalTokens: 1500 },
        response: { modelId: 'gemini-3.8-flash' },
      }),
      { agent: 'content-creator', timeoutMs: 5000 },
    );

    const line = info.mock.calls
      .map((c: unknown[]) => c[0] as Record<string, unknown>)
      .find((l: Record<string, unknown>) => l?.msg === 'llm_call');
    expect(line).toBeTruthy();
    expect(line?.model).toBe('gemini-3.8-flash');
    expect(line?.costSource).toBe('provider');
    expect(typeof line?.costUsd).toBe('number');
  });
});
