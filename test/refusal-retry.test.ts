/**
 * إعادة محاولة واحدة عند رفض المزوّد، لا أكثر.
 *
 * هذه الاختبارات تثبّت العدد: محاولة إضافية واحدة بعد انتظار قصير، ثم الرفض
 * يظهر كما هو. محاولة ثالثة كانت ستُطيل انتظار المستخدم بلا فائدة، وإخفاء
 * خطأ حقيقي وراء التكرار أسوأ من الرفض نفسه.
 */
import { describe, it, expect } from 'vitest';
import { withRefusalRetry } from '@/src/lib/llm/refusal-retry';

function refusal(): Error {
  const err = new Error('429 Resource exhausted: quota exceeded');
  (err as Error & { status?: number }).status = 429;
  return err;
}

describe('withRefusalRetry', () => {
  it('retries exactly once on a provider refusal and returns the later success', async () => {
    const sleeps: number[] = [];
    let calls = 0;
    const value = await withRefusalRetry(
      async () => {
        calls += 1;
        if (calls === 1) throw refusal();
        return 'ok';
      },
      { baseDelayMs: 100, sleep: async (ms) => void sleeps.push(ms) },
    );

    expect(value).toBe('ok');
    expect(calls).toBe(2);
    expect(sleeps).toEqual([100]);
  });

  it('gives up after the single retry and surfaces the refusal', async () => {
    let calls = 0;
    await expect(
      withRefusalRetry(
        async () => {
          calls += 1;
          throw refusal();
        },
        { sleep: async () => undefined },
      ),
    ).rejects.toThrow(/quota exceeded/);
    expect(calls).toBe(2);
  });

  it('does not retry an error that is not a provider refusal', async () => {
    let calls = 0;
    await expect(
      withRefusalRetry(
        async () => {
          calls += 1;
          throw new Error('TypeError: cannot read properties of undefined');
        },
        { sleep: async () => undefined },
      ),
    ).rejects.toThrow(/TypeError/);
    expect(calls).toBe(1);
  });

  it('respects retries: 0 for callers that want no retry at all', async () => {
    let calls = 0;
    await expect(
      withRefusalRetry(
        async () => {
          calls += 1;
          throw refusal();
        },
        { retries: 0, sleep: async () => undefined },
      ),
    ).rejects.toThrow(/quota/);
    expect(calls).toBe(1);
  });
});
