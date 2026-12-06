import { describe, it, expect, vi, beforeEach } from 'vitest';

const info = vi.fn();
const warn = vi.fn();
vi.mock('@/src/lib/logger', () => ({
  logger: { info: (...a: unknown[]) => info(...a), warn: (...a: unknown[]) => warn(...a) },
  createRequestLogger: () => ({ info, warn }),
  getRequestId: () => 'test',
}));

const { withModelCeiling } = await import('@/src/lib/llm/guarded');

/**
 * A model call that never settles used to hold a chat turn open with no log and
 * no error until the route's own deadline killed it. The guard puts a ceiling in
 * front of the call and writes a line either way, so the failure is visible and
 * refundable instead of silent.
 */
describe('withModelCeiling', () => {
  beforeEach(() => {
    info.mockClear();
    warn.mockClear();
  });

  it('fails a call that never resolves, inside the ceiling, and logs it', async () => {
    const started = Date.now();
    const never = () => new Promise<string>(() => {});

    await expect(
      withModelCeiling(never, { agent: 'cfo-agent', timeoutMs: 50 }),
    ).rejects.toMatchObject({ name: 'LlmCeilingError' });

    const elapsed = Date.now() - started;
    expect(elapsed).toBeLessThan(1_000);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatchObject({
      msg: 'llm_call_failed',
      agent: 'cfo-agent',
      guarded: true,
    });
    expect(info).not.toHaveBeenCalled();
  });

  it('logs llm_call and returns the untouched result when the call answers', async () => {
    const answer = { text: 'جواب' };
    const call = vi.fn(async () => answer);

    await expect(withModelCeiling(call, { agent: 'ceo-agent', model: 'gemini-pro' })).resolves.toBe(
      answer,
    );

    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0][0]).toMatchObject({
      msg: 'llm_call',
      agent: 'ceo-agent',
      model: 'gemini-pro',
      attempts: 1,
      guarded: true,
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('gives the call an abort signal so the SDK can stop work too', async () => {
    let seen: AbortSignal | undefined;
    await withModelCeiling(
      async (signal) => {
        seen = signal;
        return 'ok';
      },
      { agent: 'x', timeoutMs: 5_000 },
    );
    expect(seen).toBeInstanceOf(AbortSignal);
    expect(seen?.aborted).toBe(false);
  });

  it('passes a real error through and logs it as a failure', async () => {
    await expect(
      withModelCeiling(async () => Promise.reject(new Error('quota exceeded')), { agent: 'y' }),
    ).rejects.toThrow('quota exceeded');
    expect(warn.mock.calls[0][0]).toMatchObject({ msg: 'llm_call_failed' });
  });
});
